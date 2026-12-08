-- Candidate, not a production migration. Preserve existing grant/refund/expiry rules.
-- Restore previously consumed points only for a reconciled complete return.
alter table pronto_private.loyalty_lot_allocations
 drop constraint loyalty_lot_allocations_status_check,
 add constraint loyalty_lot_allocations_status_check check(status in ('reserved','consumed','released','restored'));
alter table pronto_private.loyalty_ledger
 drop constraint loyalty_ledger_kind_check,
 add constraint loyalty_ledger_kind_check check(kind in ('grant','refund_reversal','reserve','release','consume','expire','redemption_refund')),
 drop constraint loyalty_grant_shape,
 add constraint loyalty_grant_shape check (
 (kind='grant' and points_delta>0 and reverses_id is null and rule_version_id is not null and completed_visit_id is not null and redemption_id is null and point_lot_id is null)
 or (kind='refund_reversal' and points_delta<=0 and reverses_id is not null and redemption_id is null and point_lot_id is null)
 or (kind in ('reserve','release') and points_delta=0 and redemption_id is not null and reverses_id is null and point_lot_id is null)
 or (kind='consume' and points_delta<0 and redemption_id is not null and reverses_id is null and point_lot_id is null)
 or (kind='expire' and points_delta<0 and point_lot_id is not null and redemption_id is null and reverses_id is null)
 or (kind='redemption_refund' and points_delta>0 and redemption_id is not null and reverses_id is not null and point_lot_id is null and rule_version_id is null and completed_visit_id is null)
 );

create function pronto_private.loyalty_financial_restore_full(p_business uuid,p_sale uuid)
returns integer language plpgsql set search_path to '' as $fn$
declare s public.pronto_sales%rowtype; h pronto_private.loyalty_redemptions%rowtype;
 c pronto_private.loyalty_ledger%rowtype; n bigint; gross bigint; net bigint; vat bigint; bad bigint;
 total_restored integer:=0; allocated bigint; mid uuid;
begin
 -- Same sale -> member -> allocation order as canonical returns; serialize replays.
 select * into s from public.pronto_sales where id=p_sale and business_id=p_business for update;
 if not found or s.status<>'refunded' or coalesce(s.discount_cents,0)<=0 or s.fiscal_snapshot is null then return 0; end if;
 if not exists(select 1 from pronto_private.loyalty_redemptions d join pronto_private.loyalty_rewards w on w.id=d.reward_id
  where d.business_id=p_business and d.sale_id=p_sale and d.status='consumed' and w.kind in ('fixed_discount','percent_discount')) then return 0; end if;
 select count(*),coalesce(sum(amount_cents),0),coalesce(sum(net_amount_cents),0),coalesce(sum(vat_amount_cents),0),
  count(*) filter(where fiscal_snapshot is null or net_amount_cents is null or vat_amount_cents is null
   or branch_id is distinct from s.branch_id or net_amount_cents+vat_amount_cents<>amount_cents)
 into n,gross,net,vat,bad from public.pronto_return_headers where business_id=p_business and sale_id=p_sale;
 -- A partial return or incomplete fiscal snapshot may not restore the reward.
 if n=0 or bad<>0 or gross is distinct from s.total_cents or net is distinct from s.net_subtotal_cents
  or vat is distinct from s.vat_amount_cents then return 0; end if;
 if exists(with sold as(select product_id,sum(qty) qty from public.pronto_sale_items
  where business_id=p_business and sale_id=p_sale group by product_id),
  returned as(select l.product_id,sum(l.qty) qty from public.pronto_return_lines l
  join public.pronto_return_headers rh on rh.id=l.return_id and rh.business_id=l.business_id
  where rh.business_id=p_business and rh.sale_id=p_sale group by l.product_id)
  select 1 from sold full join returned using(product_id) where sold.qty is distinct from returned.qty)
  or not exists(select 1 from public.pronto_sale_items where business_id=p_business and sale_id=p_sale)
 then return 0; end if;
 for mid in select distinct d.member_id from pronto_private.loyalty_redemptions d
  join pronto_private.loyalty_rewards w on w.id=d.reward_id
  where d.business_id=p_business and d.sale_id=p_sale and d.status='consumed'
   and w.kind in ('fixed_discount','percent_discount') order by d.member_id loop
  perform 1 from pronto_private.loyalty_members where business_id=p_business and id=mid for update;
  for h in select d.* from pronto_private.loyalty_redemptions d
   join pronto_private.loyalty_rewards w on w.id=d.reward_id
   where d.business_id=p_business and d.sale_id=p_sale and d.member_id=mid and d.status='consumed'
    and w.kind in ('fixed_discount','percent_discount') order by d.id for update of d loop
   if not exists(select 1 from pronto_private.restaurant_tabs t where t.id=h.tab_id
    and t.business_id=p_business and t.branch_id=s.branch_id and t.sale_id=p_sale and t.state='paid') then
    raise exception 'loyalty_refund_tab_mismatch'; end if;
   select * into c from pronto_private.loyalty_ledger
    where business_id=p_business and member_id=mid and redemption_id=h.id and kind='consume';
   if not found or c.points_delta<>-h.points_cost or exists(select 1 from pronto_private.loyalty_ledger where reverses_id=c.id) then
    raise exception 'loyalty_refund_consumption_mismatch'; end if;
   perform 1 from pronto_private.loyalty_point_lots l join pronto_private.loyalty_lot_allocations a on a.lot_id=l.id
    where a.redemption_id=h.id and a.business_id=p_business and a.member_id=mid order by l.id for update of l;
   select coalesce(sum(points),0) into allocated from pronto_private.loyalty_lot_allocations
    where redemption_id=h.id and business_id=p_business and member_id=mid and status='consumed';
   if allocated<>h.points_cost then raise exception 'loyalty_refund_allocation_mismatch'; end if;
   -- Reopen the original lots, never create a new grant or reset their dates.
   update pronto_private.loyalty_lot_allocations set status='restored'
    where redemption_id=h.id and business_id=p_business and member_id=mid and status='consumed';
   update pronto_private.loyalty_redemptions set status='reversed' where id=h.id and status='consumed';
   insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,redemption_id,reverses_id,actor_id)
    values(p_business,mid,'redemption_refund',h.points_cost,h.id,c.id,auth.uid());
   -- Restored points from expired lots expire immediately; reversed grants stay reversed.
   perform pronto_private.loyalty_expire_member(p_business,mid);
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,auth.uid(),'restaurant.loyalty_financial_refund_restored',
    jsonb_build_object('sale_id',p_sale,'redemption_id',h.id,'points_reversed',h.points_cost,'policy','full_return_original_lots'));
   total_restored:=total_restored+h.points_cost;
  end loop;
 end loop;
 return total_restored;
end $fn$;
revoke all on function pronto_private.loyalty_financial_restore_full(uuid,uuid) from public,anon,authenticated;
