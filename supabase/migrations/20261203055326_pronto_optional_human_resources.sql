create table public.pronto_hr_settings (
 business_id uuid primary key references public.pronto_businesses(id),
 enabled boolean not null default false
);
create table public.pronto_hr_requests (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id),
 requester_id uuid not null default auth.uid() references auth.users(id),
 kind text not null check(kind in ('vacation','leave','absence','schedule','shift_swap')),
 start_date date not null,
 end_date date not null,
 reason text not null check(char_length(btrim(reason)) between 3 and 500),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 decision_note text not null default '' check(char_length(decision_note)<=500),
 constraint hr_valid_dates check(end_date>=start_date and end_date-start_date<=365),
 constraint hr_decision_consistency check((status='pending' and decided_by is null and decided_at is null and decision_note='') or (status in ('approved','rejected') and decided_by is not null and decided_at is not null and (status<>'rejected' or char_length(btrim(decision_note))>=3)))
);
create index pronto_hr_requests_business_dates on public.pronto_hr_requests(business_id,start_date,end_date);
create index pronto_hr_requests_requester on public.pronto_hr_requests(requester_id);
alter table public.pronto_hr_settings enable row level security;
alter table public.pronto_hr_requests enable row level security;
revoke all on public.pronto_hr_settings,public.pronto_hr_requests from public,anon,authenticated;
grant select on public.pronto_hr_settings,public.pronto_hr_requests to authenticated;
grant insert(business_id,enabled),update(enabled) on public.pronto_hr_settings to authenticated;
grant insert(business_id,kind,start_date,end_date,reason),update(status,decision_note) on public.pronto_hr_requests to authenticated;
create policy hr_settings_read on public.pronto_hr_settings for select to authenticated using(pronto_private.member_role(business_id) is not null);
create policy hr_settings_insert on public.pronto_hr_settings for insert to authenticated with check(pronto_private.member_role(business_id)='owner');
create policy hr_settings_update on public.pronto_hr_settings for update to authenticated using(pronto_private.member_role(business_id)='owner') with check(pronto_private.member_role(business_id)='owner');
create policy hr_requests_read on public.pronto_hr_requests for select to authenticated using(pronto_private.member_role(business_id)='owner' or (requester_id=(select auth.uid()) and pronto_private.member_role(business_id) is not null));
create policy hr_requests_insert on public.pronto_hr_requests for insert to authenticated with check(requester_id=(select auth.uid()) and pronto_private.member_role(business_id) in ('manager','cashier','stock','finance') and exists(select 1 from public.pronto_hr_settings h where h.business_id=pronto_hr_requests.business_id and h.enabled));
create policy hr_requests_decide on public.pronto_hr_requests for update to authenticated using(status='pending' and requester_id<>(select auth.uid()) and pronto_private.member_role(business_id)='owner' and exists(select 1 from public.pronto_hr_settings h where h.business_id=pronto_hr_requests.business_id and h.enabled)) with check(status in ('approved','rejected') and requester_id<>(select auth.uid()) and pronto_private.member_role(business_id)='owner' and exists(select 1 from public.pronto_hr_settings h where h.business_id=pronto_hr_requests.business_id and h.enabled));
create function pronto_private.hr_stamp_decision() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status<>'pending' or new.status not in ('approved','rejected') or (select auth.uid()) is null then raise exception 'hr_decision_invalid' using errcode='42501'; end if;
 new.decided_by=(select auth.uid()); new.decided_at=now(); new.decision_note=btrim(new.decision_note);
 return new;
end $$;
revoke all on function pronto_private.hr_stamp_decision() from public,anon,authenticated;
create trigger hr_stamp_decision before update on public.pronto_hr_requests for each row execute function pronto_private.hr_stamp_decision();
comment on table public.pronto_hr_requests is 'Optional HR requests. Calendar periods are recorded dates, not statutory leave entitlement. Decision history is immutable for browser roles.';
