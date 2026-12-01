-- Scope every private fiscal helper to the caller's authorized business branch.
do $$
declare d text;
begin
 select pg_catalog.pg_get_functiondef('pronto_private.apply_sale_fiscal(uuid)'::regprocedure) into d;
 d:=replace(d,'v_business uuid;v_settings record;v_snapshot jsonb;v_sale_date date;v_role text;',
  'v_business uuid;v_branch uuid;v_settings record;v_snapshot jsonb;v_sale_date date;v_role text;');
 d:=replace(d,'select s.business_id,(s.created_at at time zone ''Africa/Maputo'')::date into v_business,v_sale_date',
  'select s.business_id,s.branch_id,(s.created_at at time zone ''Africa/Maputo'')::date into v_business,v_branch,v_sale_date');
 d:=replace(d,'v_role:=pronto_private.member_role(v_business);',
  'perform pronto_private.require_branch(v_business,v_branch); v_role:=pronto_private.member_role(v_business);');
 if position('require_branch(v_business,v_branch)' in d)=0 then raise exception 'sale fiscal scope patch failed';end if;
 execute d;
 select pg_catalog.pg_get_functiondef('pronto_private.apply_return_fiscal(uuid)'::regprocedure) into d;
 d:=replace(d,'v_business uuid;v_sale uuid;v_snapshot jsonb;v_role text;',
  'v_business uuid;v_branch uuid;v_sale uuid;v_snapshot jsonb;v_role text;');
 d:=replace(d,'select h.business_id,h.sale_id into v_business,v_sale',
  'select h.business_id,h.branch_id,h.sale_id into v_business,v_branch,v_sale');
 d:=replace(d,'v_role:=pronto_private.member_role(v_business);',
  'perform pronto_private.require_branch(v_business,v_branch); v_role:=pronto_private.member_role(v_business);');
 if position('require_branch(v_business,v_branch)' in d)=0 then raise exception 'return fiscal scope patch failed';end if;
 execute d;
 select pg_catalog.pg_get_functiondef('pronto_private.apply_product_fiscal(jsonb,jsonb)'::regprocedure) into d;
 d:=replace(d,'v_product:=(p_data->>''product_id'')::uuid;v_role:=pronto_private.member_role(v_business);',
  'v_product:=(p_data->>''product_id'')::uuid;perform pronto_private.require_branch(v_business,v_branch);v_role:=pronto_private.member_role(v_business);');
 if position('require_branch(v_business,v_branch)' in d)=0 then raise exception 'product fiscal scope patch failed';end if;
 execute d;
 select pg_catalog.pg_get_functiondef('pronto_private.apply_finance_fiscal(text,jsonb,jsonb)'::regprocedure) into d;
 d:=replace(d,'v_business uuid;v_role text;v_id uuid;',
  'v_business uuid;v_branch uuid;v_role text;v_id uuid;');
 d:=replace(d,'v_business:=(p_data->>''business_id'')::uuid;v_role:=pronto_private.member_role(v_business);',
  'v_business:=(p_data->>''business_id'')::uuid;v_branch:=(p_data->>''branch_id'')::uuid;perform pronto_private.require_branch(v_business,v_branch);v_role:=pronto_private.member_role(v_business);');
 if position('require_branch(v_business,v_branch)' in d)=0 then raise exception 'finance fiscal scope patch failed';end if;
 execute d;
end $$;
