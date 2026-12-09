-- Disposable database: roll back all fixtures and changes.
begin;
set local request.method='POST';
do $test$
declare own uuid:=gen_random_uuid(); manager uuid:=gen_random_uuid(); cashier uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 b uuid; b2 uuid; f uuid; f2 uuid; f3 uuid; plan uuid; dish uuid; raw1 uuid; raw2 uuid; unknown_cost uuid; wrong_branch uuid; other_product uuid;
 op uuid:=gen_random_uuid(); lines jsonb; r jsonb; history jsonb;
begin
 insert into auth.users(id,email,is_anonymous) values(own,own||'@example.test',false),(manager,manager||'@example.test',false),
 (cashier,cashier||'@example.test',false),(outsider,outsider||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Recipe fixture','restaurant') returning id into b;
 insert into public.pronto_businesses(name,business_type) values('Other tenant recipe','restaurant') returning id into b2;
 insert into public.pronto_branches(business_id,name) values(b,'Recipe branch') returning id into f;
 insert into public.pronto_branches(business_id,name) values(b,'Other branch') returning id into f2;
 insert into public.pronto_branches(business_id,name) values(b2,'Other tenant branch') returning id into f3;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Recipe fixture '||own,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day'),(b2,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
 (b,own,'owner',null),(b,manager,'manager',array[f]),(b,cashier,'cashier',array[f]),(b2,outsider,'owner',null);
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'REC-D','Dish','un',false,20000,5) returning id into dish;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'REC-A','Chicken','kg',true,50000,4) returning id into raw1;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'REC-B','Oil','l',true,50000,2) returning id into raw2;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f,'REC-U','Unknown cost','kg',true,100,0) returning id into unknown_cost;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b,f2,'REC-X','Wrong branch','kg',true,100,0) returning id into wrong_branch;
 insert into public.pronto_products(business_id,branch_id,code,name,unit,allow_fractional,price_cents,stock)
 values(b2,f3,'REC-Y','Other tenant','kg',true,100,0) returning id into other_product;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty,unit_cost_cents,expires_on) values
 (b,raw1,'A1',1,10000,null),(b,raw1,'A2',2,25000,null),(b,raw1,'EXPIRED',1,100000,current_date-1),
 (b,raw2,'B1',2,40000,null);
 lines:=jsonb_build_array(jsonb_build_object('product_id',raw1,'quantity','500','unit','g'),
 jsonb_build_object('product_id',raw2,'quantity','100','unit','ml'));
 if has_function_privilege('anon','public.pronto_restaurant_recipe(text,uuid,uuid,uuid,integer,uuid,numeric,jsonb)','EXECUTE')
 or has_table_privilege('authenticated','pronto_private.restaurant_recipe_versions','SELECT')
 or has_table_privilege('authenticated','pronto_private.restaurant_recipe_versions','INSERT') then
 raise exception 'Recipe privilege leak'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',manager::text,true);
 r:=public.pronto_restaurant_recipe('save',b,f,dish,0,op,2,lines);
 if (r#>>'{recipe,revision}')::int is distinct from 1 or (r#>>'{recipe,batch_cost_cents}')::numeric is distinct from 14000
 or (r#>>'{recipe,portion_cost_cents}')::numeric is distinct from 7000 then raise exception 'Weighted cost or yield mismatch: %',r; end if;
 if public.pronto_restaurant_recipe('save',b,f,dish,0,op,2,lines)->>'duplicate' is distinct from 'true' then raise exception 'Replay failed'; end if;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,0,gen_random_uuid(),2,lines);
 raise exception 'Stale revision accepted';
 exception when serialization_failure then if sqlerrm<>'restaurant_recipe_conflict' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),2,lines||jsonb_build_array(lines->0));
 raise exception 'Duplicate ingredient accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_invalid_ingredient' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),2,jsonb_build_array(jsonb_build_object('product_id',raw1,'quantity','1','unit','ml')));
 raise exception 'Incompatible units accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_invalid_unit' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),2,jsonb_build_array(jsonb_build_object('product_id',raw1,'quantity','0.001','unit','g')));
 raise exception 'Unrepresentable stock precision accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_invalid_unit' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),2,jsonb_build_array(jsonb_build_object('product_id',wrong_branch,'quantity','1','unit','kg')));
 raise exception 'Cross-branch ingredient accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_invalid_ingredient' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),2,jsonb_build_array(jsonb_build_object('product_id',other_product,'quantity','1','unit','kg')));
 raise exception 'Cross-tenant ingredient accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_invalid_ingredient' then raise; end if; end;
 begin
 perform public.pronto_restaurant_recipe('get',b,f2,wrong_branch);
 raise exception 'Manager escaped assigned branch';
 exception when insufficient_privilege then null; end;
 begin
 perform public.pronto_restaurant_recipe('save',b,f,raw1,0,gen_random_uuid(),1,jsonb_build_array(jsonb_build_object('product_id',raw2,'quantity','1','unit','l')));
 raise exception 'Nested recipe accepted';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_recipe_nested_unsupported' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',cashier::text,true);
 begin
 perform public.pronto_restaurant_recipe('get',b,f,dish);
 raise exception 'Cashier accessed recipe costs';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin
 perform public.pronto_restaurant_recipe('get',b,f,dish);
 raise exception 'Other tenant accessed recipe costs';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',own::text,true);
 r:=public.pronto_restaurant_recipe('save',b,f,dish,1,gen_random_uuid(),1,lines||jsonb_build_array(jsonb_build_object('product_id',unknown_cost,'quantity','1','unit','kg')));
 if r#>'{recipe,portion_cost_cents}' is distinct from 'null'::jsonb then raise exception 'Unknown cost treated as zero'; end if;
 history:=public.pronto_restaurant_recipe('history',b,f,dish);
 if jsonb_array_length(history->'versions')<>2 or (history#>>'{versions,1,portion_cost_cents}')::numeric is distinct from 7000 then
 raise exception 'Version history changed'; end if;
 reset role;
 if (select stock from public.pronto_products where id=raw1)<>4 or (select stock from public.pronto_products where id=dish)<>5
 or exists(select 1 from public.pronto_stock_movements where business_id=b)
 or (select count(*) from public.pronto_audit_events a where a.business_id=b and a.event='restaurant.recipe_saved')<>2 then
 raise exception 'Recipe changed inventory or audit reconciliation failed'; end if;
end $test$;
rollback;
