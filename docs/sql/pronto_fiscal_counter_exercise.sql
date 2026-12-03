-- 8.6 - supplementary guards, no issuance or allocation.
begin;
create function pronto_private.guard_fiscal_counter_exercise() returns trigger
language plpgsql security invoker set search_path='' as $$
declare current_year integer:=extract(year from (clock_timestamp() at time zone 'Africa/Maputo'))::integer;
begin
 if tg_op='INSERT' then
  if new.fiscal_year not in (current_year,current_year+1) then raise exception 'fiscal_series_invalid_exercise';end if;
  return new;
 end if;
 if old.status='draft' and new.status='active' and new.fiscal_year<>current_year then
  raise exception 'fiscal_series_activation_exercise';
 end if;
 if new.last_number is distinct from old.last_number then
  if old.fiscal_year<>current_year or new.fiscal_year<>current_year then raise exception 'fiscal_counter_exercise_expired';end if;
  if old.last_number>0 and not exists(select 1 from public.pronto_issued_fiscal_documents d
   where d.business_id=old.business_id and d.series_id=old.id and d.sequence_number=old.last_number
   and d.document_type=old.document_type and d.series_code=old.series_code
   and extract(year from d.document_date)::integer=old.fiscal_year) then raise exception 'fiscal_counter_prior_document_missing';end if;
 end if;
 return new;
end $$;
revoke all on function pronto_private.guard_fiscal_counter_exercise() from public,anon,authenticated,service_role;
create trigger fiscal_counter_exercise_guard before insert or update on public.pronto_fiscal_series for each row execute function pronto_private.guard_fiscal_counter_exercise();

create function pronto_private.owner_fiscal_counter_check(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare report jsonb; current_year integer:=extract(year from (statement_timestamp() at time zone 'Africa/Maputo'))::integer;
begin
 if auth.uid() is null or p_business is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'owner_required' using errcode='42501';end if;
 with counts as (
 select s.id,s.branch_id,s.document_type,s.series_code,s.fiscal_year,s.status,s.last_number,
 count(d.id) as document_count,count(distinct d.sequence_number) as distinct_count,
 coalesce(min(d.sequence_number),0) as first_number,coalesce(max(d.sequence_number),0) as max_number,
 count(d.id) filter(where d.business_id is distinct from s.business_id or d.document_type is distinct from s.document_type or d.series_code is distinct from s.series_code or extract(year from d.document_date)::integer is distinct from s.fiscal_year or (s.branch_id is not null and s.branch_id is distinct from d.branch_id)) as mismatches
 from public.pronto_fiscal_series s left join public.pronto_issued_fiscal_documents d on d.series_id=s.id and d.business_id=p_business
 where s.business_id=p_business group by s.id
 ), checks as (
 select *, (document_count=last_number and distinct_count=document_count and max_number=last_number and first_number=case when last_number=0 then 0 else 1 end and mismatches=0) as valid,
 (status='active' and fiscal_year<>current_year) as outside_exercise from counts
 ), orphan as (
 select count(*) as n from public.pronto_issued_fiscal_documents d where d.business_id=p_business and not exists(select 1 from public.pronto_fiscal_series s where s.business_id=p_business and s.id=d.series_id)
 )
 select jsonb_build_object('business_id',p_business,'format','pronto-fiscal-counter-check-v1','official_fiscal',false,
 'current_year',current_year,'checked_at',statement_timestamp(),'series_count',count(*),'invalid_count',count(*) filter(where not valid),
 'outside_exercise_count',count(*) filter(where outside_exercise),'orphan_count',(select n from orphan),
 'valid',count(*) filter(where not valid)=0 and (select n from orphan)=0,
 'rows',coalesce(jsonb_agg(to_jsonb(checks) order by fiscal_year desc,document_type,series_code),'[]'::jsonb))
 into report from checks;
 return report;
end $$;
revoke all on function pronto_private.owner_fiscal_counter_check(uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.owner_fiscal_counter_check(uuid) to authenticated;
create function public.pronto_owner_fiscal_counter_check(p_business uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select pronto_private.owner_fiscal_counter_check(p_business)$$;
revoke all on function public.pronto_owner_fiscal_counter_check(uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_owner_fiscal_counter_check(uuid) to authenticated;
commit;
