-- Candidate wrapper; never block or reissue a legitimate financial refund for a loyalty error.
create function pronto_private.loyalty_financial_refund_retry(p_business uuid,p_sale uuid,p_return uuid)
returns void language plpgsql set search_path to '' as $fn$
begin
 perform pronto_private.loyalty_financial_restore_full(p_business,p_sale);
exception when others then
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,auth.uid(),'restaurant.loyalty_financial_refund_pending_review',
  jsonb_build_object('sale_id',p_sale,'return_id',p_return,'error_code',sqlstate));
end $fn$;
revoke all on function pronto_private.loyalty_financial_refund_retry(uuid,uuid,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION pronto_private.apply_return_fiscal(p_return uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h public.pronto_return_headers%rowtype; s public.pronto_sales%rowtype; l record; parts jsonb; n bigint:=0; v bigint:=0;
begin
 select * into h from public.pronto_return_headers where id=p_return;
 if not found then raise exception 'fiscal_return_missing';end if;
 perform pronto_private.require_branch(h.business_id,h.branch_id);
 if auth.uid() is null or coalesce(pronto_private.member_role(h.business_id),'') not in ('owner','manager') then raise exception 'fiscal_return_permission';end if;
 select * into s from public.pronto_sales where business_id=h.business_id and id=h.sale_id for update;
 if s.fiscal_snapshot is null then return;end if;
 if h.fiscal_snapshot is not null then
  perform pronto_private.loyalty_financial_refund_retry(h.business_id,h.sale_id,h.id);
  return;
 end if;
 for l in select * from public.pronto_return_lines where business_id=h.business_id and return_id=h.id loop
  parts:=pronto_private.return_fiscal_parts(h.business_id,h.sale_id,l.product_id,l.qty,h.id);
  update public.pronto_return_lines set net_amount_cents=(parts->>'net')::bigint,vat_amount_cents=(parts->>'vat')::bigint where id=l.id and business_id=h.business_id;
  n:=n+(parts->>'net')::bigint;v:=v+(parts->>'vat')::bigint;
 end loop;
 if n+v<>h.amount_cents then raise exception 'fiscal_return_total_mismatch';end if;
 update public.pronto_return_headers set net_amount_cents=n,vat_amount_cents=v,fiscal_snapshot=jsonb_build_object('original_sale_id',h.sale_id,'net_cents',n,'vat_cents',v,'gross_cents',n+v,'calculation','cumulative_original_snapshot_v1') where id=h.id and business_id=h.business_id;
 perform pronto_private.loyalty_financial_refund_retry(h.business_id,h.sale_id,h.id);
end $function$;
