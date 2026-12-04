-- Read-only, paginated return search. The existing return action is unchanged.
create or replace function pronto_private.return_sale_reference(p_id uuid,p_created timestamptz)
returns text language plpgsql immutable strict set search_path='' as $$
declare h numeric:=14695981039346656037; low_byte integer; i integer; n integer; tail text:=''; alphabet text:='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; v text:=p_id::text;
begin
 for i in 1..length(v) loop
  low_byte:=mod(h,256)::integer;
  h:=mod((h-low_byte+(low_byte # ascii(substr(v,i,1))))*1099511628211,18446744073709551616);
 end loop;
 n:=mod(div(h,260),1679616)::integer;
 for i in 1..4 loop tail:=substr(alphabet,mod(n,36)+1,1)||tail;n:=n/36;end loop;
 return to_char(p_created at time zone 'Africa/Maputo','DDMM')||chr(65+mod(h,26)::integer)||mod(div(h,26),10)::text||tail;
end $$;
revoke all on function pronto_private.return_sale_reference(uuid,timestamptz) from public,anon,authenticated,service_role;

create or replace function pronto_private.sales_search(p_business uuid,p_branch uuid,p_query text,p_period text,p_from date,p_to date,p_method text,p_page integer,p_mode text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text:=lower(btrim(coalesce(p_query,''))); d date:=(now() at time zone 'Africa/Maputo')::date; start_at timestamptz; end_at timestamptz; amount bigint; result jsonb; v_role text:=pronto_private.member_role(p_business);
begin
 if auth.uid() is null or p_mode is null or p_mode not in ('history','returns') or coalesce(v_role,'') not in ('owner','manager','cashier','finance') or (p_mode='returns' and v_role not in ('owner','manager')) then raise exception 'return_permission' using errcode='42501';end if;
 perform pronto_private.require_branch(p_business,p_branch);
 if not exists(select 1 from public.pronto_branches where business_id=p_business and id=p_branch and active) then raise exception 'branch_unavailable' using errcode='22023';end if;
 if length(q)>120 or p_page is null or p_page not between 0 and 4000 or p_period is null or p_period not in ('today','2h','7d','custom') or p_method is null or p_method not in ('','cash','mpesa','emola','transfer','bank','mixed','credit') then raise exception 'return_search_invalid' using errcode='22023';end if;
 if p_period='2h' then start_at:=now()-interval '2 hours';end_at:=now();
 elsif p_period in ('today','7d') then start_at:=(d-case when p_period='7d' then 6 else 0 end)::timestamp at time zone 'Africa/Maputo';end_at:=(d+1)::timestamp at time zone 'Africa/Maputo';
 else
  if p_from is null or p_to is null or p_to<p_from or p_to-p_from>30 or p_to>d then raise exception 'return_search_period' using errcode='22023';end if;
  start_at:=p_from::timestamp at time zone 'Africa/Maputo';end_at:=(p_to+1)::timestamp at time zone 'Africa/Maputo';
 end if;
 if q ~ '^[0-9]{1,10}([,.][0-9]{1,2})?$' then amount:=(replace(q,',','.')::numeric*100)::bigint;end if;
 with matches as (
  select s.* from public.pronto_sales s where s.business_id=p_business and s.branch_id=p_branch and (p_mode='history' or (s.status='completed' and s.method<>'credit')) and (v_role<>'cashier' or s.seller_id=auth.uid())
   and s.created_at>=start_at and s.created_at<end_at and (p_method='' or s.method=p_method)
   and (q='' or strpos(lower(s.id::text),q)>0 or s.total_cents=amount
    or strpos(lower(coalesce(s.customer_name_snapshot,'')),q)>0 or strpos(lower(coalesce(s.customer_phone_snapshot,'')),q)>0
    or (q ~ '^[0-9]{4}[a-z][0-9][a-z0-9]{4}$' and lower(pronto_private.return_sale_reference(s.id,s.created_at))=q)
    or exists(select 1 from public.pronto_sale_items i join public.pronto_products p on p.id=i.product_id and p.business_id=i.business_id where i.business_id=p_business and i.sale_id=s.id and (strpos(lower(i.snapshot_name),q)>0 or strpos(lower(coalesce(p.code,'')),q)>0))
    or exists(select 1 from public.pronto_issued_fiscal_documents f where f.business_id=p_business and f.branch_id=p_branch and f.related_sale_id=s.id and strpos(lower(f.document_number),q)>0)
   )
  order by s.created_at desc,s.id desc offset p_page*25 limit 26
 ), selected as (select * from matches order by created_at desc,id desc limit 25)
 select jsonb_build_object('sales',coalesce((select jsonb_agg(jsonb_build_object(
  'id',s.id,'total_cents',s.total_cents,'method',s.method,'created_at',s.created_at,'status',s.status,
  'reference',pronto_private.return_sale_reference(s.id,s.created_at),'customer_name',s.customer_name_snapshot,
  'items',case when p_mode='returns' then coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',i.snapshot_name,'qty',i.qty,'unit',p.unit,'unit_price_cents',i.unit_price_cents,
   'returned_qty',coalesce((select sum(l.qty) from public.pronto_return_lines l join public.pronto_return_headers h on h.id=l.return_id and h.business_id=l.business_id where h.business_id=p_business and h.sale_id=s.id and l.product_id=i.product_id),0)) order by i.snapshot_name,i.product_id)
   from public.pronto_sale_items i join public.pronto_products p on p.id=i.product_id and p.business_id=i.business_id where i.business_id=p_business and i.sale_id=s.id),'[]'::jsonb) else '[]'::jsonb end
 ) order by s.created_at desc,s.id desc) from selected s),'[]'::jsonb),'page',p_page,'has_more',(select count(*)>25 from matches)) into result;
 return result;
end $$;
revoke all on function pronto_private.sales_search(uuid,uuid,text,text,date,date,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.sales_search(uuid,uuid,text,text,date,date,text,integer,text) to authenticated;
create or replace function public.pronto_sales_search(p_business uuid,p_branch uuid,p_query text,p_period text,p_from date,p_to date,p_method text,p_page integer,p_mode text)
returns jsonb language sql stable security invoker set search_path='' as $$select pronto_private.sales_search(p_business,p_branch,p_query,p_period,p_from,p_to,p_method,p_page,p_mode)$$;
revoke all on function public.pronto_sales_search(uuid,uuid,text,text,date,date,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_sales_search(uuid,uuid,text,text,date,date,text,integer,text) to authenticated;
