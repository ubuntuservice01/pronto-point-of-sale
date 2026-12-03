-- Employee visibility must remain date-gated even if the employee is a payroll delegate.
drop policy payroll_read on public.pronto_hr_payroll;
create policy payroll_read on public.pronto_hr_payroll for select to authenticated using(
 pronto_private.hr_module_enabled(business_id) and (
 (user_id<>(select auth.uid()) and pronto_private.hr_payroll_manager(business_id))
 or (user_id=(select auth.uid()) and pronto_private.member_role(business_id) is not null and finalized and exists(
 select 1 from public.pronto_hr_payroll_periods p where p.business_id=pronto_hr_payroll.business_id and p.month=pronto_hr_payroll.month and p.release_date<=(now() at time zone 'Africa/Maputo')::date))
 ));
create table pronto_private.hr_payment_batches(
 business_id uuid not null references public.pronto_businesses(id),
 request_id uuid not null, user_id uuid not null references auth.users(id),
 amount_cents bigint not null check(amount_cents>0),
 method text not null check(method in ('cash','bank','mpesa','emola','other')),
 reference text not null check(char_length(reference)<=160),
 actor_id uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 primary key(business_id,request_id)
);
alter table pronto_private.hr_payment_batches enable row level security;
revoke all on pronto_private.hr_payment_batches from public,anon,authenticated;
create table public.pronto_hr_salary_payments(
 id uuid primary key default gen_random_uuid(),
 payroll_id uuid not null references public.pronto_hr_payroll(id),
 business_id uuid not null,
 request_id uuid not null,
 amount_cents bigint not null check(amount_cents>0),
 method text not null check(method in ('cash','bank','mpesa','emola','other')),
 reference text not null check(char_length(reference)<=160),
 recorded_at timestamptz not null default now(),
 foreign key(business_id,request_id) references pronto_private.hr_payment_batches(business_id,request_id),
 unique(payroll_id,request_id)
);
create index hr_salary_payment_payroll_idx on public.pronto_hr_salary_payments(payroll_id);
alter table public.pronto_hr_salary_payments enable row level security;
revoke all on public.pronto_hr_salary_payments from public,anon,authenticated;
grant select on public.pronto_hr_salary_payments to authenticated;
-- A payment allocation is visible only when its corresponding salary row is visible.
create policy hr_salary_payment_read on public.pronto_hr_salary_payments for select to authenticated using(
 exists(select 1 from public.pronto_hr_payroll p where p.id=payroll_id and p.business_id=pronto_hr_salary_payments.business_id)
);
create view public.pronto_hr_salary_balances with (security_invoker=true) as
 select p.id,p.business_id,p.user_id,p.month,p.net_cents,coalesce(sum(s.amount_cents),0)::bigint as paid_cents,
 (p.net_cents-coalesce(sum(s.amount_cents),0))::bigint as balance_cents,
 case when p.net_cents=coalesce(sum(s.amount_cents),0) then 'paid' when coalesce(sum(s.amount_cents),0)>0 then 'partial' else 'unpaid' end as payment_status
 from public.pronto_hr_payroll p left join public.pronto_hr_salary_payments s on s.payroll_id=p.id
 where p.finalized group by p.id;
revoke all on public.pronto_hr_salary_balances from public,anon,authenticated;
grant select on public.pronto_hr_salary_balances to authenticated;
-- One transaction per payment. Lock the company to serialize retries and competing payments.
create function pronto_private.hr_record_salary_payment(b uuid,u uuid,req uuid,amount bigint,method text,ref text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); old_batch pronto_private.hr_payment_batches%rowtype; row_pay record; remaining bigint:=amount; allocated bigint; normalized_ref text:=btrim(coalesce(ref,''));
begin
 if actor is null or u is null or u=actor or req is null or b is null or not pronto_private.hr_payroll_manager(b) or not pronto_private.hr_module_enabled(b) then raise exception 'hr_forbidden' using errcode='42501'; end if;
 if amount is null or amount<=0 or amount>100000000000 or method is null or method not in ('cash','bank','mpesa','emola','other') or char_length(normalized_ref)>160 or (method<>'cash' and char_length(normalized_ref)<3) then raise exception 'hr_payment_invalid'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pronto-hr-payment:'||b::text,0));
 select * into old_batch from pronto_private.hr_payment_batches where business_id=b and request_id=req;
 if found then
  if old_batch.user_id<>u or old_batch.amount_cents<>amount or old_batch.method<>method or old_batch.reference<>normalized_ref or old_batch.actor_id<>actor then raise exception 'hr_payment_conflict'; end if;
  return jsonb_build_object('request_id',req,'amount_cents',amount,'replayed',true);
 end if;
 insert into pronto_private.hr_payment_batches(business_id,request_id,user_id,amount_cents,method,reference,actor_id) values(b,req,u,amount,method,normalized_ref,actor);
 for row_pay in
  select p.id,p.net_cents-coalesce((select sum(s.amount_cents) from public.pronto_hr_salary_payments s where s.payroll_id=p.id),0)::bigint as due
  from public.pronto_hr_payroll p where p.business_id=b and p.user_id=u and p.finalized and p.month<=date_trunc('month',now() at time zone 'Africa/Maputo')::date order by p.month,p.id
 loop
  exit when remaining=0;
  allocated=least(remaining,row_pay.due);
  if allocated<=0 then continue; end if;
  insert into public.pronto_hr_salary_payments(payroll_id,business_id,request_id,amount_cents,method,reference) values(row_pay.id,b,req,allocated,method,normalized_ref);
  remaining=remaining-allocated;
 end loop;
 if remaining<>0 then raise exception 'hr_payment_exceeds_balance'; end if;
 return jsonb_build_object('request_id',req,'amount_cents',amount,'replayed',false);
end $$;
revoke all on function pronto_private.hr_record_salary_payment(uuid,uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function pronto_private.hr_record_salary_payment(uuid,uuid,uuid,bigint,text,text) to authenticated;
create function public.pronto_hr_record_salary_payment(p_business uuid,p_user uuid,p_request uuid,p_amount bigint,p_method text,p_reference text)
returns jsonb language sql security invoker set search_path='' as $$ select pronto_private.hr_record_salary_payment(p_business,p_user,p_request,p_amount,p_method,p_reference) $$;
revoke all on function public.pronto_hr_record_salary_payment(uuid,uuid,uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.pronto_hr_record_salary_payment(uuid,uuid,uuid,bigint,text,text) to authenticated;
comment on table public.pronto_hr_salary_payments is 'Actual payment records allocated to finalized monthly payroll, oldest first. No browser updates or deletions. No automatic bank transfer or accounting posting.';
