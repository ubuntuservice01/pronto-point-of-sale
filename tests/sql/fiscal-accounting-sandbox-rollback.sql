BEGIN;
-- QA only. Every write is confined to session-local temporary tables.
DO $setup$
DECLARE t text;
BEGIN
 IF EXISTS(SELECT 1 FROM pronto_private.fiscal_issue_release WHERE enabled) THEN RAISE EXCEPTION 'QA requires official gate closed';END IF;
 FOREACH t IN ARRAY ARRAY['pronto_issued_fiscal_documents','pronto_gl_posting_config','pronto_gl_entries','pronto_gl_lines','pronto_gl_accounts','pronto_accounting_plans','pronto_branches','pronto_audit_events','pronto_payment_allocations','pronto_purchases','pronto_purchase_payments','pronto_expenses','pronto_return_headers'] LOOP
  EXECUTE format('CREATE TEMP TABLE %I (LIKE public.%I INCLUDING ALL) ON COMMIT DROP',t,t);
 END LOOP;
END $setup$;
CREATE FUNCTION pg_temp.qa_member_role(b uuid) RETURNS text LANGUAGE sql STABLE SET search_path='' AS $$ SELECT CASE WHEN b='aaaaaaaa-0000-4000-8000-000000000001'::uuid AND auth.uid()='aaaaaaaa-0000-4000-8000-000000000002'::uuid THEN 'owner' END $$;
CREATE FUNCTION pg_temp.qa_branch_allowed(b uuid,br uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$ SELECT pg_temp.qa_member_role(b)='owner' AND br='aaaaaaaa-0000-4000-8000-000000000003'::uuid $$;
DO $clone$
DECLARE f record; s text; n int:=0;
BEGIN
 FOR f IN SELECT proname,pg_get_functiondef(oid) def FROM pg_proc WHERE (pronamespace='pronto_private'::regnamespace AND proname IN ('post_fiscal_gl','fiscal_note_data','gl_payment_account','gl_post_operational','guard_gl_line_insert','guard_gl_posted','validate_gl_balance','guard_fiscal_required_fields')) OR (pronamespace='public'::regnamespace AND proname IN ('pronto_gl_report','pronto_gl_trial_balance')) ORDER BY CASE WHEN proname='gl_payment_account' THEN 0 ELSE 1 END LOOP
  s:=replace(f.def,'FUNCTION pronto_private.'||f.proname||'(','FUNCTION pg_temp.'||f.proname||'(');
  s:=replace(s,'FUNCTION public.'||f.proname||'(','FUNCTION pg_temp.'||f.proname||'(');
  s:=replace(s,'public.pronto_','pg_temp.pronto_');
  s:=replace(s,'cfg pronto_gl_posting_config,','cfg pg_temp.pronto_gl_posting_config,');
  s:=replace(s,'pronto_private.member_role(','pg_temp.qa_member_role(');
  s:=replace(s,'pronto_private.branch_allowed(','pg_temp.qa_branch_allowed(');
  s:=replace(s,'pronto_private.gl_payment_account(','pg_temp.gl_payment_account(');
  s:=replace(s,' SECURITY DEFINER',' SECURITY INVOKER');
  IF s NOT LIKE '%FUNCTION pg_temp.%' OR s LIKE '%public.pronto_%' THEN RAISE EXCEPTION 'QA clone scope';END IF;
  EXECUTE s; n:=n+1;
 END LOOP;
 IF n<>10 THEN RAISE EXCEPTION 'QA unexpected function count %',n;END IF;
END $clone$;
CREATE TRIGGER qa_lines_guard BEFORE INSERT ON pg_temp.pronto_gl_lines FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_gl_line_insert();
CREATE TRIGGER qa_lines_immutable BEFORE UPDATE OR DELETE ON pg_temp.pronto_gl_lines FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_gl_posted();
CREATE TRIGGER qa_entries_immutable BEFORE UPDATE OR DELETE ON pg_temp.pronto_gl_entries FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_gl_posted();
CREATE CONSTRAINT TRIGGER qa_entry_balance AFTER INSERT ON pg_temp.pronto_gl_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION pg_temp.validate_gl_balance();
CREATE TRIGGER qa_fields BEFORE INSERT ON pg_temp.pronto_issued_fiscal_documents FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_fiscal_required_fields();
DO $run$
DECLARE b uuid:='aaaaaaaa-0000-4000-8000-000000000001'; u uuid:='aaaaaaaa-0000-4000-8000-000000000002'; br uuid:='aaaaaaaa-0000-4000-8000-000000000003';
 d date:=(now() at time zone 'Africa/Maputo')::date; ft uuid:=gen_random_uuid(); fr uuid:=gen_random_uuid(); nc uuid:=gen_random_uuid(); nd uuid:=gen_random_uuid(); rc uuid:=gen_random_uuid();
 purchase uuid:=gen_random_uuid(); pay uuid:=gen_random_uuid(); expense uuid:=gen_random_uuid(); sale uuid:=gen_random_uuid(); e uuid; x uuid; j jsonb; ledger jsonb; trial jsonb; vat jsonb; note jsonb; typ text; rejected boolean;
 seller jsonb:='{"name":"QA SEM VALIDADE FISCAL","address":"Morada ficticia","nuit":"123456789"}';
 customer jsonb:='{"name":"QA cliente ficticio","address":"Morada ficticia","nuit":"987654321"}';
 l jsonb:='[{"description":"QA mercadoria","qty":1,"net_cents":8000000,"vat_cents":1280000,"total_cents":9280000,"rate_bps":1600,"unit_price_cents":9280000,"unit_net_price_cents":8000000,"discount_cents":0}]';
BEGIN
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 INSERT INTO pg_temp.pronto_accounting_plans(business_id,template_version,regime,created_by) VALUES(b,'MZ-PE-2009-base-v1','PGC-PE',u);
 INSERT INTO pg_temp.pronto_branches(id,business_id,name) VALUES(br,b,'QA - SEM VALIDADE FISCAL');
 INSERT INTO pg_temp.pronto_gl_accounts(business_id,code,name,official,postable)
 SELECT b,code,name,source_kind='official',postable FROM public.pronto_pgc_templates WHERE template_version='MZ-PE-2009-base-v1';
 INSERT INTO pg_temp.pronto_gl_accounts(business_id,code,name,official,postable) VALUES(b,'1.2.1.90001','QA MPesa',false,true),(b,'1.2.1.90002','QA EMola',false,true);
 INSERT INTO pg_temp.pronto_gl_posting_config(business_id,revenue_code,cash_code,bank_code,mpesa_code,emola_code,enabled,updated_by) VALUES(b,'7.1.1','1.1','1.2.1','1.2.1.90001','1.2.1.90002',true,u);
 INSERT INTO pg_temp.pronto_issued_fiscal_documents(id,business_id,branch_id,series_id,document_type,series_code,sequence_number,document_date,issued_by,related_sale_id,idempotency_key,seller_snapshot,customer_snapshot,lines_snapshot,net_cents,vat_cents,total_cents,payment_snapshot)
 VALUES(ft,b,br,gen_random_uuid(),'FT','QA-TESTE',1,d,u,sale,gen_random_uuid(),seller,customer,l,8000000,1280000,9280000,'{"amount_cents":0}'),
 (fr,b,br,gen_random_uuid(),'FR','QA-TESTE',1,d,u,gen_random_uuid(),gen_random_uuid(),seller,customer,'[{"description":"QA venda imediata","qty":1,"net_cents":100000,"vat_cents":16000,"total_cents":116000,"rate_bps":1600,"unit_price_cents":116000,"unit_net_price_cents":100000,"discount_cents":0}]',100000,16000,116000,'{"amount_cents":116000,"method":"cash"}');
 e:=pg_temp.post_fiscal_gl(b,ft); IF pg_temp.post_fiscal_gl(b,ft)<>e THEN RAISE EXCEPTION 'QA posting idempotence';END IF;
 PERFORM pg_temp.post_fiscal_gl(b,fr);
 FOREACH typ IN ARRAY ARRAY['NC','ND'] LOOP
  x:=CASE WHEN typ='NC' THEN nc ELSE nd END;
  note:=pg_temp.fiscal_note_data(b,typ,ft,'QA correcção fictícia',jsonb_build_array(jsonb_build_object('line_index',0,'amount_cents',CASE WHEN typ='NC' THEN 1160000 ELSE 580000 END)));
  INSERT INTO pg_temp.pronto_issued_fiscal_documents(id,business_id,branch_id,series_id,document_type,series_code,sequence_number,document_date,issued_by,related_sale_id,idempotency_key,seller_snapshot,customer_snapshot,lines_snapshot,net_cents,vat_cents,total_cents,payment_snapshot,original_document_id,correction_reason)
  VALUES(x,b,br,gen_random_uuid(),typ,'QA-TESTE',1,d,u,sale,gen_random_uuid(),seller,customer,note->'lines_snapshot',(note->>'net_cents')::bigint,(note->>'vat_cents')::bigint,(note->>'total_cents')::bigint,note->'payment_snapshot',ft,'QA correcção fictícia');
  PERFORM pg_temp.post_fiscal_gl(b,x);
 END LOOP;
 rejected:=false;BEGIN PERFORM pg_temp.fiscal_note_data(b,'NC',ft,'QA excesso','[{"line_index":0,"amount_cents":8700001}]');EXCEPTION WHEN OTHERS THEN IF SQLERRM='fiscal_credit_exceeds_remaining' THEN rejected:=true;ELSE RAISE;END IF;END;
 IF NOT rejected THEN RAISE EXCEPTION 'QA excess credit allowed';END IF;
 INSERT INTO pg_temp.pronto_issued_fiscal_documents(id,business_id,branch_id,series_id,document_type,series_code,sequence_number,document_date,issued_by,related_sale_id,idempotency_key,seller_snapshot,customer_snapshot,lines_snapshot,net_cents,vat_cents,total_cents,payment_snapshot,original_document_id)
 VALUES(rc,b,br,gen_random_uuid(),'RC','QA-TESTE',1,d,u,sale,gen_random_uuid(),seller,customer,'[{"description":"QA recebimento","qty":1,"net_cents":8700000,"vat_cents":0,"total_cents":8700000}]',8700000,0,8700000,'{"amount_cents":8700000,"method":"cash","settlement_only":true,"original_document_number":"FT QA-TESTE/1"}',ft);
 PERFORM pg_temp.post_fiscal_gl(b,rc);
 INSERT INTO pg_temp.pronto_purchases(id,business_id,branch_id,supplier,total_cents,items,created_by,supplier_id,balance_cents,supplier_nuit,document_number,net_amount_cents,vat_amount_cents,deductible_vat_cents)
 VALUES(purchase,b,br,'QA fornecedor',5800000,'[]',u,gen_random_uuid(),0,'111222333','QA COMPRA',5000000,800000,800000);
 e:=pg_temp.gl_post_operational(b,'purchase',purchase,'2.2'); IF pg_temp.gl_post_operational(b,'purchase',purchase,'2.2')<>e THEN RAISE EXCEPTION 'QA purchase idempotence';END IF;
 INSERT INTO pg_temp.pronto_purchase_payments(id,business_id,purchase_id,actor_id,amount_cents,method,idempotency_key,request_hash) VALUES(pay,b,purchase,u,5800000,'cash',gen_random_uuid(),'qa');
 PERFORM pg_temp.gl_post_operational(b,'purchase_payment',pay);
 INSERT INTO pg_temp.pronto_expenses(id,business_id,branch_id,label,amount_cents,operator_id,category,method,net_amount_cents,vat_amount_cents,deductible_vat_cents) VALUES(expense,b,br,'QA gastos de pessoal',500000,u,'Pessoal','cash',500000,0,0);
 PERFORM pg_temp.gl_post_operational(b,'expense',expense,'6.2.9');
 PERFORM pg_temp.gl_post_operational(b,'inventory_cost',ft,'2.2',3000000,'QA custo ficticio comprovado');
 SET CONSTRAINTS ALL IMMEDIATE;
 j:=pg_temp.pronto_gl_report(b,'journal',d,d,br,null);
 IF (j->>'entry_count')::int<>9 OR j->>'debit_cents'<>'35052000' OR j->>'credit_cents'<>'35052000' THEN RAISE EXCEPTION 'QA journal mismatch %',j-'rows';END IF;
 ledger:=pg_temp.pronto_gl_report(b,'ledger',d,d,br,'1.1');
 IF ledger->>'closing_cents'<>'2516000' THEN RAISE EXCEPTION 'QA cash balance %',ledger-'rows';END IF;
 trial:=pg_temp.pronto_gl_trial_balance(b,d,d,br,false);
 IF NOT (trial->>'balanced')::boolean OR trial#>>'{totals,closing_debit}'<>'8816000' OR trial#>>'{totals,closing_credit}'<>'8816000' THEN RAISE EXCEPTION 'QA trial mismatch %',trial-'rows';END IF;
 IF (pg_temp.pronto_gl_report(b,'ledger',d,d,br,'4.1.1')->>'closing_cents')::numeric<>0 OR (pg_temp.pronto_gl_report(b,'ledger',d,d,br,'4.2.1')->>'closing_cents')::numeric<>0 THEN RAISE EXCEPTION 'QA settlement mismatch';END IF;
 vat:=pronto_private.gl_vat_compute(1296000,80000,160000,800000,0,0);
 IF vat->>'period_payable'<>'416000' THEN RAISE EXCEPTION 'QA VAT mismatch';END IF;
 rejected:=false;BEGIN UPDATE pg_temp.pronto_gl_entries SET description='QA invalid';EXCEPTION WHEN OTHERS THEN IF SQLERRM='gl_posted_immutable' THEN rejected:=true;ELSE RAISE;END IF;END;
 IF NOT rejected THEN RAISE EXCEPTION 'QA immutable entry';END IF;
 IF (SELECT count(*) FROM pg_temp.pronto_audit_events)<>9 THEN RAISE EXCEPTION 'QA audit count';END IF;
 IF EXISTS(SELECT 1 FROM pronto_private.fiscal_issue_release WHERE enabled) THEN RAISE EXCEPTION 'QA gate changed';END IF;
 PERFORM set_config('pronto.qa.result',jsonb_build_object('status','PASS','documents',5,'journal_entries',j->'entry_count','journal_lines',j->'row_count','debits_cents',j->'debit_cents','credits_cents',j->'credit_cents','cash_cents',ledger->'closing_cents','trial',trial,'vat',vat,'audit_events',9,'sandbox_only',true)::text,true);
END $run$;
SELECT current_setting('pronto.qa.result')::jsonb AS result;
ROLLBACK;
