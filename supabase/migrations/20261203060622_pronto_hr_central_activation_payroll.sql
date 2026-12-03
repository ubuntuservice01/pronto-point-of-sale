-- Central activation; merchant owners and staff cannot enable HR.
drop policy hr_settings_insert on public.pronto_hr_settings;
drop policy hr_settings_update on public.pronto_hr_settings;
create policy hr_settings_admin_read on public.pronto_hr_settings for select to authenticated using(pronto_private.is_ubuntu_super_admin());
create policy hr_settings_admin_insert on public.pronto_hr_settings for insert to authenticated with check(pronto_private.is_ubuntu_super_admin());
create policy hr_settings_admin_update on public.pronto_hr_settings for update to authenticated using(pronto_private.is_ubuntu_super_admin()) with check(pronto_private.is_ubuntu_super_admin());
-- Explicit delegation, independent of normal access to stock, sales and finance.
create table public.pronto_hr_payroll_delegates(
 business_id uuid not null references public.pronto_businesses(id),
 user_id uuid not null references auth.users(id),
 enabled boolean not null default false,
 primary key(business_id,user_id)
);
alter table public.pronto_hr_payroll_delegates enable row level security;
revoke all on public.pronto_hr_payroll_delegates from public,anon,authenticated;
grant select on public.pronto_hr_payroll_delegates to authenticated;
grant insert(business_id,user_id,enabled),update(enabled) on public.pronto_hr_payroll_delegates to authenticated;
create policy payroll_delegate_read on public.pronto_hr_payroll_delegates for select to authenticated using(pronto_private.member_role(business_id)='owner' or (user_id=(select auth.uid()) and pronto_private.member_role(business_id) in ('manager','finance')));
create policy payroll_delegate_insert on public.pronto_hr_payroll_delegates for insert to authenticated with check(pronto_private.member_role(business_id)='owner' and exists(select 1 from public.pronto_memberships m where m.business_id=pronto_hr_payroll_delegates.business_id and m.user_id=pronto_hr_payroll_delegates.user_id and m.active and m.role in ('manager','finance')));
create policy payroll_delegate_update on public.pronto_hr_payroll_delegates for update to authenticated using(pronto_private.member_role(business_id)='owner') with check(pronto_private.member_role(business_id)='owner' and (not enabled or exists(select 1 from public.pronto_memberships m where m.business_id=pronto_hr_payroll_delegates.business_id and m.user_id=pronto_hr_payroll_delegates.user_id and m.active and m.role in ('manager','finance'))));
create function pronto_private.hr_payroll_manager(b uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(pronto_private.member_role(b)='owner' or (pronto_private.member_role(b) in ('manager','finance') and exists(select 1 from public.pronto_hr_payroll_delegates d where d.business_id=b and d.user_id=(select auth.uid()) and d.enabled)),false)
$$;
revoke all on function pronto_private.hr_payroll_manager(uuid) from public,anon,authenticated;
grant execute on function pronto_private.hr_payroll_manager(uuid) to authenticated;
create function pronto_private.hr_module_enabled(b uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.pronto_hr_settings s where s.business_id=b and s.enabled)
$$;
revoke all on function pronto_private.hr_module_enabled(uuid) from public,anon,authenticated;
grant execute on function pronto_private.hr_module_enabled(uuid) to authenticated;
-- Restricted roster: only current members with explicitly authorised payroll management.
create function pronto_private.hr_payroll_roster(b uuid) returns table(user_id uuid, name text, role text) language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or not pronto_private.hr_payroll_manager(b) or not pronto_private.hr_module_enabled(b) then raise exception 'hr_forbidden' using errcode='42501'; end if;
 return query select m.user_id,coalesce(p.display_name,'Colaborador'),m.role::text from public.pronto_memberships m left join public.pronto_profiles p on p.user_id=m.user_id where m.business_id=b and m.active and m.role in ('manager','cashier','stock','finance','kitchen','comanda') order by p.display_name,m.user_id;
end $$;
revoke all on function pronto_private.hr_payroll_roster(uuid) from public,anon,authenticated;
grant execute on function pronto_private.hr_payroll_roster(uuid) to authenticated;
create function public.pronto_hr_payroll_roster(p_business uuid) returns table(user_id uuid,name text,role text) language sql stable security invoker set search_path='' as $$ select * from pronto_private.hr_payroll_roster(p_business) $$;
revoke all on function public.pronto_hr_payroll_roster(uuid) from public,anon,authenticated;
grant execute on function public.pronto_hr_payroll_roster(uuid) to authenticated;
create table public.pronto_hr_payroll_periods(
 business_id uuid not null references public.pronto_businesses(id),
 month date not null check(extract(day from month)=1),
 release_date date not null check(release_date>=month and release_date<month+interval '2 months'),
 primary key(business_id,month)
);
alter table public.pronto_hr_payroll_periods enable row level security;
revoke all on public.pronto_hr_payroll_periods from public,anon,authenticated;
grant select on public.pronto_hr_payroll_periods to authenticated;
grant insert(business_id,month,release_date),update(release_date) on public.pronto_hr_payroll_periods to authenticated;
create policy payroll_period_read on public.pronto_hr_payroll_periods for select to authenticated using(pronto_private.member_role(business_id) is not null and pronto_private.hr_module_enabled(business_id));
create policy payroll_period_insert on public.pronto_hr_payroll_periods for insert to authenticated with check(pronto_private.member_role(business_id)='owner' and pronto_private.hr_module_enabled(business_id));
create policy payroll_period_update on public.pronto_hr_payroll_periods for update to authenticated using(pronto_private.member_role(business_id)='owner' and pronto_private.hr_module_enabled(business_id) and release_date>(now() at time zone 'Africa/Maputo')::date) with check(pronto_private.member_role(business_id)='owner' and pronto_private.hr_module_enabled(business_id));
create table public.pronto_hr_payroll(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 month date not null,
 user_id uuid not null references auth.users(id),
 base_cents bigint not null check(base_cents between 0 and 100000000000),
 bonus_cents bigint not null default 0 check(bonus_cents between 0 and 100000000000),
 deduction_cents bigint not null default 0 check(deduction_cents between 0 and 100000000000),
 bonus_note text not null default '' check(char_length(bonus_note)<=500),
 deduction_note text not null default '' check(char_length(deduction_note)<=500),
 absences jsonb not null default '[]',
 absence_cents bigint not null default 0,
 net_cents bigint not null default 0 check(net_cents>=0),
 finalized boolean not null default false,
 revision bigint not null default 1,
 changed_by uuid not null default auth.uid() references auth.users(id),
 changed_at timestamptz not null default now(),
 unique(business_id,month,user_id),
 foreign key(business_id,month) references public.pronto_hr_payroll_periods(business_id,month),
 check(bonus_cents=0 or char_length(btrim(bonus_note))>=3),
 check(deduction_cents=0 or char_length(btrim(deduction_note))>=3)
);
alter table public.pronto_hr_payroll enable row level security;
revoke all on public.pronto_hr_payroll from public,anon,authenticated;
grant select on public.pronto_hr_payroll to authenticated;
grant insert(business_id,month,user_id,base_cents,bonus_cents,deduction_cents,bonus_note,deduction_note,absences,finalized),update(base_cents,bonus_cents,deduction_cents,bonus_note,deduction_note,absences,finalized) on public.pronto_hr_payroll to authenticated;
create policy payroll_read on public.pronto_hr_payroll for select to authenticated using(pronto_private.hr_module_enabled(business_id) and (pronto_private.hr_payroll_manager(business_id) or (user_id=(select auth.uid()) and pronto_private.member_role(business_id) is not null and finalized and exists(select 1 from public.pronto_hr_payroll_periods p where p.business_id=pronto_hr_payroll.business_id and p.month=pronto_hr_payroll.month and p.release_date<=(now() at time zone 'Africa/Maputo')::date))));
create policy payroll_insert on public.pronto_hr_payroll for insert to authenticated with check(pronto_private.hr_module_enabled(business_id) and pronto_private.hr_payroll_manager(business_id) and user_id<>(select auth.uid()) and exists(select 1 from pronto_private.hr_payroll_roster(business_id) r where r.user_id=pronto_hr_payroll.user_id));
create policy payroll_update on public.pronto_hr_payroll for update to authenticated using(pronto_private.hr_module_enabled(business_id) and pronto_private.hr_payroll_manager(business_id) and user_id<>(select auth.uid()) and not finalized) with check(pronto_private.hr_module_enabled(business_id) and pronto_private.hr_payroll_manager(business_id) and user_id<>(select auth.uid()));
create table pronto_private.hr_payroll_history(
 event_id bigint generated always as identity primary key,
 payroll_id uuid not null, actor_id uuid not null, recorded_at timestamptz not null default now(), previous jsonb not null
);
alter table pronto_private.hr_payroll_history enable row level security;
revoke all on pronto_private.hr_payroll_history from public,anon,authenticated;
create function pronto_private.hr_payroll_validate() returns trigger language plpgsql security definer set search_path='' as $$
declare a jsonb; d date; amount bigint; total bigint:=0; dates date[]:='{}';
begin
 if (select auth.uid()) is null or not pronto_private.hr_payroll_manager(new.business_id) or not pronto_private.hr_module_enabled(new.business_id) or new.user_id=(select auth.uid()) then raise exception 'hr_forbidden' using errcode='42501'; end if;
 if tg_op='UPDATE' then
  if old.finalized then raise exception 'hr_payroll_closed'; end if;
  -- Existing absences cannot be deleted; a justification preserves the original record.
  if exists(select 1 from jsonb_array_elements(old.absences) o where not exists(select 1 from jsonb_array_elements(new.absences) n where n->>'date'=o->>'date')) then raise exception 'hr_absence_history'; end if;
  insert into pronto_private.hr_payroll_history(payroll_id,actor_id,previous) values(old.id,(select auth.uid()),to_jsonb(old));
  new.revision=old.revision+1;
 end if;
 if jsonb_typeof(new.absences)<>'array' or jsonb_array_length(new.absences)>31 then raise exception 'hr_absence_invalid'; end if;
 for a in select value from jsonb_array_elements(new.absences) loop
  if jsonb_typeof(a)<>'object' or not (a ?& array['date','reason','deduction_cents','justified','justification']) or (a-'date'-'reason'-'deduction_cents'-'justified'-'justification')<>'{}'::jsonb or jsonb_typeof(a->'justified')<>'boolean' or jsonb_typeof(a->'deduction_cents')<>'number' or (a->>'deduction_cents') !~ '^[0-9]+$' then raise exception 'hr_absence_invalid'; end if;
  d=(a->>'date')::date;amount=(a->>'deduction_cents')::bigint;
  if d<new.month or d>=new.month+interval '1 month' or d=any(dates) or amount<0 or amount>100000000000 or char_length(btrim(a->>'reason')) not between 3 and 500 or char_length(a->>'justification')>500 or ((a->>'justified')::boolean and char_length(btrim(a->>'justification'))<3) then raise exception 'hr_absence_invalid'; end if;
  dates=array_append(dates,d);
  if not (a->>'justified')::boolean then total=total+amount; end if;
 end loop;
 new.absence_cents=total;new.net_cents=new.base_cents+new.bonus_cents-new.deduction_cents-total;
 new.changed_by=(select auth.uid());new.changed_at=now();
 return new;
end $$;
revoke all on function pronto_private.hr_payroll_validate() from public,anon,authenticated;
create trigger hr_payroll_validate before insert or update on public.pronto_hr_payroll for each row execute function pronto_private.hr_payroll_validate();
