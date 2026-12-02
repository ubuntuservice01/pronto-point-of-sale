create function pronto_private.manage_fiscal_series(p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare b uuid; br uuid; sid uuid; a text; t text; c text; y integer;
begin
 b:=(p_data->>'business_id')::uuid;
 if auth.uid() is null or coalesce(pronto_private.member_role(b),'')<>'owner' then raise exception 'fiscal_series_access_denied'; end if;
 a:=p_data->>'action';
 if a='create' then
  br:=nullif(p_data->>'branch_id','')::uuid;
  t:=p_data->>'document_type'; c:=upper(btrim(p_data->>'series_code')); y:=(p_data->>'fiscal_year')::integer;
  if br is not null and not exists(select 1 from public.pronto_branches where business_id=b and id=br and active) then raise exception 'fiscal_series_branch_invalid'; end if;
  if t is null or t not in ('FT','FR','RC','NC','ND') or c is null or c !~ '^[A-Z0-9][A-Z0-9_-]{0,19}$' or y is null or y not between extract(year from now() at time zone 'Africa/Maputo')::int and extract(year from now() at time zone 'Africa/Maputo')::int+1 then raise exception 'fiscal_series_invalid'; end if;
  insert into public.pronto_fiscal_series(business_id,branch_id,document_type,series_code,fiscal_year,created_by) values(b,br,t,c,y,auth.uid()) returning id into sid;
 elsif a='close' then
  update public.pronto_fiscal_series set status='closed',closed_at=now() where business_id=b and id=(p_data->>'series_id')::uuid and status in ('draft','active') returning id into sid;
  if sid is null then raise exception 'fiscal_series_unavailable'; end if;
 else raise exception 'fiscal_series_action_invalid';
 end if;
 return sid;
end $$;
revoke all on function pronto_private.manage_fiscal_series(jsonb) from public,anon,authenticated,service_role;
grant execute on function pronto_private.manage_fiscal_series(jsonb) to authenticated;
create function public.pronto_fiscal_series_manage(p_data jsonb) returns uuid language sql security invoker set search_path='' as $$ select pronto_private.manage_fiscal_series(p_data) $$;
revoke all on function public.pronto_fiscal_series_manage(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_series_manage(jsonb) to authenticated;
create trigger pronto_fiscal_series_audit after insert or update on public.pronto_fiscal_series for each row execute function pronto_private.audit_business_mutation();
comment on function public.pronto_fiscal_series_manage(jsonb) is 'Owner-only creation of draft series and irreversible closing. Activation and issuance are deliberately unavailable.';
