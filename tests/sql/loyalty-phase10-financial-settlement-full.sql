-- FULL SCHEMA DISPOSABLE TEST ONLY. No persistent fiscal release or actual sale.
\if :{?disposable_rewards_test}
\else
\echo 'Refusing to execute synthetic approval fixture outside disposable CI'
\quit
\endif
begin;
-- The feature's activation guard is retained in real installations. This
-- temporary DDL enables synthetic test fixtures and is rolled back.
alter table pronto_private.loyalty_rewards drop constraint loyalty_financial_draft_only;
do $test$
declare owner_id uuid:=gen_random_uuid(); b uuid; f uuid; plan uuid; p uuid; p2 uuid;
 tab1 uuid:=gen_random_uuid(); tab2 uuid:=gen_random_uuid(); cash uuid; m uuid;
 table1 uuid:=gen_random_uuid(); table2 uuid:=gen_random_uuid(); g1 uuid; g2 uuid;
 slug uuid; key uuid:=gen_random_uuid(); reward uuid; hold uuid; sale uuid; r jsonb; q jsonb; payment jsonb;
 i uuid; first_sale uuid; first_key uuid:=gen_random_uuid(); series uuid; document uuid; entry_id_result uuid; replay_entry uuid; fiscal_key uuid:=gen_random_uuid(); nc_series uuid; note_id uuid; note_id2 uuid; note_key uuid:=gen_random_uuid(); note_key2 uuid:=gen_random_uuid(); ret1 uuid; ret2 uuid; refund jsonb; adjustments jsonb; adjustments2 jsonb; gl_ret1 uuid; gl_ret2 uuid;
begin
 insert into auth.users(id,email,is_anonymous) values(owner_id,owner_id||'@example.test',false);
 insert into public.pronto_businesses(name,business_type) values('Phase104 disposable','restaurant') returning id into b;
 insert into public.pronto_branches(business_id,name) values(b,'Fixture') returning id into f;
 insert into public.pronto_plans(name,price_cents,duration_days) values('Phase104 '||owner_id,0,2) returning id into plan;
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(b,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,allowed_branch_ids) values(b,owner_id,'owner',null);
 insert into pronto_private.restaurant_entitlements(business_id,branch_id,status,modality,starts_at,ends_at,revision,updated_by)
 values(b,f,'active','commercial',now()-interval '1 minute',now()+interval '1 day',1,owner_id);
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(b,f,'104-A','Artigo A',11600,10) returning id into p;
 insert into public.pronto_products(business_id,branch_id,code,name,price_cents,stock)
 values(b,f,'104-B','Artigo B',11600,10) returning id into p2;
 insert into public.pronto_batches(business_id,product_id,lot_number,qty) values(b,p,'104-A',10),(b,p2,'104-B',10);
 insert into public.pronto_fiscal_settings(business_id,tax_regime,prices_include_vat,effective_from,default_rate_bps,updated_by)
 values(b,'vat_registered',true,(now() at time zone 'Africa/Maputo')::date-1,1600,owner_id);
 -- Exercise the real production guard first. Only a synthetic local transaction
 -- simulates future fiscal authorization; no release migration is changed.
 begin
  insert into pronto_private.fiscal_issue_release(business_id,enabled,authorization_reference)
  values(b,true,'DISPOSABLE TEST ONLY');
  raise exception 'preapproval guard unexpectedly permitted release';
 exception when insufficient_privilege then
  if sqlerrm<>'fiscal_preapproval_lock' then raise; end if;
 end;
 alter table pronto_private.fiscal_issue_release disable trigger fiscal_preapproval_lock;
 insert into pronto_private.fiscal_issue_release(business_id,enabled,authorization_reference)
 values(b,true,'DISPOSABLE TEST ONLY');
 alter table pronto_private.fiscal_issue_release enable trigger fiscal_preapproval_lock;
 insert into pronto_private.ubuntu_super_admins(user_id,active) values(owner_id,true);
 insert into public.pronto_document_settings(business_id,display_name,address,nuit)
 values(b,'Fixture Restaurant','Fixture address','123456789');
 insert into public.pronto_fiscal_series(business_id,branch_id,document_type,series_code,fiscal_year,created_by)
 values(b,f,'FR','TEST104',extract(year from now() at time zone 'Africa/Maputo')::integer,owner_id) returning id into series;
 insert into public.pronto_fiscal_series(business_id,branch_id,document_type,series_code,fiscal_year,created_by)
 values(b,f,'NC','TEST104-NC',extract(year from now() at time zone 'Africa/Maputo')::integer,owner_id) returning id into nc_series;
 insert into pronto_private.restaurant_tables(id,business_id,branch_id,name) values(table1,b,f,'Mesa 1'),(table2,b,f,'Mesa 2');
 perform set_config('request.method','POST',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_admin_fiscal_series_action(series,'draft',0,'activate','DISPOSABLE TEST ONLY','Synthetic test activation');
 perform public.pronto_admin_fiscal_series_action(nc_series,'draft',0,'activate','DISPOSABLE TEST ONLY','Synthetic test activation');
 perform public.pronto_pgc_initialize(b,'PGC-PE');
 -- Explicitly test the separation rule. The following codes are disposable
 -- placeholders from the existing PGC catalogue, not recommended wallet mappings.
 -- Only cash is used by this fixture; no M-Pesa or e-Mola payment is made.
 begin
  perform public.pronto_gl_config_save(b,'7.1.1','1.1','1.2.1','1.2.1','1.2.1',true);
  raise exception 'duplicate settlement accounts accepted';
 exception when check_violation then null; end;
 perform public.pronto_gl_config_save(b,'7.1.1','1.1','1.2.1','1.2.2','1.2.3',true);
 perform public.pronto_restaurant_loyalty(b,f,'configure','{"enabled":true}'::jsonb);
 perform public.pronto_restaurant_loyalty(b,f,'rule','{"kind":"visit","points":20,"min_spend_cents":100,"visits_required":1,"window_days":30,"priority":0}'::jsonb);
 cash:=(public.pronto_cash_control('open',jsonb_build_object('business_id',b,'branch_id',f,'device_id','Phase104 disposable','opening_cash_cents',0))->>'session_id')::uuid;
 r:=public.pronto_restaurant_table_qr(b,f,'ensure');
 select (v->>'slug')::uuid into slug from jsonb_array_elements(r->'tables') v where v->>'table_id'=table1::text;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 g1:=(public.pronto_restaurant_guest(slug,repeat('1',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 tab1:=(public.pronto_restaurant_guest_decide(b,f,g1,'approve',1,true)->>'tab_id')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('1',64),'claim',repeat('a',64));
 perform public.pronto_restaurant_guest_identify(slug,repeat('a',64),'Fixture Customer','+258841234567','restaurant-guest-v1',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',g1,'present',true));
 i:=gen_random_uuid();
 perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',tab1,'operation_id',i,'product_id',p,'quantity','1','send_to_kitchen',false));
 perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',tab1,'item_id',i));
 q:=public.pronto_restaurant_checkout(b,f,tab1,'quote');
 r:=public.pronto_restaurant_checkout(b,f,tab1,'pay',jsonb_build_object('operation_id',first_key,'method','cash','cash_received_cents',11600,'expected_total_cents',11600,'session_id',cash,'confirmed',false,'reference','','quote_fingerprint',q->>'fingerprint'));
 first_sale:=(r->>'sale_id')::uuid;
 reset role;
 select member_id into m from pronto_private.loyalty_verified_sessions where session_id=g1;
 if (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger where business_id=b and member_id=m)<>20 then raise exception 'first visit points failed'; end if;
 set local role authenticated;
 r:=public.pronto_restaurant_table_qr(b,f,'ensure');
 select (v->>'slug')::uuid into slug from jsonb_array_elements(r->'tables') v where v->>'table_id'=table2::text;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 g2:=(public.pronto_restaurant_guest(slug,repeat('2',64),'request')->>'id')::uuid;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 tab2:=(public.pronto_restaurant_guest_decide(b,f,g2,'approve',1,true)->>'tab_id')::uuid;
 set local role anon;
 perform set_config('request.jwt.claim.sub','',true);
 perform public.pronto_restaurant_guest(slug,repeat('2',64),'claim',repeat('b',64));
 perform public.pronto_restaurant_guest_identify(slug,repeat('b',64),'Fixture Customer','+258841234567','restaurant-guest-v1',true);
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.pronto_restaurant_loyalty(b,f,'verify',jsonb_build_object('session_id',g2,'present',true));
 r:=public.pronto_restaurant_loyalty(b,f,'reward_financial_create','{"kind":"percent_discount","discount_bps":1000,"name":"Desconto teste","points_cost":10,"min_spend_cents":1000,"valid_days":30}'::jsonb);
 reward:=(r->>'rule_key')::uuid;
 reset role;
 update pronto_private.loyalty_rewards set enabled=true where id=reward;
 set local role authenticated;
 foreach i in array array[p,p2] loop
  declare item uuid:=gen_random_uuid();
  begin
   perform public.pronto_restaurant_action('item_add',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',tab2,'operation_id',item,'product_id',i,'quantity','1','send_to_kitchen',false));
   perform public.pronto_restaurant_action('counter_deliver',jsonb_build_object('business_id',b,'branch_id',f,'tab_id',tab2,'item_id',item));
  end;
 end loop;
 r:=public.pronto_restaurant_loyalty_reservation(b,f,'reserve',jsonb_build_object('request_key',gen_random_uuid(),'tab_id',tab2,'reward_id',reward));
 hold:=(r->>'redemption_id')::uuid;
 q:=public.pronto_restaurant_checkout(b,f,tab2,'quote');
 if q->>'discount_cents'<>'2320' or q->>'subtotal_cents'<>'23200' or q->>'total_cents'<>'20880' or q->'financial_reward'->>'redemption_id'<>hold::text then raise exception 'discount quote mismatch'; end if;
 payment:=jsonb_build_object('operation_id',key,'method','cash','cash_received_cents',21000,'expected_total_cents',20880,'session_id',cash,'confirmed',false,'reference','','quote_fingerprint',q->>'fingerprint');
 begin
  perform public.pronto_restaurant_checkout(b,f,tab2,'pay',payment||jsonb_build_object('expected_total_cents',20881));
  raise exception 'incorrect amount charged';
 exception when invalid_parameter_value then if sqlerrm<>'restaurant_total_changed' then raise; end if; end;
 reset role;
 if (select status from pronto_private.loyalty_redemptions where id=hold)<>'reserved' or (select count(*) from public.pronto_sales where business_id=b)<>1 then raise exception 'failed payment had effects'; end if;
 set local role authenticated;
 r:=public.pronto_restaurant_checkout(b,f,tab2,'pay',payment);
 sale:=(r->>'sale_id')::uuid;
 if r->>'total_cents'<>'20880' or r->>'change_cents'<>'120' then raise exception 'payment total mismatch'; end if;
 r:=public.pronto_restaurant_checkout(b,f,tab2,'pay',payment);
 if r->>'duplicate'<>'true' or r->>'sale_id'<>sale::text then raise exception 'payment replay mismatch'; end if;
 reset role;
 if (select count(*) from public.pronto_sales where business_id=b)<>2 or
 (select net_subtotal_cents from public.pronto_sales where id=sale)<>18000 or
 (select vat_amount_cents from public.pronto_sales where id=sale)<>2880 or
 (select stock from public.pronto_products where id=p)<>8 or
 (select stock from public.pronto_products where id=p2)<>9 or
 (select count(*) from pronto_private.loyalty_ledger where redemption_id=hold and kind='consume' and points_delta=-10)<>1 or
 (select status from pronto_private.loyalty_redemptions where id=hold)<>'consumed'
 then raise exception 'settlement or stock/points mismatch'; end if;
 perform pronto_private.loyalty_financial_assert_sale(b,f,sale,23200,2320);
 set local role authenticated;
 perform public.pronto_fiscal_sale_identity_save(b,sale,'Fixture Customer','987654321','Fixture address',false,null,null);
 r:=public.pronto_fiscal_document_preview(b,'FR',sale,null);
 if (r->>'total_cents')::bigint<>20880 or (r->>'net_cents')::bigint<>18000 or (r->>'vat_cents')::bigint<>2880
  or (select sum((v->>'discount_cents')::bigint) from jsonb_array_elements(r->'lines_snapshot') v)<>2320
 then raise exception 'FR fiscal preview mismatch'; end if;
 document:=public.pronto_fiscal_document_issue(b,'FR',sale,null,series,fiscal_key);
 if public.pronto_fiscal_document_issue(b,'FR',sale,null,series,fiscal_key) is distinct from document then raise exception 'FR issuance replay mismatch'; end if;
 entry_id_result:=public.pronto_gl_post_document(b,document);
 replay_entry:=public.pronto_gl_post_document(b,document);
 if entry_id_result is distinct from replay_entry then raise exception 'GL replay mismatch'; end if;
 reset role;
 if (select count(*) from public.pronto_issued_fiscal_documents where business_id=b and related_sale_id=sale)<>1
 or (select count(*) from public.pronto_gl_entries where business_id=b and source_document_id=document)<>1
 or (select last_number from public.pronto_fiscal_series where id=series)<>1 then raise exception 'duplicate FR or GL'; end if;
 perform pronto_private.loyalty_financial_assert_gl(b,document,entry_id_result);
 set local role authenticated;
 refund:=jsonb_build_object('business_id',b,'branch_id',f,'sale_id',sale,'session_id',cash,
 'idempotency_key',gen_random_uuid(),'method','cash','reason','Devolucao de teste','manually_confirmed',true,
 'items',jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'resellable',true)));
 r:=public.pronto_return_action('return_confirm',refund);
 ret1:=(r->>'return_id')::uuid;
 if r->>'amount_cents'<>'10440' or r->>'fully_returned'<>'false' then raise exception 'partial fiscal refund mismatch'; end if;
 reset role;
 if exists(select 1 from pronto_private.loyalty_ledger where redemption_id=hold and kind='redemption_refund') then raise exception 'partial refund restored reward'; end if;
 set local role authenticated;
 refund:=refund||jsonb_build_object('idempotency_key',gen_random_uuid(),'items',jsonb_build_array(jsonb_build_object('product_id',p2,'quantity',1,'resellable',false)));
 r:=public.pronto_return_action('return_confirm',refund);
 ret2:=(r->>'return_id')::uuid;
 if r->>'amount_cents'<>'10440' or r->>'fully_returned'<>'true' then raise exception 'complete fiscal refund mismatch'; end if;
 r:=public.pronto_return_action('return_confirm',refund);
 if r->>'duplicate'<>'true' or r->>'return_id'<>ret2::text then raise exception 'refund replay mismatch'; end if;
 reset role;
 if (select status from pronto_private.loyalty_redemptions where id=hold)<>'reversed'
 or (select count(*) from pronto_private.loyalty_ledger where redemption_id=hold and kind='redemption_refund' and points_delta=10)<>1
 or (select coalesce(sum(points_delta),0) from pronto_private.loyalty_ledger where business_id=b and member_id=m)<>20
 or (select stock from public.pronto_products where id=p)<>9
 or (select stock from public.pronto_products where id=p2)<>9
 or (select sum(net_amount_cents) from public.pronto_return_headers where sale_id=sale)<>18000
 or (select sum(vat_amount_cents) from public.pronto_return_headers where sale_id=sale)<>2880
 then raise exception 'return reconciliation mismatch'; end if;
 -- Use one NC per actual return: the existing cash-refund GL contract requires
 -- that each credit note match its corresponding refund amount and be used once.
 select jsonb_agg(jsonb_build_object('line_index',ord-1,'amount_cents',(ln->>'total_cents')::bigint) order by ord)
 into adjustments from public.pronto_issued_fiscal_documents d cross join lateral jsonb_array_elements(d.lines_snapshot) with ordinality a(ln,ord)
 where d.id=document and ln->>'description'='Artigo A';
 select jsonb_agg(jsonb_build_object('line_index',ord-1,'amount_cents',(ln->>'total_cents')::bigint) order by ord)
 into adjustments2 from public.pronto_issued_fiscal_documents d cross join lateral jsonb_array_elements(d.lines_snapshot) with ordinality a(ln,ord)
 where d.id=document and ln->>'description'='Artigo B';
 set local role authenticated;
 note_id:=public.pronto_fiscal_note_issue(b,'NC',document,'Devolucao do artigo A',adjustments,nc_series,note_key);
 note_id2:=public.pronto_fiscal_note_issue(b,'NC',document,'Devolucao do artigo B',adjustments2,nc_series,note_key2);
 if public.pronto_fiscal_note_issue(b,'NC',document,'Devolucao do artigo A',adjustments,nc_series,note_key) is distinct from note_id
 then raise exception 'NC replay mismatch'; end if;
 gl_ret1:=public.pronto_gl_post_operation(b,'customer_refund',ret1,null,null,note_id::text);
 gl_ret2:=public.pronto_gl_post_operation(b,'customer_refund',ret2,null,null,note_id2::text);
 if public.pronto_gl_post_operation(b,'customer_refund',ret1,null,null,note_id::text) is distinct from gl_ret1
 then raise exception 'refund GL replay mismatch'; end if;
 reset role;
 if (select count(*) from public.pronto_issued_fiscal_documents where id in (note_id,note_id2) and original_document_id=document and document_type='NC' and net_cents=9000 and vat_cents=1440 and total_cents=10440)<>2
 or (select count(*) from public.pronto_gl_entries where business_id=b and source_document_id in (note_id,note_id2))<>2
 or (select count(*) from public.pronto_gl_entries where business_id=b and source_kind='customer_refund' and source_record_id in (ret1,ret2)
  and debit_cents=10440 and credit_cents=10440)<>2
 or (select count(*) from public.pronto_return_headers where sale_id=sale)<>2
 then raise exception 'NC or accounting reconciliation mismatch'; end if;
 set constraints all immediate;
 if pronto_private.loyalty_financial_amount('fixed_discount',10000,100,250,null)<>250 then raise exception 'fixed discount mismatch'; end if;
 begin
  perform pronto_private.loyalty_financial_amount('percent_discount',10000,0,null,10000);
  raise exception 'zero-payment sale accepted';
 exception when invalid_parameter_value then null; end;
 if has_function_privilege('authenticated','pronto_private.loyalty_financial_consume(uuid,uuid,bigint,jsonb)','EXECUTE') then raise exception 'private settlement exposed'; end if;
end $test$;
rollback;
