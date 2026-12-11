begin;
-- Run inside a transaction after the HF03 schema is available. Synthetic fixtures only.
-- All writes, including Auth rows and audit records, MUST be rolled back.
do $test$
declare owner_id uuid:=gen_random_uuid(); owner_sid uuid:=gen_random_uuid(); business uuid:=gen_random_uuid(); other_business uuid:=gen_random_uuid(); inspector uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); plan uuid; s text; j jsonb; n integer:=0;
begin
 select id into plan from public.pronto_plans order by id limit 1;
 if plan is null then raise exception 'hf03_test_plan_unavailable';end if;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(owner_id,'hf03-owner-'||owner_id||'@example.invalid',now(),'{}','{}'),(inspector,'hf03-inspector-'||inspector||'@example.invalid',now(),'{"pronto_fiscal_inspector":true}','{}');
 insert into auth.sessions(id,user_id,created_at,updated_at) values(owner_sid,owner_id,now(),now()),(sid,inspector,now(),now());
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_sid,'role','authenticated')::text,true);
 insert into public.pronto_businesses(id,name) values(business,'HF03 synthetic business'),(other_business,'HF03 synthetic other business');
 insert into public.pronto_subscriptions(business_id,plan_id,expires_at) values(business,plan,now()+interval '1 day'),(other_business,plan,now()+interval '1 day');
 insert into public.pronto_memberships(business_id,user_id,role,active) values(business,owner_id,'owner',true);
 -- Use the actual authenticated database role for public API calls.
 execute 'set local role authenticated';
 j:=public.pronto_inspection_admin(business,'list');if j->>'enabled'<>'false' then raise exception 'disabled_list_failed';end if;n:=n+1;
 begin perform public.pronto_inspection_admin(business,'grant',inspector,'HF03 test only',2);raise exception 'disabled_grant_allowed';exception when insufficient_privilege then n:=n+1;end;
 begin perform public.pronto_inspection_admin(other_business,'list');raise exception 'owner_cross_tenant_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'reset role';
 update pronto_private.fiscal_inspection_activation set enabled=true;
 execute 'set local role authenticated';
 j:=public.pronto_inspection_admin(business,'grant',inspector,'HF03 test only',2);if jsonb_array_length(j->'grants')<>1 then raise exception 'grant_failed';end if;n:=n+1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',inspector,'session_id',sid,'role','authenticated')::text,true);
 j:=public.pronto_inspection_read('open');if j->>'business_id'<>business::text then raise exception 'scope_failed';end if;n:=n+1;
 foreach s in array array['documents','series','journal','ledger','trial_balance','vat','audit'] loop
 j:=public.pronto_inspection_read(s,current_date-1,current_date,false);if j->>'business_id'<>business::text or j->>'section'<>s or j->>'read_only'<>'true' then raise exception 'read_failed_%',s;end if;
 if s='audit' and jsonb_array_length((j->>'data_json')::jsonb->'rows')<>3 then raise exception 'audit_scope_failed';end if;
 n:=n+1;
 end loop;
 j:=public.pronto_inspection_read('documents',current_date-1,current_date,true);n:=n+1;
 begin perform public.pronto_inspection_admin(other_business,'list');raise exception 'cross_tenant_allowed';exception when insufficient_privilege then n:=n+1;end;
 begin perform public.pronto_inspection_admin(business,'list');raise exception 'owner_access_allowed';exception when insufficient_privilege then n:=n+1;end;
 begin perform public.pronto_inspection_read('invalid',current_date,current_date,false);raise exception 'invalid_section_allowed';exception when others then if sqlerrm<>'inspection_section_invalid' then raise;end if;n:=n+1;end;
 begin perform public.pronto_inspection_read('documents',current_date-400,current_date,false);raise exception 'invalid_range_allowed';exception when others then if sqlerrm<>'inspection_period_invalid' then raise;end if;n:=n+1;end;
 begin perform 1 from pronto_private.fiscal_inspection_grants;raise exception 'direct_grant_read_allowed';exception when insufficient_privilege then n:=n+1;end;
 begin delete from pronto_private.fiscal_inspection_log;raise exception 'direct_audit_delete_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'reset role';
 begin insert into public.pronto_memberships(business_id,user_id,role,active) values(business,inspector,'owner',true);raise exception 'commercial_role_allowed';exception when insufficient_privilege then n:=n+1;end;
 begin insert into pronto_private.ubuntu_super_admins(user_id,active) values(inspector,true);raise exception 'super_role_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',inspector,'session_id',gen_random_uuid(),'role','authenticated')::text,true);
 begin perform public.pronto_inspection_read('open');raise exception 'invalid_session_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'reset role';
 update pronto_private.fiscal_inspection_grants set granted_at=now()-interval '3 hours',expires_at=now()-interval '1 hour' where inspector_id=inspector;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',inspector,'session_id',sid,'role','authenticated')::text,true);
 begin perform public.pronto_inspection_read('open');raise exception 'expired_grant_allowed';exception when insufficient_privilege then n:=n+1;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'session_id',owner_sid,'role','authenticated')::text,true);
 perform public.pronto_inspection_admin(business,'grant',inspector,'HF03 test renewal',2);
 perform public.pronto_inspection_admin(business,'revoke',inspector);n:=n+1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',inspector,'session_id',sid,'role','authenticated')::text,true);
 begin perform public.pronto_inspection_read('open');raise exception 'revoked_grant_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'reset role';
 if (select count(*) from pronto_private.fiscal_inspection_log where inspector_id=inspector)<>12 then raise exception 'audit_count_mismatch';end if;n:=n+1;
 begin delete from pronto_private.fiscal_inspection_log where inspector_id=inspector;raise exception 'audit_deletion_allowed';exception when others then if sqlerrm<>'gl_posted_immutable' then raise;end if;n:=n+1;end;
 execute 'set local role anon';
 begin perform public.pronto_inspection_read('open');raise exception 'anon_allowed';exception when insufficient_privilege then n:=n+1;end;
 execute 'reset role';
 if n<>28 then raise exception 'unexpected_test_count %',n;end if;
end $test$;
rollback;
