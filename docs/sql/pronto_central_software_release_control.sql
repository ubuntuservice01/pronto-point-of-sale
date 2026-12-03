-- 7.5: release governance register. Does not deploy or change fiscal issue gates.
begin;
create table pronto_private.software_release_events(
 revision bigint generated always as identity primary key,
 version text not null check(version ~ '^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9.-]+)?$' and length(version)<=80),
 git_revision text not null check(git_revision ~ '^[0-9a-f]{40}$'),
 manifest_sha256 text not null check(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 fiscal_impact boolean not null,
 action text not null check(action in ('register','test_review','approve','record_deploy','withdraw')),
 evidence text not null check(length(btrim(evidence)) between 3 and 1000),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 at_reference text check(at_reference is null or length(btrim(at_reference)) between 3 and 500),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp()
);
create unique index software_release_version_register on pronto_private.software_release_events(version) where action='register';
create index software_release_history on pronto_private.software_release_events(version,revision desc);
alter table pronto_private.software_release_events enable row level security;
revoke all on pronto_private.software_release_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.software_release_events_revision_seq from public,anon,authenticated,service_role;
create trigger software_release_immutable before update or delete on pronto_private.software_release_events for each row execute function pronto_private.guard_gl_posted();
create trigger software_release_no_truncate before truncate on pronto_private.software_release_events for each statement execute function pronto_private.guard_gl_posted();
create function pronto_private.admin_release_action(p_action text,p_version text,p_expected bigint,p_git_revision text,p_manifest_sha256 text,p_fiscal_impact boolean,p_evidence text,p_reason text,p_at_reference text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prior pronto_private.software_release_events%rowtype; rev bigint;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('register','test_review','approve','record_deploy','withdraw') or p_version is null or p_version !~ '^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9.-]+)?$' or length(p_version)>80 or p_expected is null or p_expected<0 or p_evidence is null or length(btrim(p_evidence)) not between 3 and 1000 or p_reason is null or length(btrim(p_reason)) not between 10 and 1000 or (p_at_reference is not null and length(btrim(p_at_reference)) not between 3 and 500) then raise exception 'release_control_invalid'; end if;
 perform pg_advisory_xact_lock(915042607);
 select * into prior from pronto_private.software_release_events where version=p_version order by revision desc limit 1;
 if coalesce(prior.revision,0)<>p_expected then raise exception 'release_control_conflict' using errcode='40001'; end if;
 if p_action='register' then
  if prior.revision is not null or p_git_revision is null or p_git_revision !~ '^[0-9a-f]{40}$' or p_manifest_sha256 is null or p_manifest_sha256 !~ '^[0-9a-f]{64}$' or p_fiscal_impact is null or p_at_reference is not null then raise exception 'release_control_invalid';end if;
 else
  if prior.revision is null or not ((prior.action='register' and p_action in ('test_review','withdraw')) or (prior.action='test_review' and p_action in ('approve','withdraw')) or (prior.action='approve' and p_action in ('record_deploy','withdraw')) or (prior.action='record_deploy' and p_action='withdraw')) then raise exception 'release_control_transition_invalid';end if;
  if p_action='record_deploy' then
   if p_manifest_sha256 is distinct from prior.manifest_sha256 then raise exception 'release_control_manifest_mismatch';end if;
  elsif p_manifest_sha256 is not null then raise exception 'release_control_invalid';end if;
  if p_git_revision is not null or p_fiscal_impact is not null then raise exception 'release_control_invalid';end if;
  p_git_revision:=prior.git_revision;p_manifest_sha256:=prior.manifest_sha256;p_fiscal_impact:=prior.fiscal_impact;
  if p_action='approve' then
   if p_fiscal_impact and p_at_reference is null then raise exception 'release_control_at_reference_required';end if;
  elsif p_at_reference is not null then raise exception 'release_control_invalid';end if;
  if p_action in ('record_deploy','withdraw') then p_at_reference:=prior.at_reference;end if;
 end if;
 insert into pronto_private.software_release_events(version,git_revision,manifest_sha256,fiscal_impact,action,evidence,reason,at_reference,actor_id)
 values(p_version,p_git_revision,p_manifest_sha256,p_fiscal_impact,p_action,btrim(p_evidence),btrim(p_reason),btrim(p_at_reference),auth.uid()) returning revision into rev;
 return rev;
end $$;
create function pronto_private.admin_release_snapshot(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare total bigint; items jsonb;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501'; end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'release_control_invalid';end if;
 select count(*) into total from pronto_private.software_release_events where action='register';
 with latest as (select distinct on(version) * from pronto_private.software_release_events order by version,revision desc),
 selected as (select * from latest order by revision desc limit 20 offset p_page::bigint*20)
 select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('history',(select jsonb_agg(to_jsonb(e) order by e.revision desc) from pronto_private.software_release_events e where e.version=s.version)) order by s.revision desc),'[]'::jsonb) into items from selected s;
 return jsonb_build_object('page',p_page,'total',total,'items',items);
end $$;
revoke all on function pronto_private.admin_release_snapshot(integer),pronto_private.admin_release_action(text,text,bigint,text,text,boolean,text,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_release_snapshot(integer),pronto_private.admin_release_action(text,text,bigint,text,text,boolean,text,text,text) to authenticated;
create function public.pronto_admin_release_snapshot(p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_release_snapshot(p_page)$$;
create function public.pronto_admin_release_action(p_action text,p_version text,p_expected bigint,p_git_revision text,p_manifest_sha256 text,p_fiscal_impact boolean,p_evidence text,p_reason text,p_at_reference text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_release_action(p_action,p_version,p_expected,p_git_revision,p_manifest_sha256,p_fiscal_impact,p_evidence,p_reason,p_at_reference)$$;
revoke all on function public.pronto_admin_release_snapshot(integer),public.pronto_admin_release_action(text,text,bigint,text,text,boolean,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_release_snapshot(integer),public.pronto_admin_release_action(text,text,bigint,text,text,boolean,text,text,text) to authenticated;
commit;
