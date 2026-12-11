-- Phase 15.12: private, append-only evidence for administrative follow-up.
-- Installable with a closed archive gate. Never changes fiscal release, series or accounting.
begin;
create table pronto_private.tax_process_events(
 revision bigint generated always as identity primary key,
 business_id uuid not null references public.pronto_businesses(id),
 actor_id uuid not null,
 kind text not null check(kind in ('signed_request','submission_receipt','at_authorization','admin_review')),
 evidence_reference text not null check(length(btrim(evidence_reference)) between 3 and 200),
 created_at timestamptz not null default clock_timestamp(),
 document_bytes bytea,
 sha256 text,
 decision text,
 reason text,
 check(
  (kind<>'admin_review' and document_bytes is not null and octet_length(document_bytes) between 8 and 2097152
   and sha256 is not null and sha256 ~ '^[a-f0-9]{64}$' and decision is null and reason is null)
  or (kind='admin_review' and document_bytes is null and sha256 is null and decision is not null
   and decision in ('under_review','reviewed','corrections_required') and reason is not null and length(btrim(reason)) between 10 and 1000)
 )
);
create index tax_process_business_revision_idx on pronto_private.tax_process_events(business_id,revision desc);
alter table pronto_private.tax_process_events enable row level security;
revoke all on table pronto_private.tax_process_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.tax_process_events_revision_seq from public,anon,authenticated,service_role;
create trigger tax_process_immutable before update or delete on pronto_private.tax_process_events for each row execute function pronto_private.guard_gl_posted();
create trigger tax_process_no_truncate before truncate on pronto_private.tax_process_events for each statement execute function pronto_private.guard_gl_posted();

-- Fail closed until safe document handling and retention have been approved.
create table pronto_private.tax_process_activation(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
insert into pronto_private.tax_process_activation(singleton,enabled) values(true,false);
alter table pronto_private.tax_process_activation enable row level security;
revoke all on table pronto_private.tax_process_activation from public,anon,authenticated,service_role;
create function pronto_private.tax_process_archive_enabled() returns boolean
language sql stable security invoker set search_path='' as $gate$
 select coalesce((select enabled from pronto_private.tax_process_activation where singleton),false)
$gate$;
revoke all on function pronto_private.tax_process_archive_enabled() from public,anon,authenticated,service_role;

-- All public entry points call this check; no direct table access or public object URLs.
create function pronto_private.tax_process_assert(p_business uuid,p_admin boolean,p_write boolean) returns void
language plpgsql stable security invoker set search_path='' as $$
declare v_session text;
begin
 if auth.uid() is null or p_business is null or p_admin is null or p_write is null then
  raise exception 'tax_process_forbidden' using errcode='42501';
 end if;
 v_session:=auth.jwt()->>'session_id';
 if v_session is null or v_session !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then
  raise exception 'tax_process_forbidden' using errcode='42501';
 end if;
 if not exists(select 1 from auth.sessions s where s.id=v_session::uuid and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now())) then
  raise exception 'tax_process_forbidden' using errcode='42501';
 end if;
 if p_admin then
  if not pronto_private.is_ubuntu_super_admin() then raise exception 'tax_process_forbidden' using errcode='42501';end if;
 else
  if coalesce(pronto_private.active_member_role(p_business),'') not in ('owner','manager','finance') then
   raise exception 'tax_process_forbidden' using errcode='42501';
  end if;
 end if;
 if not exists(select 1 from public.pronto_businesses b where b.id=p_business and b.removed_at is null and (not p_write or b.archived_at is null)) then
  raise exception 'tax_process_forbidden' using errcode='42501';
 end if;
end $$;

-- A later replacement of an upstream document invalidates downstream evidence for current status,
-- without erasing history. A review applies to the precise current revision.
create function pronto_private.tax_process_state(p_business uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with s as (
  select coalesce(max(revision),0) rev,
   coalesce(max(revision) filter(where kind='signed_request'),0) signed,
   coalesce(max(revision) filter(where kind='submission_receipt'),0) submitted,
   coalesce(max(revision) filter(where kind='at_authorization'),0) response
  from pronto_private.tax_process_events where business_id=p_business
 )
 select jsonb_build_object('revision',s.rev,'signed',s.signed>0,'submitted',s.signed>0 and s.submitted>s.signed,
 'response',s.signed>0 and s.submitted>s.signed and s.response>s.submitted,
 'stage',case when e.kind='admin_review' then e.decision
  when s.signed>0 and s.submitted>s.signed and s.response>s.submitted then 'response_received'
  when s.signed>0 and s.submitted>s.signed then 'submitted'
  when s.signed>0 then 'signed' else 'preparation' end)
 from s left join pronto_private.tax_process_events e on e.revision=s.rev
$$;

create function pronto_private.tax_process_read(p_business uuid,p_admin boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform pronto_private.tax_process_assert(p_business,p_admin,false);
 return pronto_private.tax_process_state(p_business)||jsonb_build_object(
 'business_id',p_business,'archive_enabled',pronto_private.tax_process_archive_enabled(),'events',coalesce((
 select jsonb_agg(jsonb_build_object('revision',e.revision,'kind',e.kind,'reference',e.evidence_reference,
 'created_at',e.created_at,'sha256',e.sha256,'bytes',octet_length(e.document_bytes),'decision',e.decision,'reason',e.reason,'actor_id',e.actor_id)
 order by e.revision desc) from pronto_private.tax_process_events e where e.business_id=p_business
 ),'[]'::jsonb));
end $$;

create function pronto_private.tax_process_upload(p_business uuid,p_expected bigint,p_kind text,p_reference text,p_base64 text) returns bigint
language plpgsql security definer set search_path='' as $$
declare s jsonb; b bytea; v_rev bigint; h text;
begin
 perform pronto_private.tax_process_assert(p_business,false,true);
 if not pronto_private.tax_process_archive_enabled() then raise exception 'tax_process_archive_disabled' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_kind is null or p_kind not in ('signed_request','submission_receipt','at_authorization')
 or p_reference is null or length(btrim(p_reference)) not between 3 and 200 or p_reference ~ '[[:cntrl:]]'
 or p_base64 is null or length(p_base64)>2796204 or p_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'tax_process_invalid';end if;
 b:=decode(p_base64,'base64');
 if octet_length(b) not between 8 and 2097152 or substring(b from 1 for 5)<>convert_to('%PDF-','UTF8') then raise exception 'tax_process_invalid_pdf';end if;
 h:=encode(extensions.digest(b,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(p_business::text,1512));
 s:=pronto_private.tax_process_state(p_business);
 if (s->>'revision')::bigint<>p_expected then raise exception 'tax_process_conflict' using errcode='40001';end if;
 if (p_kind='submission_receipt' and not (s->>'signed')::boolean) or (p_kind='at_authorization' and not (s->>'submitted')::boolean) then raise exception 'tax_process_order';end if;
 if (select count(*) from pronto_private.tax_process_events where business_id=p_business and kind=p_kind)>=10 then raise exception 'tax_process_limit';end if;
 insert into pronto_private.tax_process_events(business_id,actor_id,kind,evidence_reference,document_bytes,sha256)
 values(p_business,auth.uid(),p_kind,btrim(p_reference),b,h) returning revision into v_rev;
 return v_rev;
end $$;

create function pronto_private.tax_process_review(p_business uuid,p_expected bigint,p_decision text,p_reference text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare s jsonb; v_rev bigint;
begin
 perform pronto_private.tax_process_assert(p_business,true,true);
 if not pronto_private.tax_process_archive_enabled() then raise exception 'tax_process_archive_disabled' using errcode='42501';end if;
 if p_expected is null or p_expected<1 or p_decision is null or p_decision not in ('under_review','reviewed','corrections_required')
 or p_reference is null or length(btrim(p_reference)) not between 3 and 200 or p_reference ~ '[[:cntrl:]]'
 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 then raise exception 'tax_process_invalid';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text,1512));
 s:=pronto_private.tax_process_state(p_business);
 if (s->>'revision')::bigint<>p_expected then raise exception 'tax_process_conflict' using errcode='40001';end if;
 if not (s->>'signed')::boolean or (p_decision='under_review' and (not (s->>'submitted')::boolean or (s->>'response')::boolean))
 or (p_decision='reviewed' and not (s->>'response')::boolean) then raise exception 'tax_process_order';end if;
 if (select count(*) from pronto_private.tax_process_events where business_id=p_business and kind='admin_review')>=30 then raise exception 'tax_process_limit';end if;
 insert into pronto_private.tax_process_events(business_id,actor_id,kind,evidence_reference,decision,reason)
 values(p_business,auth.uid(),'admin_review',btrim(p_reference),p_decision,btrim(p_reason)) returning revision into v_rev;
 return v_rev;
end $$;

create function pronto_private.tax_process_download(p_business uuid,p_admin boolean,p_revision bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r pronto_private.tax_process_events%rowtype;
begin
 perform pronto_private.tax_process_assert(p_business,p_admin,false);
 if not pronto_private.tax_process_archive_enabled() then raise exception 'tax_process_archive_disabled' using errcode='42501';end if;
 select * into r from pronto_private.tax_process_events where business_id=p_business and revision=p_revision and document_bytes is not null;
 if not found then raise exception 'tax_process_unavailable' using errcode='42501';end if;
 return jsonb_build_object('business_id',r.business_id,'revision',r.revision,'kind',r.kind,'sha256',r.sha256,'base64',replace(encode(r.document_bytes,'base64'),chr(10),''));
end $$;

revoke all on function pronto_private.tax_process_assert(uuid,boolean,boolean),pronto_private.tax_process_state(uuid) from public,anon,authenticated,service_role;
revoke all on function pronto_private.tax_process_read(uuid,boolean),pronto_private.tax_process_upload(uuid,bigint,text,text,text),
 pronto_private.tax_process_review(uuid,bigint,text,text,text),pronto_private.tax_process_download(uuid,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function pronto_private.tax_process_read(uuid,boolean),pronto_private.tax_process_upload(uuid,bigint,text,text,text),
 pronto_private.tax_process_review(uuid,bigint,text,text,text),pronto_private.tax_process_download(uuid,boolean,bigint) to authenticated;

create function public.pronto_tax_process_read(p_business uuid,p_admin boolean default false) returns jsonb
language sql stable security invoker set search_path='' as $$select pronto_private.tax_process_read(p_business,p_admin)$$;
create function public.pronto_tax_process_upload(p_business uuid,p_expected bigint,p_kind text,p_reference text,p_base64 text) returns bigint
language sql security invoker set search_path='' as $$select pronto_private.tax_process_upload(p_business,p_expected,p_kind,p_reference,p_base64)$$;
create function public.pronto_tax_process_review(p_business uuid,p_expected bigint,p_decision text,p_reference text,p_reason text) returns bigint
language sql security invoker set search_path='' as $$select pronto_private.tax_process_review(p_business,p_expected,p_decision,p_reference,p_reason)$$;
create function public.pronto_tax_process_download(p_business uuid,p_admin boolean,p_revision bigint) returns jsonb
language sql stable security invoker set search_path='' as $$select pronto_private.tax_process_download(p_business,p_admin,p_revision)$$;
revoke all on function public.pronto_tax_process_read(uuid,boolean),public.pronto_tax_process_upload(uuid,bigint,text,text,text),
 public.pronto_tax_process_review(uuid,bigint,text,text,text),public.pronto_tax_process_download(uuid,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function public.pronto_tax_process_read(uuid,boolean),public.pronto_tax_process_upload(uuid,bigint,text,text,text),
 public.pronto_tax_process_review(uuid,bigint,text,text,text),public.pronto_tax_process_download(uuid,boolean,bigint) to authenticated;

-- Installation acceptance: genuine active session rows are used only as transaction-local
-- authorization fixtures; no credentials returned, no permanent evidence or decisions.
-- A custom exception rolls back the entire test subtransaction, including gate changes.
do $verify$
declare
 owner_id uuid; owner_session uuid; own_business uuid; other_business uuid;
 admin_id uuid; admin_session uuid;
 r1 bigint; r2 bigint; r3 bigint; r4 bigint; r5 bigint;
 state jsonb; pdf text:=encode(convert_to('%PDF-1.4'||chr(10)||'%%EOF','UTF8'),'base64'); expected_hash text:=encode(extensions.digest(decode(pdf,'base64'),'sha256'),'hex');
begin
 if has_table_privilege('authenticated','pronto_private.tax_process_events','SELECT')
 or has_table_privilege('authenticated','pronto_private.tax_process_events','INSERT')
 or has_table_privilege('authenticated','pronto_private.tax_process_activation','UPDATE')
 or has_function_privilege('anon','public.pronto_tax_process_read(uuid,boolean)','EXECUTE')
 or has_function_privilege('anon','public.pronto_tax_process_upload(uuid,bigint,text,text,text)','EXECUTE')
 or has_function_privilege('anon','public.pronto_tax_process_download(uuid,boolean,bigint)','EXECUTE')
 or has_function_privilege('anon','public.pronto_tax_process_review(uuid,bigint,text,text,text)','EXECUTE')
 or not has_function_privilege('authenticated','public.pronto_tax_process_read(uuid,boolean)','EXECUTE') then
  raise exception 'tax_process_verify_grants';
 end if;
 select a.user_id,a.id,m.business_id into owner_id,owner_session,own_business
 from auth.sessions a join public.pronto_memberships m on m.user_id=a.user_id
 join public.pronto_businesses b on b.id=m.business_id
 join public.pronto_subscriptions s on s.business_id=b.id
 where m.active and m.role='owner' and b.status='active' and b.archived_at is null and b.removed_at is null
 and not s.cancelled and s.expires_at>now() and (a.not_after is null or a.not_after>now())
 and not exists(select 1 from pronto_private.ubuntu_super_admins u where u.user_id=a.user_id and u.active)
 order by a.created_at desc limit 1;
 select b.id into other_business from public.pronto_businesses b
 where b.id<>own_business and b.removed_at is null
 and not exists(select 1 from public.pronto_memberships m where m.business_id=b.id and m.user_id=owner_id and m.active) limit 1;
 select a.user_id,a.id into admin_id,admin_session from auth.sessions a
 join pronto_private.ubuntu_super_admins u on u.user_id=a.user_id and u.active
 where a.not_after is null or a.not_after>now() order by a.created_at desc limit 1;
 if owner_id is null or other_business is null or admin_id is null then raise exception 'tax_process_verify_fixtures_missing';end if;
 begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_session,'role','authenticated')::text,true);
  perform set_config('role','authenticated',true);
  state:=public.pronto_tax_process_read(own_business,false);
  if (state->>'revision') is distinct from '0' or (state->>'archive_enabled') is distinct from 'false' then raise exception 'tax_process_verify_initial';end if;
  begin
   perform public.pronto_tax_process_upload(own_business,0,'signed_request','QA rollback',pdf);
   raise exception 'tax_process_verify_gate';
  exception when insufficient_privilege then
   if sqlerrm<>'tax_process_archive_disabled' then raise;end if;
  end;
  begin
   perform public.pronto_tax_process_read(other_business,false);
   raise exception 'tax_process_verify_cross_tenant';
  exception when insufficient_privilege then
   if sqlerrm<>'tax_process_forbidden' then raise;end if;
  end;
  begin
   perform public.pronto_tax_process_read(own_business,true);
   raise exception 'tax_process_verify_admin_impersonation';
  exception when insufficient_privilege then
   if sqlerrm<>'tax_process_forbidden' then raise;end if;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id','00000000-0000-0000-0000-000000000000','role','authenticated')::text,true);
  begin
   perform public.pronto_tax_process_read(own_business,false);
   raise exception 'tax_process_verify_revoked_session';
  exception when insufficient_privilege then
   if sqlerrm<>'tax_process_forbidden' then raise;end if;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_session,'role','authenticated')::text,true);
  perform set_config('role','postgres',true);
  update pronto_private.tax_process_activation set enabled=true where singleton;
  perform set_config('role','authenticated',true);
  r1:=public.pronto_tax_process_upload(own_business,0,'signed_request','QA rollback',pdf);
  begin
   perform public.pronto_tax_process_upload(own_business,0,'signed_request','QA stale revision',pdf);
   raise exception 'tax_process_verify_conflict';
  exception when serialization_failure then
   if sqlerrm<>'tax_process_conflict' then raise;end if;
  end;
  begin
   perform public.pronto_tax_process_upload(own_business,r1,'at_authorization','QA out of order',pdf);
   raise exception 'tax_process_verify_order';
  exception when raise_exception then
   if sqlerrm<>'tax_process_order' then raise;end if;
  end;
  r2:=public.pronto_tax_process_upload(own_business,r1,'submission_receipt','QA rollback',pdf);
  r3:=public.pronto_tax_process_upload(own_business,r2,'at_authorization','QA rollback',pdf);
  state:=public.pronto_tax_process_read(own_business,false);
  if state->>'stage'<>'response_received' or state->>'response'<>'true' then raise exception 'tax_process_verify_stage';end if;
  state:=public.pronto_tax_process_download(own_business,false,r3);
  if (state->>'base64') is distinct from pdf or (state->>'sha256') is distinct from expected_hash then raise exception 'tax_process_verify_hash';end if;
  begin
   perform public.pronto_tax_process_download(other_business,false,r3);
   raise exception 'tax_process_verify_cross_download';
  exception when insufficient_privilege then
   if sqlerrm<>'tax_process_forbidden' then raise;end if;
  end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'session_id',admin_session,'role','authenticated')::text,true);
  state:=public.pronto_tax_process_read(own_business,true);
  if state->>'revision'<>r3::text then raise exception 'tax_process_verify_admin_read';end if;
  r4:=public.pronto_tax_process_review(own_business,r3,'reviewed','QA rollback','Administrative test only; rolled back.');
  if public.pronto_tax_process_read(own_business,true)->>'stage'<>'reviewed' then raise exception 'tax_process_verify_review';end if;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_session,'role','authenticated')::text,true);
  r5:=public.pronto_tax_process_upload(own_business,r4,'signed_request','QA replacement',pdf);
  state:=public.pronto_tax_process_read(own_business,false);
  if state->>'revision'<>r5::text or state->>'stage'<>'signed' or state->>'submitted'<>'false' or state->>'response'<>'false' or jsonb_array_length(state->'events')<>5 then raise exception 'tax_process_verify_replacement';end if;
  perform set_config('role','postgres',true);
  begin
   update pronto_private.tax_process_events set evidence_reference='QA forbidden edit' where revision=r1;
   raise exception 'tax_process_verify_immutable';
  exception when raise_exception then
   if sqlerrm<>'gl_posted_immutable' then raise;end if;
  end;
  raise exception 'tax_process_verification_rollback' using errcode='P1512';
 exception when sqlstate 'P1512' then null;
 end;
 if pronto_private.tax_process_archive_enabled() or exists(select 1 from pronto_private.tax_process_events) then raise exception 'tax_process_verify_rollback';end if;
end
$verify$;
alter sequence pronto_private.tax_process_events_revision_seq restart with 1;
commit;
