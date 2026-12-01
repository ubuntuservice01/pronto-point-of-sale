-- Ensure the monthly net-of-VAT sales figure also deducts returned net amounts.
do $$
declare v_definition text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.reports_snapshot(uuid,uuid,date,date)'::regprocedure) into v_definition;
 v_definition:=replace(v_definition,
  '''sales_net_of_vat_cents'',coalesce((select sum(s.net_subtotal_cents) from public.pronto_sales s
    where s.business_id=p_business and (p_branch is null or s.branch_id=p_branch)
     and (v_role<>''cashier'' or s.seller_id=v_actor) and s.created_at>=v_start and s.created_at<v_stop),0),',
  '''sales_net_of_vat_cents'',coalesce((select sum(s.net_subtotal_cents) from public.pronto_sales s
    where s.business_id=p_business and (p_branch is null or s.branch_id=p_branch)
     and (v_role<>''cashier'' or s.seller_id=v_actor) and s.created_at>=v_start and s.created_at<v_stop),0)
    -coalesce((select sum(r.net_amount_cents) from public.pronto_return_headers r
     where r.business_id=p_business and (p_branch is null or r.branch_id=p_branch)
      and r.created_at>=v_start and r.created_at<v_stop),0),');
 if position('sum(r.net_amount_cents)' in v_definition)=0 then raise exception 'Could not subtract returned net amount';end if;
 execute v_definition;
end $$;
