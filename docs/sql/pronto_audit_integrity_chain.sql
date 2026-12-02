-- 5.2: append-only SHA-256 seals and independently maintained tail per tenant.
-- Existing rows are sealed at migration time, not claimed to have been sealed historically.
lock table public.pronto_audit_events in share row exclusive mode;
create table pronto_private.audit_chain_heads(
 business_id uuid primary key references public.pronto_businesses(id),
 last_sequence bigint not null default 0 check(last_sequence>=0),
 last_hash text not null default repeat('0',64) check(last_hash~'^[0-9a-f]{64}$')
);
create table pronto_private.audit_chain_seals(
 business_id uuid not null references public.pronto_businesses(id),
 sequence_no bigint not null check(sequence_no>0),
 event_id uuid not null unique references public.pronto_audit_events(id),
 previous_hash text not null check(previous_hash~'^[0-9a-f]{64}$'),
 event_hash text not null check(event_hash~'^[0-9a-f]{64}$'),
 legacy boolean not null,
 sealed_at timestamptz not null,
 primary key(business_id,sequence_no)
);
alter table pronto_private.audit_chain_heads enable row level security;
alter table pronto_private.audit_chain_seals enable row level security;
revoke all on pronto_private.audit_chain_heads,pronto_private.audit_chain_seals from public,anon,authenticated,service_role;
create trigger audit_seals_immutable before update or delete on pronto_private.audit_chain_seals for each row execute function pronto_private.guard_gl_posted();
create trigger audit_seals_no_truncate before truncate on pronto_private.audit_chain_seals for each statement execute function pronto_private.guard_gl_posted();
create trigger audit_heads_no_delete before delete on pronto_private.audit_chain_heads for each row execute function pronto_private.guard_gl_posted();
create trigger audit_heads_no_truncate before truncate on pronto_private.audit_chain_heads for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.audit_event_hash_v1(p_business uuid,p_sequence bigint,p_previous text,p_event uuid,p_actor uuid,p_kind text,p_payload jsonb,p_created timestamptz,p_legacy boolean,p_sealed timestamptz) returns text
language sql stable security invoker set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_array('pronto-audit-sha256-v1',p_business::text,p_sequence::text,p_previous,p_event::text,p_actor::text,p_kind,p_payload,to_char(p_created at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),p_legacy,to_char(p_sealed at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text,'UTF8')),'hex')
$$;
revoke all on function pronto_private.audit_event_hash_v1(uuid,bigint,text,uuid,uuid,text,jsonb,timestamptz,boolean,timestamptz) from public,anon,authenticated,service_role;

create function pronto_private.audit_append_seal(p_event public.pronto_audit_events,p_legacy boolean) returns void
language plpgsql volatile security invoker set search_path='' as $$
declare h pronto_private.audit_chain_heads%rowtype; seq bigint; digest text; sealed timestamptz:=clock_timestamp();
begin
 insert into pronto_private.audit_chain_heads(business_id) values(p_event.business_id) on conflict(business_id) do nothing;
 select * into strict h from pronto_private.audit_chain_heads where business_id=p_event.business_id for update;
 seq:=h.last_sequence+1;
 digest:=pronto_private.audit_event_hash_v1(p_event.business_id,seq,h.last_hash,p_event.id,p_event.actor_id,p_event.event,p_event.payload,p_event.created_at,p_legacy,sealed);
 insert into pronto_private.audit_chain_seals(business_id,sequence_no,event_id,previous_hash,event_hash,legacy,sealed_at)
 values(p_event.business_id,seq,p_event.id,h.last_hash,digest,p_legacy,sealed);
 update pronto_private.audit_chain_heads set last_sequence=seq,last_hash=digest where business_id=p_event.business_id;
end $$;
revoke all on function pronto_private.audit_append_seal(public.pronto_audit_events,boolean) from public,anon,authenticated,service_role;

-- All existing events are included under a write lock. Their original content is untouched.
do $$ declare e public.pronto_audit_events%rowtype;begin
 for e in select * from public.pronto_audit_events order by business_id,created_at,id loop
  perform pronto_private.audit_append_seal(e,true);
 end loop;
end $$;
create function pronto_private.audit_seal_insert() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform pronto_private.audit_append_seal(new,false);return new;end $$;
revoke all on function pronto_private.audit_seal_insert() from public,anon,authenticated,service_role;
create trigger pronto_audit_seal_insert after insert on public.pronto_audit_events for each row execute function pronto_private.audit_seal_insert();

-- Single-snapshot verification, without disclosing raw audit payloads.
create function pronto_private.audit_chain_check_internal(p_business uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 with chain as (
  select s.*,row_number() over(order by s.sequence_no) expected_seq,
  lag(s.event_hash,1,repeat('0',64)) over(order by s.sequence_no) expected_previous,
  e.business_id event_business,e.id actual_id,e.actor_id,e.event,e.payload,e.created_at
  from pronto_private.audit_chain_seals s left join public.pronto_audit_events e on e.id=s.event_id
  where s.business_id=p_business
 ), stats as(
 select count(*) seals,count(*) filter(where legacy) legacy_count,
 count(*) filter(where actual_id is null or event_business is distinct from p_business or sequence_no<>expected_seq or previous_hash<>expected_previous or event_hash is distinct from pronto_private.audit_event_hash_v1(business_id,sequence_no,previous_hash,event_id,actor_id,event,payload,created_at,legacy,sealed_at)) invalid,
 min(sequence_no) filter(where actual_id is null or event_business is distinct from p_business or sequence_no<>expected_seq or previous_hash<>expected_previous or event_hash is distinct from pronto_private.audit_event_hash_v1(business_id,sequence_no,previous_hash,event_id,actor_id,event,payload,created_at,legacy,sealed_at)) first_invalid,
 coalesce(max(sequence_no),0) tail_sequence
 from chain
 ), events as (
 select count(*) event_count,count(*) filter(where not exists(select 1 from pronto_private.audit_chain_seals s where s.event_id=e.id and s.business_id=p_business)) unsealed
 from public.pronto_audit_events e where e.business_id=p_business
 ), tail as(select coalesce((select event_hash from chain order by sequence_no desc limit 1),repeat('0',64)) hash),
 checks as(
 select stats.*,events.*,tail.hash,
 (coalesce(h.last_sequence,0)=stats.tail_sequence and coalesce(h.last_hash,repeat('0',64))=tail.hash and (stats.seals=0 or h.business_id is not null)) head_matches
 from stats cross join events cross join tail left join pronto_private.audit_chain_heads h on h.business_id=p_business
 )
 select jsonb_build_object('business_id',p_business,'algorithm','SHA-256','version',1,'event_count',event_count,'sealed_count',seals,'legacy_count',legacy_count,'unsealed_count',unsealed,'invalid_count',invalid,'first_invalid_sequence',first_invalid,'head_matches',head_matches,'last_sequence',tail_sequence,'last_hash',hash,'valid',invalid=0 and unsealed=0 and event_count=seals and head_matches,'checked_at',statement_timestamp())
 from checks
$$;
revoke all on function pronto_private.audit_chain_check_internal(uuid) from public,anon,authenticated,service_role;
create function pronto_private.owner_audit_chain_check(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'owner_required' using errcode='42501';end if;
 return pronto_private.audit_chain_check_internal(p_business);
end $$;
revoke all on function pronto_private.owner_audit_chain_check(uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.owner_audit_chain_check(uuid) to authenticated;
create function public.pronto_owner_audit_chain_check(p_business uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select pronto_private.owner_audit_chain_check(p_business)$$;
revoke all on function public.pronto_owner_audit_chain_check(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_owner_audit_chain_check(uuid) to authenticated;
comment on table pronto_private.audit_chain_seals is 'SHA-256 chain of committed audit events per business. Legacy flag denotes migration-time seal. No external trust anchor or official digital signature.';
