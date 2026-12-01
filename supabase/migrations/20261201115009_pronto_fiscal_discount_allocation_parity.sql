-- Keep browser fiscal preview and server-authoritative discount allocation identical.
do $$
declare d text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.apply_sale_fiscal(uuid)'::regprocedure) into d;
 d:=replace(d,
  'round(discount_cents*line_total_cents::numeric/nullif(gross_subtotal,0))::bigint',
  'floor(discount_cents*line_total_cents::numeric/nullif(gross_subtotal,0))::bigint');
 if position('floor(discount_cents*line_total_cents::numeric/nullif(gross_subtotal,0))' in d)=0 then
  raise exception 'Fiscal discount allocation parity patch failed';
 end if;
 execute d;
end $$;
