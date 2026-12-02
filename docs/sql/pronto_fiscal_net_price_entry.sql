-- Net price entry, normalized to the tax-inclusive catalogue representation.
create function pronto_private.fiscal_gross_price(p_net bigint,p_rate int) returns bigint language plpgsql immutable security invoker set search_path='' as $$
begin
 if p_net is null or p_net<=0 or p_net>99999999999 or p_rate is null or p_rate not between 0 and 3000 then raise exception 'fiscal_price_invalid';end if;
 return p_net+round(p_net::numeric*p_rate/10000)::bigint;
end $$;
revoke all on function pronto_private.fiscal_gross_price(bigint,int) from public,anon,authenticated,service_role;
grant execute on function pronto_private.fiscal_gross_price(bigint,int) to authenticated;
create function pronto_private.normalize_net_product_price(p_data jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare b uuid;branch uuid;s public.pronto_fiscal_settings%rowtype;r public.pronto_fiscal_category_rules%rowtype; t text;rate int;net bigint;
begin
 b:=(p_data->>'business_id')::uuid;branch:=(p_data->>'branch_id')::uuid;
 if auth.uid() is null or coalesce(pronto_private.member_role(b),'') not in ('owner','manager') then raise exception 'fiscal_product_permission';end if;
 perform pronto_private.require_branch(b,branch);
 select * into s from public.pronto_fiscal_settings where business_id=b;
 if not found or s.effective_from>(now() at time zone 'Africa/Maputo')::date then raise exception 'fiscal_settings_active_required';end if;
 select * into r from public.pronto_fiscal_category_rules where business_id=b and category=p_data->>'category';
 t:=coalesce(nullif(p_data->>'fiscal_treatment',''),r.treatment,'standard');
 rate:=case when s.tax_regime<>'vat_registered' or t in ('exempt','out_of_scope') then 0 when nullif(p_data->>'fiscal_treatment','') is not null then coalesce((p_data->>'fiscal_rate_bps')::int,s.default_rate_bps) else coalesce(r.rate_bps,s.default_rate_bps) end;
 net:=(p_data->>'price_cents')::bigint;
 return (p_data-'price_excludes_vat')||jsonb_build_object('price_cents',pronto_private.fiscal_gross_price(net,rate));
end $$;
revoke all on function pronto_private.normalize_net_product_price(jsonb) from public,anon,authenticated,service_role;
grant execute on function pronto_private.normalize_net_product_price(jsonb) to authenticated;
create or replace function public.pronto_inventory_action(p_action text,p_data jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_result jsonb;v_data jsonb:=p_data;
begin
 if p_action='product_update' and coalesce((p_data->>'price_excludes_vat')::boolean,false) then v_data:=pronto_private.normalize_net_product_price(p_data);end if;
 v_result:=pronto_private.inventory_action(p_action,v_data);
 if p_action='product_update' and v_data ? 'fiscal_treatment' then perform pronto_private.apply_product_fiscal(v_data,v_result);end if;
 return v_result;
end $$;
