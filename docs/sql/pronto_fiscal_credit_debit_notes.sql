-- Phase 1.4: line-level rectifications derived from immutable originals.
create function pronto_private.fiscal_note_data(p_business uuid,p_type text,p_original uuid,p_reason text,p_adjustments jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare inv public.pronto_issued_fiscal_documents%rowtype; a jsonb; ln jsonb; idx int; amount bigint; net bigint; vat bigint; rem_net bigint; rem_vat bigint; rem_total bigint; rate int; sn bigint:=0; sv bigint:=0; out_lines jsonb:='[]'; seen int[]:='{}'; adj_net bigint; adj_vat bigint;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_access_denied';end if;
 if p_type is null or p_type not in ('NC','ND') or p_reason is null or length(btrim(p_reason)) not between 5 and 500 then raise exception 'fiscal_note_invalid';end if;
 if p_adjustments is null or jsonb_typeof(p_adjustments)<>'array' then raise exception 'fiscal_adjustments_invalid';end if;
 if jsonb_array_length(p_adjustments) not between 1 and 200 then raise exception 'fiscal_adjustments_invalid';end if;
 select * into inv from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_original and document_type in ('FT','FR');
 if not found or not coalesce(pronto_private.branch_allowed(p_business,inv.branch_id),false) then raise exception 'fiscal_original_not_found';end if;
 for a in select value from jsonb_array_elements(p_adjustments) loop
  if jsonb_typeof(a)<>'object' or coalesce(a->>'line_index','') !~ '^[0-9]{1,6}$' or coalesce(a->>'amount_cents','') !~ '^[0-9]{1,12}$' then raise exception 'fiscal_adjustment_invalid';end if;
  idx:=(a->>'line_index')::int;amount:=(a->>'amount_cents')::bigint;
  if idx>=jsonb_array_length(inv.lines_snapshot) or idx=any(seen) or amount<=0 then raise exception 'fiscal_adjustment_invalid';end if;
  seen:=array_append(seen,idx);ln:=inv.lines_snapshot->idx;
  if ln->>'net_cents' is null or ln->>'vat_cents' is null or ln->>'rate_bps' is null then raise exception 'fiscal_original_line_incomplete';end if;
  rate:=(ln->>'rate_bps')::int;
  if rate not between 0 and 3000 then raise exception 'fiscal_original_line_incomplete';end if;
  select coalesce(sum(case when d.document_type='NC' then -(j->>'net_cents')::bigint else (j->>'net_cents')::bigint end),0),
         coalesce(sum(case when d.document_type='NC' then -(j->>'vat_cents')::bigint else (j->>'vat_cents')::bigint end),0)
  into adj_net,adj_vat from public.pronto_issued_fiscal_documents d cross join lateral jsonb_array_elements(d.lines_snapshot) j
  where d.business_id=p_business and d.original_document_id=p_original and d.document_type in ('NC','ND') and j->>'original_line_index'=idx::text;
  rem_net:=(ln->>'net_cents')::bigint+adj_net;rem_vat:=(ln->>'vat_cents')::bigint+adj_vat;rem_total:=rem_net+rem_vat;
  if p_type='NC' then
   if amount>rem_total or rem_net<0 or rem_vat<0 then raise exception 'fiscal_credit_exceeds_remaining';end if;
   net:=round(amount::numeric*rem_net/nullif(rem_total,0))::bigint;
   net:=greatest(amount-rem_vat,least(rem_net,net));vat:=amount-net;
  else
   net:=round(amount::numeric*10000/(10000+rate))::bigint;vat:=amount-net;
  end if;
  sn:=sn+net;sv:=sv+vat;
  out_lines:=out_lines||jsonb_build_array(jsonb_build_object('description',ln->>'description','original_line_index',idx,'qty',1,'unit_price_cents',amount,'net_cents',net,'vat_cents',vat,'total_cents',amount,'rate_bps',rate,'treatment',ln->>'treatment','exemption_reason',ln->>'exemption_reason'));
 end loop;
 return jsonb_build_object('business_id',p_business,'branch_id',inv.branch_id,'document_type',p_type,'document_date',(now() at time zone 'Africa/Maputo')::date,'original_document_id',inv.id,'original_document_number',inv.document_number,'correction_reason',btrim(p_reason),'sale_id',inv.related_sale_id,'seller_snapshot',inv.seller_snapshot,'customer_snapshot',inv.customer_snapshot,'lines_snapshot',out_lines,'net_cents',sn,'vat_cents',sv,'total_cents',sn+sv,'currency','MZN','payment_snapshot',jsonb_build_object('adjustment_only',true,'original_document_number',inv.document_number,'amount_cents',0));
end $$;
revoke all on function pronto_private.fiscal_note_data(uuid,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_note_data(uuid,text,uuid,text,jsonb) to authenticated;
create function public.pronto_fiscal_note_preview(p_business uuid,p_type text,p_original uuid,p_reason text,p_adjustments jsonb) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.fiscal_note_data(p_business,p_type,p_original,p_reason,p_adjustments)||jsonb_build_object('preview',true)$$;
revoke all on function public.pronto_fiscal_note_preview(uuid,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_note_preview(uuid,text,uuid,text,jsonb) to authenticated;
create function pronto_private.issue_fiscal_note(p_business uuid,p_type text,p_original uuid,p_reason text,p_adjustments jsonb,p_series uuid,p_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare d jsonb; ex public.pronto_issued_fiscal_documents%rowtype; s public.pronto_fiscal_series%rowtype; n bigint; result uuid; br uuid; request_hash text;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'fiscal_access_denied';end if;
 if not exists(select 1 from pronto_private.fiscal_issue_release where business_id=p_business and enabled) then raise exception 'fiscal_issuance_disabled';end if;
 if p_key is null or p_series is null or p_original is null then raise exception 'fiscal_note_invalid';end if;
 request_hash:=md5(jsonb_build_object('type',p_type,'original',p_original,'reason',btrim(p_reason),'adjustments',p_adjustments,'series',p_series)::text);
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':'||p_key::text,0));
 select * into ex from public.pronto_issued_fiscal_documents where business_id=p_business and idempotency_key=p_key;
 if found then
  if ex.document_type is distinct from p_type or ex.original_document_id is distinct from p_original or ex.series_id is distinct from p_series or ex.payment_snapshot->>'request_hash' is distinct from request_hash or not coalesce(pronto_private.branch_allowed(p_business,ex.branch_id),false) then raise exception 'fiscal_idempotency_conflict';end if;
  return ex.id;
 end if;
 -- Serialize all adjustments on one invoice, including concurrent different request keys.
 perform 1 from public.pronto_issued_fiscal_documents where business_id=p_business and id=p_original and document_type in ('FT','FR') for update;
 if not found then raise exception 'fiscal_original_not_found';end if;
 d:=pronto_private.fiscal_note_data(p_business,p_type,p_original,p_reason,p_adjustments);
 br:=(d->>'branch_id')::uuid;
 select * into s from public.pronto_fiscal_series where id=p_series and business_id=p_business and document_type=p_type;
 if not found then raise exception 'fiscal_series_unavailable';end if;
 n:=pronto_private.next_fiscal_number(p_business,p_series,br,p_type);
 insert into public.pronto_issued_fiscal_documents(business_id,branch_id,series_id,document_type,series_code,sequence_number,document_date,issued_by,related_sale_id,original_document_id,correction_reason,idempotency_key,seller_snapshot,customer_snapshot,lines_snapshot,net_cents,vat_cents,total_cents,payment_snapshot)
 values(p_business,br,p_series,p_type,s.series_code,n,(d->>'document_date')::date,auth.uid(),(d->>'sale_id')::uuid,p_original,d->>'correction_reason',p_key,d->'seller_snapshot',d->'customer_snapshot',d->'lines_snapshot',(d->>'net_cents')::bigint,(d->>'vat_cents')::bigint,(d->>'total_cents')::bigint,(d->'payment_snapshot')||jsonb_build_object('request_hash',request_hash)) returning id into result;
 return result;
end $$;
revoke all on function pronto_private.issue_fiscal_note(uuid,text,uuid,text,jsonb,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function pronto_private.issue_fiscal_note(uuid,text,uuid,text,jsonb,uuid,uuid) to authenticated;
create function public.pronto_fiscal_note_issue(p_business uuid,p_type text,p_original uuid,p_reason text,p_adjustments jsonb,p_series uuid,p_key uuid) returns uuid language sql security invoker set search_path='' as $$select pronto_private.issue_fiscal_note(p_business,p_type,p_original,p_reason,p_adjustments,p_series,p_key)$$;
revoke all on function public.pronto_fiscal_note_issue(uuid,text,uuid,text,jsonb,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.pronto_fiscal_note_issue(uuid,text,uuid,text,jsonb,uuid,uuid) to authenticated;
create index issued_fiscal_original_notes_idx on public.pronto_issued_fiscal_documents(business_id,original_document_id) where document_type in ('NC','ND');
comment on function pronto_private.issue_fiscal_note(uuid,text,uuid,text,jsonb,uuid,uuid) is 'Fiscal adjustments only; no automatic cash, stock, debt or ledger mutation. Official release gate remains closed until reconciliation and fiscal validation.';
