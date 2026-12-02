CREATE OR REPLACE FUNCTION pronto_private.manage_fiscal_series(p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 elsif a='activate' then
  update public.pronto_fiscal_series fs set status='active'
  where fs.business_id=b and fs.id=(p_data->>'series_id')::uuid and fs.status='draft' and fs.last_number=0
    and fs.fiscal_year=extract(year from now() at time zone 'Africa/Maputo')::integer
    and (fs.branch_id is null or exists(select 1 from public.pronto_branches pb where pb.id=fs.branch_id and pb.business_id=b and pb.active))
  returning fs.id into sid;
  if sid is null then raise exception 'fiscal_series_unavailable'; end if;
 elsif a='close' then
  update public.pronto_fiscal_series set status='closed',closed_at=now() where business_id=b and id=(p_data->>'series_id')::uuid and status in ('draft','active') returning id into sid;
  if sid is null then raise exception 'fiscal_series_unavailable'; end if;
 else raise exception 'fiscal_series_action_invalid';
 end if;
 return sid;
end $function$

;
comment on function public.pronto_fiscal_series_manage(jsonb) is 'Owner-only draft creation, activation and irreversible closing. No fiscal document issuance is enabled.';
