CREATE OR REPLACE FUNCTION pronto_private.finance_snapshot(p_business uuid, p_branch uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_role text;
begin
perform pronto_private.require_branch(p_business,p_branch);
 v_role:=pronto_private.member_role(p_business);
 if v_role is null then raise exception 'shop_access_required' using errcode='42501';end if;
 if not exists(select 1 from public.pronto_branches where id=p_branch and business_id=p_business and active) then
  raise exception 'branch_unavailable' using errcode='22023';end if;
 return pg_catalog.jsonb_build_object(
  'suppliers',case when v_role in('owner','manager','stock','finance') then
   coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',s.id,'name',s.name,'phone',s.phone,'address',s.address,'active',s.active,
    'purchase_count',coalesce(t.purchase_count,0),'purchase_total_cents',coalesce(t.purchase_total,0),
    'payable_balance_cents',coalesce(t.payable_balance,0),'open_purchase_count',coalesce(t.open_count,0))
    order by s.name) from (select * from public.pronto_suppliers where business_id=p_business
     order by name limit 500) s
    left join (select p.supplier_id,count(*) as purchase_count,
     sum(p.total_cents) as purchase_total,sum(p.balance_cents) as payable_balance,
     count(*) filter(where p.balance_cents>0) as open_count
     from public.pronto_purchases p
     where p.business_id=p_business and p.branch_id=p_branch and p.supplier_id is not null
     group by p.supplier_id) t on t.supplier_id=s.id),'[]'::jsonb) else '[]'::jsonb end,
  'purchases',case when v_role in('owner','manager','stock','finance') then
   coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',p.id,'supplier_id',case when exists(select 1 from public.pronto_suppliers s
     where s.id=p.supplier_id and s.business_id=p_business) then p.supplier_id else null end,
    'supplier',p.supplier,'total_cents',p.total_cents,
    'balance_cents',p.balance_cents,'items',p.items,'created_at',p.created_at,
   'supplier_nuit',p.supplier_nuit,'document_number',p.document_number,
   'net_amount_cents',p.net_amount_cents,'vat_amount_cents',p.vat_amount_cents,
   'deductible_vat_cents',p.deductible_vat_cents)
    order by p.created_at desc)
    from (select * from public.pronto_purchases where business_id=p_business and branch_id=p_branch
     order by created_at desc limit 200) p),'[]'::jsonb) else '[]'::jsonb end,
  'expenses',case when v_role in('owner','manager','finance') then
   coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',e.id,'label',e.label,'category',e.category,'amount_cents',e.amount_cents,
    'method',e.method,'created_at',e.created_at,'supplier_nuit',e.supplier_nuit,
   'document_number',e.document_number,'net_amount_cents',e.net_amount_cents,
   'vat_amount_cents',e.vat_amount_cents,'deductible_vat_cents',e.deductible_vat_cents)
    order by e.created_at desc)
    from (select * from public.pronto_expenses where business_id=p_business and branch_id=p_branch
     order by created_at desc limit 300) e),'[]'::jsonb) else '[]'::jsonb end,
  'schedules',case when v_role in('owner','manager','finance') then
   coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',s.id,'label',s.label,'category',s.category,'amount_cents',s.amount_cents,
    'next_due_on',s.next_due_on,'repeat_months',s.repeat_months,'active',s.active)
    order by s.next_due_on)
    from (select * from public.pronto_expense_schedules where business_id=p_business and branch_id=p_branch
     order by next_due_on limit 200) s),'[]'::jsonb) else '[]'::jsonb end,
  'generated_at',now());
end $function$;
