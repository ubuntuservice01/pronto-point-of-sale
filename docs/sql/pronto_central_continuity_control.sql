-- 7.9: administrative evidence only. No backup or restore commands, no deletion.
begin;
create table pronto_private.continuity_events(
 revision bigint generated always as identity primary key,
 kind text not null check(kind in ('backup','archive_check','restore_test','retention_review','incident')),
 outcome text not null check(outcome in ('passed','failed','recorded')),
 occurred_at timestamptz not null,
 backup_revision bigint references pronto_private.continuity_events(revision) on delete restrict,
 scope text check(scope in ('database_only','database_storage')),
 archive_sha256 text check(archive_sha256 ~ '^[a-f0-9]{64}$'),
 recovery_point timestamptz,
 duration_minutes integer check(duration_minutes between 1 and 10080),
 evidence text not null check(length(btrim(evidence)) between 5 and 500),
 reason text not null check(length(btrim(reason)) between 10 and 1000),
 actor_id uuid not null,
 recorded_at timestamptz not null default clock_timestamp(),
 check(occurred_at<=recorded_at),
 check(
 (kind='backup' and outcome in ('passed','failed') and backup_revision is null and scope is not null and duration_minutes is null and
 ((outcome='passed' and archive_sha256 is not null and recovery_point is not null and recovery_point<=occurred_at) or (outcome='failed' and archive_sha256 is null and recovery_point is null))) or
 (kind in ('archive_check','restore_test') and outcome in ('passed','failed') and backup_revision is not null and scope is null and archive_sha256 is not null and recovery_point is null and ((kind='restore_test' and duration_minutes is not null) or (kind='archive_check' and duration_minutes is null))) or
 (kind in ('retention_review','incident') and outcome='recorded' and backup_revision is null and scope is null and archive_sha256 is null and recovery_point is null and duration_minutes is null))
);
create index continuity_kind_time on pronto_private.continuity_events(kind,occurred_at desc,revision desc);
create index continuity_backup_reference on pronto_private.continuity_events(backup_revision,kind,occurred_at desc,revision desc);
alter table pronto_private.continuity_events enable row level security;
revoke all on pronto_private.continuity_events from public,anon,authenticated,service_role;
revoke all on sequence pronto_private.continuity_events_revision_seq from public,anon,authenticated,service_role;
create trigger continuity_immutable before update or delete on pronto_private.continuity_events for each row execute function pronto_private.guard_gl_posted();
create trigger continuity_no_truncate before truncate on pronto_private.continuity_events for each statement execute function pronto_private.guard_gl_posted();

create function pronto_private.admin_continuity_record(p_expected bigint,p_kind text,p_outcome text,p_occurred_at timestamptz,p_backup_revision bigint,p_scope text,p_archive_sha256 text,p_recovery_point timestamptz,p_duration_minutes integer,p_evidence text,p_reason text) returns bigint
language plpgsql security definer set search_path='' as $$
declare prev bigint; rev bigint; b pronto_private.continuity_events%rowtype;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_expected is null or p_expected<0 or p_kind is null or p_outcome is null or p_occurred_at is null or not isfinite(p_occurred_at) or p_occurred_at>clock_timestamp() or (p_recovery_point is not null and not isfinite(p_recovery_point)) or p_evidence is null or p_reason is null then raise exception 'continuity_invalid';end if;
 perform pg_advisory_xact_lock(915042611);
 select coalesce(max(revision),0) into prev from pronto_private.continuity_events;
 if prev<>p_expected then raise exception 'continuity_conflict' using errcode='40001';end if;
 if p_kind in ('archive_check','restore_test') then
  select * into b from pronto_private.continuity_events where revision=p_backup_revision and kind='backup' and outcome='passed';
  if not found or b.archive_sha256 is distinct from p_archive_sha256 or p_occurred_at<b.occurred_at then raise exception 'continuity_backup_mismatch';end if;
 end if;
 insert into pronto_private.continuity_events(kind,outcome,occurred_at,backup_revision,scope,archive_sha256,recovery_point,duration_minutes,evidence,reason,actor_id)
 values(p_kind,p_outcome,p_occurred_at,p_backup_revision,p_scope,p_archive_sha256,p_recovery_point,p_duration_minutes,btrim(p_evidence),btrim(p_reason),auth.uid()) returning revision into rev;
 return rev;
end $$;
create function pronto_private.admin_continuity(p_page integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare n bigint; rev bigint; items jsonb; full_backup jsonb; last_restore jsonb; last_check jsonb;
begin
 if auth.uid() is null or not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 100000 then raise exception 'continuity_invalid';end if;
 select count(*),coalesce(max(revision),0) into n,rev from pronto_private.continuity_events;
 select coalesce(jsonb_agg(to_jsonb(e) order by revision desc),'[]'::jsonb) into items from(select * from pronto_private.continuity_events order by revision desc limit 50 offset p_page::bigint*50)e;
 select to_jsonb(b) into full_backup from pronto_private.continuity_events b where kind='backup' and outcome='passed' and scope='database_storage' order by recovery_point desc,revision desc limit 1;
 if full_backup is not null then
  select to_jsonb(e) into last_check from pronto_private.continuity_events e where kind='archive_check' and backup_revision=(full_backup->>'revision')::bigint order by occurred_at desc,revision desc limit 1;
 end if;
 select to_jsonb(e) into last_restore from pronto_private.continuity_events e join pronto_private.continuity_events b on b.revision=e.backup_revision where e.kind='restore_test' and b.scope='database_storage' order by e.occurred_at desc,e.revision desc limit 1;
 return jsonb_build_object('page',p_page,'total',n,'revision',rev,'items',items,'latest_full_backup',full_backup,'latest_archive_check',last_check,'latest_restore_test',last_restore,
 'backup_overdue',full_backup is null or (full_backup->>'recovery_point')::timestamptz<statement_timestamp()-interval '24 hours',
 'restore_overdue',last_restore is null or last_restore->>'outcome'<>'passed' or (last_restore->>'occurred_at')::timestamptz<statement_timestamp()-interval '90 days',
 'checked_at',statement_timestamp());
end $$;
revoke all on function pronto_private.admin_continuity(integer),pronto_private.admin_continuity_record(bigint,text,text,timestamptz,bigint,text,text,timestamptz,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.admin_continuity(integer),pronto_private.admin_continuity_record(bigint,text,text,timestamptz,bigint,text,text,timestamptz,integer,text,text) to authenticated;
create function public.pronto_admin_continuity(p_page integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.admin_continuity(p_page)$$;
create function public.pronto_admin_continuity_record(p_expected bigint,p_kind text,p_outcome text,p_occurred_at timestamptz,p_backup_revision bigint,p_scope text,p_archive_sha256 text,p_recovery_point timestamptz,p_duration_minutes integer,p_evidence text,p_reason text) returns bigint language sql security invoker set search_path='' as $$select pronto_private.admin_continuity_record(p_expected,p_kind,p_outcome,p_occurred_at,p_backup_revision,p_scope,p_archive_sha256,p_recovery_point,p_duration_minutes,p_evidence,p_reason)$$;
revoke all on function public.pronto_admin_continuity(integer),public.pronto_admin_continuity_record(bigint,text,text,timestamptz,bigint,text,text,timestamptz,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_admin_continuity(integer),public.pronto_admin_continuity_record(bigint,text,text,timestamptz,bigint,text,text,timestamptz,integer,text,text) to authenticated;
commit;
