-- Run after Phase 07. Synthetic fixtures only; the transaction always rolls back.
begin;
do $scheduler$
declare now_at timestamptz:='2026-12-07 12:00:00+00'; cfg jsonb; tasks jsonb; result jsonb; bar jsonb;
begin
 cfg:=pronto_private.restaurant_eta_config(gen_random_uuid(),gen_random_uuid(),'kitchen')
  ||jsonb_build_object('configured',true,'capacity',2);
 tasks:=jsonb_build_array(
  jsonb_build_object('id','a','status','preparing','started_at',now_at,'confirmed_at',now_at-interval '5 min','seconds',480,'priority',0,'simulated',false,'source','base'),
  jsonb_build_object('id','b','status','preparing','started_at',now_at,'confirmed_at',now_at-interval '4 min','seconds',720,'priority',0,'simulated',false,'source','base'),
  jsonb_build_object('id','c','status','queued','confirmed_at',now_at-interval '3 min','seconds',900,'priority',0,'simulated',false,'source','base'),
  jsonb_build_object('id','d','line_index',0,'status','queued','confirmed_at',now_at,'seconds',1200,'priority',0,'simulated',true,'source','base'));
 result:=pronto_private.restaurant_eta_schedule(cfg,tasks,now_at);
 if result#>>'{3,ready_at}' is distinct from to_jsonb(now_at+interval '32 minutes')#>>'{}'
  or result#>>'{3,lower_minutes}'<>'28' or result#>>'{3,upper_minutes}'<>'36' then
  raise exception 'phase07_T07_expected_32min_28_36_interval: %',result; end if;
 bar:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),
  jsonb_build_array((tasks->3)||jsonb_build_object('seconds',180)),now_at);
 result:=pronto_private.restaurant_eta_aggregate(jsonb_build_array(result->3,bar->0),now_at);
 if (result->>'ready_at')::timestamptz<>now_at+interval '32 minutes' then raise exception 'phase07_parallel_sector_max'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),tasks,now_at);
 if (result#>>'{3,ready_at}')::timestamptz<>now_at+interval '55 minutes' then raise exception 'phase07_capacity_reduction'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',0),tasks,now_at);
 if result#>>'{3,reason}'<>'zero_capacity' or result#>'{3,ready_at}'<>'null'::jsonb then raise exception 'phase07_zero_capacity'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('enabled',false),tasks,now_at);
 if result#>>'{3,reason}'<>'disabled' then raise exception 'phase07_disabled'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('configured',false),tasks,now_at);
 if result#>>'{3,reason}'<>'unconfigured' then raise exception 'phase07_unconfigured'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),
  jsonb_build_array((tasks->0)||jsonb_build_object('started_at',now_at-interval '30 minutes'),tasks->3),now_at);
 if (result#>>'{1,ready_at}')::timestamptz<>now_at+interval '25 minutes' or result#>>'{0,status}'<>'preparing' then
  raise exception 'phase07_overdue_keeps_occupied_slot'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),
  jsonb_build_array((tasks->0)||jsonb_build_object('started_at',null),tasks->3),now_at);
 if (result#>>'{1,ready_at}')::timestamptz<>now_at+interval '28 minutes' then raise exception 'phase07_unknown_start_uses_full_duration'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),
  jsonb_build_array((tasks->2)||jsonb_build_object('id','early'),
   (tasks->3)||jsonb_build_object('id','urgent','priority',5,'simulated',false)),now_at);
 if result#>>'{0,id}'<>'urgent' or (result#>>'{0,ready_at}')::timestamptz<>now_at+interval '20 minutes' then
  raise exception 'phase07_priority_before_fifo'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg||jsonb_build_object('capacity',1),
  jsonb_build_array((tasks->2)||jsonb_build_object('priority',-5),tasks->3),now_at);
 if result#>>'{0,id}'<>'d' or (result#>>'{0,ready_at}')::timestamptz<>now_at+interval '20 minutes' then
  raise exception 'phase07_cart_simulation_obeys_normal_priority'; end if;
 cfg:=cfg||jsonb_build_object('open_days',jsonb_build_array(1),'opens_at','22:00','closes_at','06:00');
 if pronto_private.restaurant_eta_window(cfg,'2026-12-07 23:00+00')->>'available'<>'true'
  or pronto_private.restaurant_eta_window(cfg,'2026-12-08 20:00+00')->>'reason'<>'closed'
  or pronto_private.restaurant_eta_window(cfg,'2026-12-08 04:00+00')->>'reason'<>'closed' then
  raise exception 'phase07_overnight_maputo'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg,jsonb_build_array(tasks->3),'2026-12-08 03:50+00');
 if result#>>'{0,reason}'<>'closed' then raise exception 'phase07_crossing_closing_time'; end if;
 cfg:=cfg||jsonb_build_object('open_days',jsonb_build_array(1,2),'opens_at','00:00','closes_at','00:00');
 if (pronto_private.restaurant_eta_window(cfg,'2026-12-07 12:00+00')->>'closes_at')::timestamptz<>'2026-12-08 22:00+00'::timestamptz then
  raise exception 'phase07_24h_contiguous_days_stop_on_closed_day'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg,jsonb_build_array((tasks->3)||jsonb_build_object('seconds',172800)),'2026-12-07 12:00+00');
 if result#>>'{0,reason}'<>'closed' then raise exception 'phase07_24h_schedule_does_not_promise_wednesday'; end if;
 result:=pronto_private.restaurant_eta_schedule(cfg,
  (select jsonb_agg((tasks->3)||jsonb_build_object('id','large-'||n)) from generate_series(1,1001) n),now_at);
 if exists(select 1 from jsonb_array_elements(result) x where x->>'reason'<>'queue_limit' or x->>'available'<>'false') then
  raise exception 'phase07_bounded_queue_never_underestimates'; end if;
end $scheduler$;

do $integration$
declare
 owner_id uuid:=gen_random_uuid(); cashier_id uuid:=gen_random_uuid(); kitchen_id uuid:=gen_random_uuid();
 comanda_id uuid:=gen_random_uuid(); foreign_owner uuid:=gen_random_uuid(); company uuid; other_company uuid;
 branch_a uuid; branch_b uuid; foreign_branch uuid; plan uuid; table_a uuid:=gen_random_uuid();
 product uuid; drink uuid; slug uuid; session_a uuid; session_b uuid; tab uuid;
 order_a uuid; order_b uuid; item_a uuid; item_bar uuid; count_before bigint; event_before bigint;
 work_a uuid:=gen_random_uuid(); work_b uuid:=gen_random_uuid(); work_c uuid:=gen_random_uuid();
 content jsonb; items jsonb; result jsonb; state jsonb; config jsonb; revision integer; prediction timestamptz;
 secret_a text:=repeat('a',64); secret_b text:=repeat('b',64); i integer; hist_tab uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,is_anonymous) values
  (owner_id,owner_id||'@example.test',false),(cashier_id,cashier_id||'@example.test',false),
  (kitchen_id,kitchen_id||'@example.test',false),(comanda_id,comanda_id||'@example.test',false),
  (foreign_owner,foreign_owner||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase07 ETA fixture A','restaurant') returning id into company;
 insert into public.pronto_businesses(name,business_type) values('Phase07 ETA fixture B','restaurant') returning id into other_company;
 insert into public.pronto_branches(business_id,name) values(company,'Cozinha A') returning id into branch_a;
 insert into public.pronto_branches(business_id,name) values(company,'Cozinha B') returning id into branch_b;
 insert into public.pronto_branches(business_id,name) values(other_company,'Outra empresa') returning id into foreign_branch;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase07 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values
  (company,plan,now()+interval '1 day'),(other_company,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values
  (company,owner_id,'owner',null),(company,cashier_id,'cashier',array[branch_a]),
  (company,kitchen_id,'kitchen',array[branch_a]),(company,comanda_id,'comanda',array[branch_a]),
  (other_company,foreign_owner,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
 values(company,branch_a,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values(table_a,company,branch_a,'Mesa A');
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(company,branch_a,'P07-P','Pizza',1000,100) returning id into product;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(company,branch_a,'P07-B','Bebida',200,100) returning id into drink;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values
  (company,product,'P07-P-LOT',100),(company,drink,'P07-B-LOT',100);
 content:=jsonb_build_object('title','Ementa teste fase07','color','#183b32','video','','items',jsonb_build_array(
  jsonb_build_object('product_id',product,'category','Refeições','description','','ingredients','','allergens','',
   'minutes',20,'sector','kitchen','available',true,'video','','extras','[]'::jsonb),
  jsonb_build_object('product_id',drink,'category','Bar','description','','ingredients','','allergens','',
   'minutes',3,'sector','bar','available',true,'video','','extras','[]'::jsonb)));
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 revision:=(public.pronto_restaurant_menu_save(company,branch_a,0,'publish',content)->>'published_revision')::integer;
 slug:=(public.pronto_restaurant_table_qr(company,branch_a,'ensure')#>>'{tables,0,slug}')::uuid;
 result:=public.pronto_restaurant_eta(company,branch_a);
 if result#>>'{sectors,0,configured}'<>'false' or jsonb_array_length(result->'items')<>0 then raise exception 'phase07_no_invented_capacity'; end if;
 config:=(result#>'{sectors,0}')-array['sector','revision','configured','available','reason'];
 config:=config||jsonb_build_object('capacity',2);
 result:=public.pronto_restaurant_eta_configure(company,branch_a,'kitchen',0,config,'Dois postos confirmados');
 if result#>>'{sectors,0,revision}'<>'1' then raise exception 'phase07_config_readback'; end if;
 perform public.pronto_restaurant_eta_configure(company,branch_a,'bar',0,config||jsonb_build_object('capacity',1),'Posto do bar confirmado');
 begin
  perform public.pronto_restaurant_eta_configure(company,branch_a,'kitchen',0,config,'Repetição antiga');
  raise exception 'phase07_stale_config_accepted';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_eta_configure(company,branch_a,'kitchen',1,config||jsonb_build_object('capacity',33),'Inválido');
  raise exception 'phase07_unbounded_capacity';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 begin
  perform public.pronto_restaurant_eta_configure(company,branch_a,'kitchen',1,config,'Sem permissão');
  raise exception 'phase07_cashier_configuration';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_eta(company,branch_b);
  raise exception 'phase07_cross_branch';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',foreign_owner::text,true);
 begin
  perform public.pronto_restaurant_eta(company,branch_a);
  raise exception 'phase07_cross_business';
 exception when insufficient_privilege then null; end;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 begin
  perform public.pronto_restaurant_eta(company,branch_a);
  raise exception 'phase07_anon_staff_rpc';
 exception when insufficient_privilege then null; end;
 session_a:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 session_b:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 tab:=(public.pronto_restaurant_guest_decide(company,branch_a,session_a,'approve',1,true)->>'tab_id')::uuid;
 perform public.pronto_restaurant_guest_decide(company,branch_a,session_b,'approve',1,true);
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',secret_a);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',secret_b);
 perform public.pronto_restaurant_guest_identify(slug,secret_a,'Cliente privado A','+258841234567','restaurant-guest-v1',true);
 perform public.pronto_restaurant_guest_identify(slug,secret_b,'Cliente privado B','+258841234568','restaurant-guest-v1',true);
 reset role;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,kitchen_started_at,added_at)
 values(work_a,tab,product,'Pizza em curso A',1,'un',owner_id,'preparing',now(),now()-interval '5 min'),
  (work_b,tab,product,'Pizza em curso B',1,'un',owner_id,'preparing',now(),now()-interval '4 min'),
  (work_c,tab,product,'Pizza na fila',1,'un',owner_id,'queued',null,now()-interval '3 min');
 update pronto_private.restaurant_tab_items set eta_duration_seconds=case id when work_a then 480 when work_b then 720 else 900 end
  where id in(work_a,work_b,work_c);
 select count(*) into count_before from pronto_private.restaurant_tab_items;
 set local role anon;
 items:=jsonb_build_array(jsonb_build_object('product_id',product,'quantity','1'),jsonb_build_object('product_id',drink,'quantity','1'));
 result:=public.pronto_restaurant_guest_eta(slug,secret_a,revision,items);
 if (result#>>'{cart,ready_at}')::timestamptz<>now()+interval '32 minutes'
  or result#>>'{cart,items,1,upper_minutes}'<>'5' or jsonb_array_length(result->'orders')<>0 then
  raise exception 'phase07_real_queue_cart_T07: %',result; end if;
 if result::text ~ 'item_id|tab_id|product_id|phone|customer|priority|sample_count|fiscal' then raise exception 'phase07_cart_queue_privacy'; end if;
 begin
  perform public.pronto_restaurant_guest_eta(slug,repeat('9',64),revision,items);
  raise exception 'phase07_copied_qr_without_proof';
 exception when insufficient_privilege then null; end;
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a,revision+1,items);
  raise exception 'phase07_stale_menu';
 exception when serialization_failure then null; end;
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a,revision,jsonb_build_array(jsonb_build_object('product_id',product,'quantity','1.5')));
  raise exception 'phase07_fractional_unit';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a,revision,jsonb_build_array(jsonb_build_object('product_id',product,'quantity','21')));
  raise exception 'phase07_quantity_bound';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.method','GET',true);
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a,revision,items);
  raise exception 'phase07_get_denied';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.method','POST',true);
 reset role;
 if (select count(*) from pronto_private.restaurant_tab_items)<>count_before
  or (select stock from public.pronto_products where id=product)<>100 then raise exception 'phase07_simulation_mutated_work'; end if;
 select count(*) into event_before from public.pronto_audit_events where business_id=company and event='restaurant.eta_updated';
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_eta(company,branch_a);
 perform public.pronto_restaurant_eta(company,branch_a);
 reset role;
 if (select count(*) from public.pronto_audit_events where business_id=company and event='restaurant.eta_updated')<>event_before then
  raise exception 'phase07_identical_refresh_emitted_event'; end if;
 -- Pending digital intents do not count as production. Acceptance records the
 -- exact initial forecast and real task remains owned by the existing tab.
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 order_a:=(public.pronto_restaurant_guest_submit(slug,secret_a,gen_random_uuid(),revision,
  jsonb_build_array(items->0||jsonb_build_object('extras','[]'::jsonb,'note',''),items->1||jsonb_build_object('extras','[]'::jsonb,'note','')),1200)->>'id')::uuid;
 order_b:=(public.pronto_restaurant_guest_submit(slug,secret_b,gen_random_uuid(),revision,
  jsonb_build_array(items->0||jsonb_build_object('extras','[]'::jsonb,'note',''),
   items->0||jsonb_build_object('quantity','2','extras','[]'::jsonb,'note','Segunda variante')),3000)->>'id')::uuid;
 result:=public.pronto_restaurant_guest_eta(slug,secret_a,revision,items);
 if (result#>>'{cart,ready_at}')::timestamptz<>now()+interval '32 minutes' then raise exception 'phase07_pending_changed_queue'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',cashier_id::text,true);
 result:=public.pronto_restaurant_guest_order_decide(company,branch_a,order_a,1,gen_random_uuid(),array[0,1],null,true);
 item_a:=(result#>>'{items,0,tab_item_id}')::uuid;item_bar:=(result#>>'{items,1,tab_item_id}')::uuid;
 perform public.pronto_restaurant_guest_order_decide(company,branch_a,order_b,1,gen_random_uuid(),array[0,1],null,true);
 reset role;
 state:=pronto_private.restaurant_eta_refresh(company,branch_a,now());
 if (select count(*) from pronto_private.restaurant_tab_items where guest_order_id=order_b and eta_captured_at is not null)<>2
  or exists(select 1 from pronto_private.restaurant_tab_items i cross join lateral jsonb_array_elements(state->'items') x
   where i.guest_order_id=order_b and i.id=(x->>'item_id')::uuid and i.eta_initial_ready_at is distinct from (x->>'ready_at')::timestamptz) then
  raise exception 'phase07_multiline_capture_includes_all_siblings'; end if;
 select eta_initial_ready_at into prediction from pronto_private.restaurant_tab_items where id=item_a;
 if prediction<>now()+interval '32 minutes' or (select eta_captured_at from pronto_private.restaurant_tab_items where id=item_a) is null then
  raise exception 'phase07_confirmation_snapshot: %',prediction; end if;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 result:=public.pronto_restaurant_guest_eta(slug,secret_a);
 if result->'cart'<>'null'::jsonb or jsonb_array_length(result->'orders')<>1
  or result#>>'{orders,0,order_id}'<>order_a::text or result::text like '%'||order_b::text||'%'
  or result::text ~ 'item_id|tab_id|product_id|phone|customer|priority|sample_count|fiscal' then raise exception 'phase07_own_orders_isolation'; end if;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',kitchen_id::text,true);
 result:=public.pronto_restaurant_eta(company,branch_a);
 if jsonb_array_length(result->'sectors')<>1 or result::text like '%'||item_bar::text||'%'
  or result->'products'<>'[]'::jsonb then raise exception 'phase07_kitchen_sector_isolation'; end if;
 begin
  perform public.pronto_restaurant_eta_priority(company,branch_a,item_a,1,5,'Sem permissão');
  raise exception 'phase07_kitchen_priority';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 result:=public.pronto_restaurant_eta_priority(company,branch_a,item_a,1,5,'Cliente com prioridade confirmada');
 if not exists(select 1 from jsonb_array_elements(result->'items') x where x->>'item_id'=item_a::text and x->>'priority_revision'='2') then
  raise exception 'phase07_priority_readback'; end if;
 begin
  perform public.pronto_restaurant_eta_priority(company,branch_a,item_a,1,2,'Revisão antiga');
  raise exception 'phase07_stale_priority';
 exception when serialization_failure then null; end;
 -- A short delay moves forecasts; it never changes the production status.
 reset role;
 update pronto_private.restaurant_tab_items set kitchen_started_at=now()-interval '60 minutes' where id=work_a;
 state:=pronto_private.restaurant_eta_refresh(company,branch_a,now());
 if (select kitchen_status from pronto_private.restaurant_tab_items where id=work_a)<>'preparing' then raise exception 'phase07_auto_ready'; end if;
 if (select eta_initial_ready_at from pronto_private.restaurant_tab_items where id=item_a)<>prediction then raise exception 'phase07_initial_snapshot_changed'; end if;
 update pronto_private.restaurant_tab_items set quantity=2 where id=work_c;
 if (select eta_duration_seconds from pronto_private.restaurant_tab_items where id=work_c)<>2400
  or (select eta_batch_factor from pronto_private.restaurant_tab_items where id=work_c)<>2 then
  raise exception 'phase07_conventional_quantity_duration_reseed'; end if;
 -- Historical median uses completed real preparation, normalized by the
 -- recorded batch factor. Cancelled and implausible records never contribute.
 insert into pronto_private.restaurant_tabs(id,business_id,branch_id,customer_label,opened_by,state)
 values(hist_tab,company,branch_a,'Histórico sintético',owner_id,'paid');
 for i in 1..9 loop
  insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,
   kitchen_started_at,kitchen_ready_at,eta_batch_factor)
  values(gen_random_uuid(),hist_tab,product,'Amostra',2,'un',owner_id,'ready',now()-interval '40 minutes',now()-interval '10 minutes',2);
 end loop;
 result:=pronto_private.restaurant_eta_duration(company,branch_a,product,'kitchen',1,20,now());
 if result->>'source'<>'base' or result->>'sample_count'<>'9' then raise exception 'phase07_insufficient_history'; end if;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,
  kitchen_started_at,kitchen_ready_at,eta_batch_factor)
 values(gen_random_uuid(),hist_tab,product,'Amostra',2,'un',owner_id,'ready',now()-interval '40 minutes',now()-interval '10 minutes',2);
 result:=pronto_private.restaurant_eta_duration(company,branch_a,product,'kitchen',2,20,now());
 if result->>'source'<>'history' or result->>'sample_count'<>'10' or result->>'seconds'<>'1800' then raise exception 'phase07_history_batch_median: %',result; end if;
 insert into pronto_private.restaurant_tab_items(id,tab_id,product_id,product_name,quantity,unit,added_by,kitchen_status,kitchen_started_at,kitchen_ready_at)
 values(gen_random_uuid(),hist_tab,product,'Inválido',1,'un',owner_id,'cancelled',now()-interval '40 minutes',now()-interval '10 minutes'),
  (gen_random_uuid(),hist_tab,product,'Tempo inválido',1,'un',owner_id,'ready',now(),now()-interval '10 minutes');
 result:=pronto_private.restaurant_eta_duration(company,branch_a,product,'kitchen',1,20,now());
 if result->>'sample_count'<>'10' or result->>'seconds'<>'900' then raise exception 'phase07_invalid_history_excluded'; end if;
 update pronto_private.restaurant_entitlements set ends_at=now()-interval '1 second',starts_at=now()-interval '1 day'
  where business_id=company and branch_id=branch_a;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 result:=public.pronto_restaurant_guest_eta(slug,secret_a);
 if jsonb_array_length(result->'orders')<>1 then raise exception 'phase07_expired_premium_existing_forecast'; end if;
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a,revision,items);
  raise exception 'phase07_expired_premium_new_cart';
 exception when insufficient_privilege then null; end;
 reset role;
 update pronto_private.restaurant_guest_sessions gs set status='revoked',revision=gs.revision+1 where id=session_a;
 set local role anon;
 begin
  perform public.pronto_restaurant_guest_eta(slug,secret_a);
  raise exception 'phase07_revoked_session_reads_forecast';
 exception when insufficient_privilege then null; end;
 reset role;
 if exists(select 1 from public.pronto_audit_events where business_id=company and event like 'restaurant.eta_%'
  and payload::text ~ '841234567|Cliente privado|token_hash') then raise exception 'phase07_eta_audit_pii'; end if;
 if has_function_privilege('anon','public.pronto_restaurant_eta(uuid,uuid)','execute')
  or has_function_privilege('authenticated','pronto_private.restaurant_eta_refresh(uuid,uuid,timestamptz)','execute')
  or has_table_privilege('anon','pronto_private.restaurant_eta_state','select')
  or has_table_privilege('authenticated','pronto_private.restaurant_eta_sectors','update') then raise exception 'phase07_grants'; end if;
end $integration$;
rollback;
