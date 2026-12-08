-- Phase 11.1 candidate, not applied to production. Based on the exact main migration.
-- Preserve existing public endpoint, authorization and grants.
create or replace function public.pronto_restaurant_loyalty(p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text; member uuid; sess pronto_private.restaurant_guest_sessions%rowtype;
 profile pronto_private.restaurant_guest_profiles%rowtype; program pronto_private.loyalty_programs%rowtype;
 existing_rule uuid; next_version integer; new_rule pronto_private.loyalty_rule_versions%rowtype;
 previous_rule pronto_private.loyalty_rule_versions%rowtype; expected_version integer;
 company_scope boolean; can_manage_company boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if coalesce(role_name,'') not in ('owner','manager','cashier') or
  (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096
  or p_action not in ('snapshot','configure','rule','verify','pause','reward_create','reward_toggle') then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 company_scope:=coalesce(pronto_private.branch_allowed(p_business,null),false);
 can_manage_company:=company_scope and role_name in ('owner','manager');
 if p_action='snapshot' then
  return jsonb_build_object(
   'enabled',coalesce((select enabled from pronto_private.loyalty_programs where business_id=p_business),false),
   'rules',coalesce((select jsonb_agg(jsonb_build_object('id',id,'rule_key',rule_key,'version',version,
    'kind',kind,'points',points,'min_spend_cents',min_spend_cents,'visits_required',visits_required,
    'window_days',window_days,'priority',priority,'enabled',enabled) order by priority desc)
    from pronto_private.loyalty_rule_versions r where business_id=p_business
     and (branch_id is null or branch_id=p_branch) and not exists
     (select 1 from pronto_private.loyalty_rule_versions newer where newer.rule_key=r.rule_key
      and newer.business_id=r.business_id and newer.version>r.version)),'[]'::jsonb),
   'company_metrics_visible',can_manage_company,
   'can_configure_program',can_manage_company,
   'total_members',case when can_manage_company then (select count(*) from pronto_private.loyalty_members where business_id=p_business) else null end,
   'total_visits',(select count(*) from pronto_private.loyalty_visits where business_id=p_business and branch_id=p_branch),
   'points_issued',case when can_manage_company then coalesce((select sum(points_delta) from pronto_private.loyalty_ledger where business_id=p_business),0) else null end,
   'rewards',coalesce((select jsonb_agg(jsonb_build_object(
     'id',r.id,'name',r.name,'description',r.description,'points_cost',r.points_cost,
     'kind',r.kind,'enabled',r.enabled,'branch_id',r.branch_id,
     'starts_at',r.starts_at,'ends_at',r.ends_at)
     order by r.name,r.id)
     from pronto_private.loyalty_rewards r
     where r.business_id=p_business and r.branch_id=p_branch),'[]'::jsonb));
 end if;
 if p_action='verify' then
  if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active'
   or not exists(select 1 from pronto_private.loyalty_programs
    where business_id=p_business and enabled)
   or p_data->'present' is distinct from 'true'::jsonb
   or p_data-array['session_id','present']<>'{}'::jsonb then
   raise exception 'loyalty_presence_required' using errcode='42501'; end if;
  if coalesce(p_data->>'session_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
   raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  select * into sess from pronto_private.restaurant_guest_sessions
    where id=(p_data->>'session_id')::uuid and business_id=p_business and branch_id=p_branch
     and status='authorized' and credential_rotated and expires_at>now();
  if not found then raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  -- Match guest approval/identity/closure lock order: QR -> tab -> session.
  -- Serialize different devices in the same occupancy before checking members.
  perform 1 from pronto_private.restaurant_table_qr q
   where q.table_id=sess.table_id and q.business_id=p_business and q.branch_id=p_branch
    and q.slug=sess.qr_slug and q.active for update;
  if not found then raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  perform 1 from pronto_private.restaurant_tabs t
   where t.id=sess.tab_id and t.business_id=p_business and t.branch_id=p_branch
    and t.table_id=sess.table_id and t.state='open' for update;
  if not found then raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  select * into sess from pronto_private.restaurant_guest_sessions s
   where s.id=sess.id and s.business_id=p_business and s.branch_id=p_branch
    and s.status='authorized' and s.credential_rotated and s.expires_at>now() for update;
  if not found or pronto_private.restaurant_premium_state(p_business,p_branch) is distinct from 'active'
   or not exists(select 1 from pronto_private.restaurant_table_qr q where q.table_id=sess.table_id
    and q.business_id=p_business and q.branch_id=p_branch and q.slug=sess.qr_slug and q.active)
   or not exists(select 1 from pronto_private.restaurant_tabs t where t.id=sess.tab_id
    and t.business_id=p_business and t.branch_id=p_branch and t.table_id=sess.table_id and t.state='open')
   then raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  select * into profile from pronto_private.restaurant_guest_profiles where session_id=sess.id;
  if not found or profile.phone !~ '^\+[1-9][0-9]{7,14}$' then
   raise exception 'loyalty_identity_required' using errcode='22023'; end if;
  insert into pronto_private.loyalty_members(business_id,phone_normalized,display_name,verified_at,verified_by)
   values(p_business,profile.phone,profile.name,now(),actor)
   on conflict(business_id,phone_normalized) do update set verified_at=excluded.verified_at,verified_by=excluded.verified_by
   returning id into member;
  if exists(select 1 from pronto_private.loyalty_verified_sessions v
    join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
    where s.tab_id=sess.tab_id and s.business_id=p_business and s.branch_id=p_branch
     and v.business_id=p_business and v.member_id<>member) then
   raise exception 'loyalty_shared_visit_requires_review' using errcode='22023'; end if;
  insert into pronto_private.loyalty_verified_sessions(session_id,business_id,member_id,verified_by)
   values(sess.id,p_business,member,actor)
   on conflict(session_id) do nothing;
  if not exists(select 1 from pronto_private.loyalty_verified_sessions
    where session_id=sess.id and member_id=member and business_id=p_business)
   then raise exception 'loyalty_identity_conflict' using errcode='22023'; end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(p_business,actor,'restaurant.loyalty_verified',jsonb_build_object('branch_id',p_branch,'session_id',sess.id));
  return jsonb_build_object('verified',true,'member_id',member);
 end if;
 if coalesce(role_name,'') not in ('owner','manager') then raise exception 'loyalty_admin_only' using errcode='42501'; end if;
 if p_action='configure' then
  if not can_manage_company then raise exception 'loyalty_company_scope_required' using errcode='42501'; end if;
  if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or p_data-array['enabled']<>'{}'::jsonb then raise exception 'loyalty_invalid' using errcode='22023'; end if;
  insert into pronto_private.loyalty_programs(business_id,enabled,updated_by)
   values(p_business,(p_data->>'enabled')::boolean,actor)
  on conflict(business_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 elsif p_action='reward_create' then
  if jsonb_typeof(p_data->'name')<>'string'
    or length(btrim(p_data->>'name')) not between 3 and 120
    or coalesce(p_data->>'points_cost','') !~ '^[1-9][0-9]{0,6}$'
    or length(coalesce(p_data->>'description',''))>1000
    or p_data-array['name','description','points_cost']<>'{}'::jsonb then
   raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  insert into pronto_private.loyalty_rewards
   (business_id,branch_id,name,description,kind,points_cost,enabled)
  values(p_business,p_branch,btrim(p_data->>'name'),coalesce(p_data->>'description',''),
   'benefit',(p_data->>'points_cost')::integer,false)
  returning id into existing_rule;
 elsif p_action='reward_toggle' then
  if coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or jsonb_typeof(p_data->'enabled')<>'boolean'
   or p_data-array['reward_id','enabled']<>'{}'::jsonb then
    raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  update pronto_private.loyalty_rewards r
   set enabled=(p_data->>'enabled')::boolean
   where r.id=(p_data->>'reward_id')::uuid and r.business_id=p_business
    and r.branch_id=p_branch and r.kind='benefit'
  returning id into existing_rule;
  if existing_rule is null then
    raise exception 'loyalty_reward_not_found' using errcode='42501'; end if;
 elsif p_action='pause' then
  if coalesce(p_data->>'rule_key','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
   or coalesce(p_data->>'expected_version','') !~ '^[1-9][0-9]{0,8}$'
   or p_data-array['rule_key','expected_version']<>'{}'::jsonb then
    raise exception 'loyalty_rule_invalid' using errcode='22023'; end if;
  existing_rule:=(p_data->>'rule_key')::uuid;
  expected_version:=(p_data->>'expected_version')::integer;
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  if exists(select 1 from pronto_private.loyalty_rule_versions r where r.business_id=p_business and r.rule_key=existing_rule and r.branch_id is distinct from p_branch) then
   raise exception 'loyalty_rule_scope_denied' using errcode='42501'; end if;
  select * into previous_rule from pronto_private.loyalty_rule_versions
   where business_id=p_business and branch_id=p_branch and rule_key=existing_rule
   order by version desc limit 1;
  if not found or previous_rule.version<>expected_version then
   raise exception 'loyalty_rule_changed' using errcode='40001'; end if;
  if not previous_rule.enabled then
   raise exception 'loyalty_rule_already_paused' using errcode='22023'; end if;
  next_version:=previous_rule.version+1;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,enabled,kind,min_spend_cents,visits_required,
    window_days,points,priority,starts_at,ends_at,created_by)
  values(p_business,p_branch,existing_rule,next_version,false,previous_rule.kind,
   previous_rule.min_spend_cents,previous_rule.visits_required,previous_rule.window_days,
   previous_rule.points,previous_rule.priority,now(),null,actor);
 elsif p_action='rule' then
  if p_data-array['kind','points','min_spend_cents','visits_required','window_days','priority','rule_key']<>'{}'::jsonb
   or coalesce(p_data->>'kind','') not in ('visit','frequency','spend')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
  -- A lineage is bound to its original branch; a new version cannot move it.
  if exists(select 1 from pronto_private.loyalty_rule_versions r where r.business_id=p_business and r.rule_key=existing_rule and r.branch_id is distinct from p_branch) then
   raise exception 'loyalty_rule_scope_denied' using errcode='42501'; end if;
  select coalesce(max(version),0)+1 into next_version from pronto_private.loyalty_rule_versions
   where business_id=p_business and rule_key=existing_rule;
  insert into pronto_private.loyalty_rule_versions
   (business_id,branch_id,rule_key,version,kind,min_spend_cents,visits_required,window_days,points,priority,created_by)
  values(p_business,p_branch,existing_rule,next_version,p_data->>'kind',
   (p_data->>'min_spend_cents')::bigint,(p_data->>'visits_required')::integer,
   (p_data->>'window_days')::integer,(p_data->>'points')::integer,
   coalesce((p_data->>'priority')::integer,0),actor) returning * into new_rule;
  if (new_rule.kind='visit' and new_rule.visits_required<>1) or
   (new_rule.kind='frequency' and new_rule.visits_required<2) then
    raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
 end if;
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_'||p_action,
  jsonb_build_object('branch_id',p_branch,'record_id',existing_rule,'version',next_version));
 return jsonb_build_object('ok',true,'rule_key',existing_rule,'version',next_version);
end $$;
revoke execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;

-- Phase 11 QR candidate. Existing public capabilities retain their grants.
-- No new access to the private schema or secret/token storage.
CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest(p_slug uuid, p_secret text, p_action text, p_new_secret text DEFAULT NULL::text, p_device text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_q pronto_private.restaurant_table_qr%rowtype;
 v_s pronto_private.restaurant_guest_sessions%rowtype;
 v_hash bytea; v_new_hash bytea; v_tab uuid; v_ref text; v_state jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' or
  coalesce(p_action,'') not in ('request','status','claim','leave') or
  length(coalesce(p_device,''))>80 then raise exception 'restaurant_guest_invalid' using errcode='22023'; end if;
 v_hash:=extensions.digest(p_secret,'sha256');
 if p_action='claim' then
  if coalesce(p_new_secret,'') !~ '^[a-f0-9]{64}$' or p_new_secret=p_secret then
   raise exception 'restaurant_guest_invalid' using errcode='22023'; end if;
  v_new_hash:=extensions.digest(p_new_secret,'sha256');
 end if;
 -- Read only recovery is intentionally available when Premium has expired.
 if p_action='status' then
  select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug and token_hash=v_hash;
  if not found then return null; end if;
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 select * into v_q from pronto_private.restaurant_table_qr where slug=p_slug;
 if not found then return null; end if;
 if p_action='request' then
  perform pg_advisory_xact_lock(hashtextextended('restaurant-qr:'||v_q.branch_id::text,0));
 end if;
 -- Lock order: QR, existing tab (if needed), session. Tab-close trigger never
 -- locks a QR, so a simultaneous payment cannot deadlock with approval.
 select * into v_q from pronto_private.restaurant_table_qr where slug=p_slug for update;
 if not found then return null; end if;
 if p_action='request' then
  select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug and token_hash=v_hash;
  if found then return pronto_private.restaurant_guest_state(v_s); end if;
  if not v_q.active then return null; end if;
  perform pronto_private.require_restaurant_premium(v_q.business_id,v_q.branch_id);
  -- No client supplied IP/header is trusted as a rate-limit identity. Limits
  -- remain effective when an attacker changes token, browser label or headers.
  if (select count(*) from pronto_private.restaurant_guest_sessions where table_id=v_q.table_id
       and status='pending' and expires_at>now())>=12
   or (select count(*) from pronto_private.restaurant_guest_sessions where table_id=v_q.table_id
       and created_at>now()-interval '1 hour')>=60
   or (select count(*) from pronto_private.restaurant_guest_sessions where business_id=v_q.business_id
       and branch_id=v_q.branch_id and created_at>now()-interval '1 hour')>=300
   or (select count(*) from pronto_private.restaurant_guest_sessions where business_id=v_q.business_id
       and branch_id=v_q.branch_id and status in ('pending','authorized') and expires_at>now())>=500 then
   raise exception 'restaurant_guest_rate_limited' using errcode='P0001'; end if;
  select id into v_tab from pronto_private.restaurant_tabs
   where table_id=v_q.table_id and state='open' for update;
  loop
   v_ref:=upper(substr(encode(extensions.gen_random_bytes(8),'hex'),1,8));
   exit when not exists(select 1 from pronto_private.restaurant_guest_sessions
    where business_id=v_q.business_id and branch_id=v_q.branch_id and reference=v_ref);
  end loop;
  insert into pronto_private.restaurant_guest_sessions(business_id,branch_id,table_id,qr_slug,tab_id,token_hash,reference,device)
   values(v_q.business_id,v_q.branch_id,v_q.table_id,v_q.slug,v_tab,v_hash,v_ref,
    regexp_replace(btrim(coalesce(p_device,'')),'[[:cntrl:]]','','g')) returning * into v_s;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(v_q.business_id,null,'restaurant.access_requested',jsonb_build_object('branch_id',v_q.branch_id,
    'table_id',v_q.table_id,'session_id',v_s.id));
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 -- Prioritize the original capability. Only use the replacement for lost-response
 -- recovery when the original no longer exists. Never mix two existing sessions.
 select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug
  and token_hash=v_hash for update;
 if not found then
  if p_action<>'claim' then return null; end if;
  select * into v_s from pronto_private.restaurant_guest_sessions where qr_slug=p_slug
   and credential_rotated and token_hash=v_new_hash for update;
  if not found then return null; end if;
 elsif p_action='claim' and exists(select 1 from pronto_private.restaurant_guest_sessions s
   where s.qr_slug=p_slug and s.token_hash=v_new_hash and s.id<>v_s.id) then
  raise exception 'restaurant_guest_claim_conflict' using errcode='40001';
 end if;
 v_state:=pronto_private.restaurant_guest_state(v_s);
 if p_action='leave' then
  if v_state->>'status' in ('pending','authorized') then
   update pronto_private.restaurant_guest_sessions set status='revoked',revision=revision+1,
    decided_at=now(),reason='Sessão terminada pelo cliente',last_decision='leave' where id=v_s.id returning * into v_s;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(v_s.business_id,null,'restaurant.access_left',jsonb_build_object('branch_id',v_s.branch_id,'session_id',v_s.id));
  end if;
  return pronto_private.restaurant_guest_state(v_s);
 end if;
 if v_state->>'status'<>'authorized' then return v_state; end if;
 perform pronto_private.require_restaurant_premium(v_s.business_id,v_s.branch_id);
 if not v_s.credential_rotated then
  if v_state->>'can_claim'<>'true' then return v_state; end if;
  update pronto_private.restaurant_guest_sessions set token_hash=v_new_hash,credential_rotated=true,
   revision=revision+1 where id=v_s.id returning * into v_s;
 elsif v_s.token_hash<>v_new_hash then
  raise exception 'restaurant_guest_already_claimed' using errcode='40001';
 end if;
 return pronto_private.restaurant_guest_state(v_s);
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest_identify(p_slug uuid, p_secret text, p_name text, p_phone text, p_notice_version text, p_accepted boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s pronto_private.restaurant_guest_sessions%rowtype; n text:=btrim(coalesce(p_name,'')); ph text; changed boolean;
 previous pronto_private.restaurant_guest_profiles%rowtype;
begin
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,true);
 perform pronto_private.restaurant_order_require_active(s);
 if length(n) not between 2 and 80 or n ~ '[[:cntrl:]]' or length(coalesce(p_phone,''))>40
  or coalesce(p_phone,'') !~ '^[+0-9 ().-]+$' or p_accepted is not true
  or p_notice_version is distinct from 'restaurant-guest-v1' then
  raise exception 'restaurant_identity_invalid' using errcode='22023'; end if;
 ph:=regexp_replace(p_phone,'[ ().-]','','g');
 if left(ph,2)='00' then ph:='+'||substr(ph,3); end if;
 if ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'restaurant_identity_invalid' using errcode='22023'; end if;
 select * into previous from pronto_private.restaurant_guest_profiles where session_id=s.id;
 -- The declaration and the in-person verification share the same session lock.
 -- A verified identity cannot be silently replaced by a browser; an identical
 -- retry remains allowed. A new visit is required to correct verified identity.
 if exists(select 1 from pronto_private.loyalty_verified_sessions v
   where v.session_id=s.id and v.business_id=s.business_id)
  and (previous.name,previous.phone,previous.notice_version) is distinct from (n,ph,p_notice_version)
 then raise exception 'restaurant_identity_verified_locked' using errcode='42501'; end if;
 if found and (previous.name,previous.phone,previous.notice_version) is distinct from (n,ph,p_notice_version)
  and previous.updated_at>now()-interval '5 seconds' then
  raise exception 'restaurant_identity_rate_limited' using errcode='P0001'; end if;
 insert into pronto_private.restaurant_guest_profiles(session_id,name,phone,notice_version)
 values(s.id,n,ph,p_notice_version)
 on conflict(session_id) do update set name=excluded.name,phone=excluded.phone,
  notice_version=excluded.notice_version,updated_at=now()
 where (restaurant_guest_profiles.name,restaurant_guest_profiles.phone,restaurant_guest_profiles.notice_version)
  is distinct from (excluded.name,excluded.phone,excluded.notice_version);
 changed:=found;
 if changed then
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
  values(s.business_id,null,'restaurant.guest_identity_declared',jsonb_build_object('branch_id',s.branch_id,
   'session_id',s.id,'notice_version',p_notice_version,'verified',false));
 end if;
 return jsonb_build_object('name',n,'phone',ph,'notice_version',p_notice_version,'verified',false);
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest_loyalty(p_slug uuid, p_secret text, p_action text DEFAULT 'snapshot'::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s pronto_private.restaurant_guest_sessions%rowtype; member uuid; v_enabled boolean;
 v_available bigint; v_reserved bigint; v_marketing boolean; v_consent pronto_private.loyalty_consents%rowtype;
 v_history jsonb; v_rewards jsonb; v_want boolean;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_secret,'') !~ '^[a-f0-9]{64}$'
  or coalesce(p_action,'') not in ('snapshot','consent') or jsonb_typeof(p_data) is distinct from 'object'
  or pg_column_size(p_data)>512 then raise exception 'loyalty_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
 -- Consent is a write. Serialize with QR rotation, session revocation and tab
 -- closure before validating the capability. Read-only post-payment recovery stays.
 if p_action='consent' then
  perform pronto_private.restaurant_order_session(p_slug,p_secret,true);
 end if;
 select gs.* into s from pronto_private.restaurant_guest_sessions gs
 where gs.qr_slug=p_slug and gs.token_hash=extensions.digest(p_secret,'sha256')
  and gs.credential_rotated and gs.expires_at>now()
  and (gs.status='authorized'
   or (gs.status='closed' and gs.last_decision='tab_closed' and
    exists(select 1 from pronto_private.restaurant_tabs t
     join public.pronto_sales a on a.id=t.sale_id and a.business_id=t.business_id
      and a.branch_id=t.branch_id
     where t.id=gs.tab_id and t.business_id=gs.business_id and t.branch_id=gs.branch_id
      and t.state='paid' and t.closed_at>now()-interval '30 minutes')));
 if not found then raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 if not exists(select 1 from pronto_private.restaurant_table_qr q
   where q.slug=p_slug and q.table_id=s.table_id and q.business_id=s.business_id
    and q.branch_id=s.branch_id and q.active)
  or pronto_private.restaurant_premium_state(s.business_id,s.branch_id)<>'active'
  or not exists(select 1 from pronto_private.restaurant_tabs t
   where t.id=s.tab_id and t.business_id=s.business_id and t.branch_id=s.branch_id
    and (t.state='open' or (s.status='closed' and t.state='paid'
     and t.closed_at>now()-interval '30 minutes'))) then
   raise exception 'loyalty_session_unavailable' using errcode='42501'; end if;
 select coalesce(p.enabled,false) into v_enabled
 from pronto_private.loyalty_programs p where p.business_id=s.business_id;
 if not coalesce(v_enabled,false) then
  return jsonb_build_object('enabled',false,'verified',false); end if;
 select m.member_id into member from pronto_private.loyalty_verified_sessions m
 where m.session_id=s.id and m.business_id=s.business_id;
 if member is null then
  return jsonb_build_object('enabled',true,'verified',false); end if;
 if p_action='consent' then
  if s.status<>'authorized' then
   raise exception 'loyalty_session_closed' using errcode='42501'; end if;
  if (p_data ? 'marketing') is not true or jsonb_typeof(p_data->'marketing') is distinct from 'boolean'
   or p_data-array['marketing'] <> '{}'::jsonb then
   raise exception 'loyalty_invalid' using errcode='22023'; end if;
  v_want:=(p_data->>'marketing')::boolean;
  perform 1 from pronto_private.loyalty_members
    where business_id=s.business_id and id=member for update;
  select * into v_consent from pronto_private.loyalty_consents
   where business_id=s.business_id and member_id=member and purpose='marketing'
   order by event_seq desc limit 1;
  if coalesce(v_consent.revoked_at is null and v_consent.id is not null,false)<>v_want then
   insert into pronto_private.loyalty_consents
     (business_id,member_id,purpose,notice_version,revoked_at)
   values(s.business_id,member,'marketing','pronto-rewards-2026-12',
     case when v_want then null else now() end);
  end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(s.business_id,null,'restaurant.loyalty_marketing_consent',
    jsonb_build_object('session_id',s.id,'enabled',v_want));
 end if;
 select (id is not null and revoked_at is null) into v_marketing
 from pronto_private.loyalty_consents
 where business_id=s.business_id and member_id=member and purpose='marketing'
 order by event_seq desc limit 1;
 perform pronto_private.loyalty_expire_member(s.business_id,member);
 select coalesce(sum(points_delta),0) into v_available
 from pronto_private.loyalty_ledger where business_id=s.business_id and member_id=member;
 select coalesce(sum(points_cost),0) into v_reserved
 from pronto_private.loyalty_redemptions
 where business_id=s.business_id and member_id=member
  and status='reserved' and expires_at>now();
 select coalesce(jsonb_agg(jsonb_build_object(
  'kind',x.kind,'points',x.points_delta,'at',x.created_at) order by x.created_at desc,x.id desc),'[]'::jsonb)
 into v_history from (
  select l.id,l.kind,l.points_delta,l.created_at from pronto_private.loyalty_ledger l
  where l.business_id=s.business_id and l.member_id=member
  order by l.created_at desc,l.id desc limit 20
 ) x;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,
  'description',r.description,'points_cost',r.points_cost,'kind',r.kind)
  order by r.points_cost,r.id),'[]'::jsonb)
 into v_rewards from pronto_private.loyalty_rewards r
 where r.business_id=s.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=s.branch_id)
  and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now())
  and (not exists(select 1 from pronto_private.loyalty_campaigns c
        where c.business_id=s.business_id and c.reward_id=r.id)
   or exists(select 1 from pronto_private.loyalty_campaigns c
        where c.business_id=s.business_id and c.reward_id=r.id
         and pronto_private.loyalty_campaign_eligible(c.id,s.business_id,s.branch_id,member)));
 return jsonb_build_object('enabled',true,'verified',true,
  'points',greatest(v_available-v_reserved,0),'points_debt',greatest(-v_available,0),
  'reserved',v_reserved,'marketing_consent',coalesce(v_marketing,false),
  'history',v_history,'rewards',v_rewards,'generated_at',now());
end $function$;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_guest_birthday(p_slug uuid, p_secret text, p_action text DEFAULT 'snapshot'::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare session_row pronto_private.restaurant_guest_sessions%rowtype;
 member uuid; want boolean; last_event pronto_private.loyalty_consents%rowtype;
begin
 perform pronto_private.restaurant_guest_require_post();
 if coalesce(p_action,'') not in ('snapshot','consent')
  or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>512
  or coalesce(p_secret,'') !~ '^[a-f0-9]{64}$' then
  raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
 -- Acquire session lock before the snapshot (which may lock the points member).
 if p_action='consent' then
  perform pronto_private.restaurant_order_session(p_slug,p_secret,true);
 end if;
 -- Reuse exactly the existing client authentication, including Premium status.
 if (public.pronto_restaurant_guest_loyalty(p_slug,p_secret,'snapshot','{}'::jsonb)->>'verified')::boolean
    is distinct from true then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 select * into session_row from pronto_private.restaurant_guest_sessions s
 where s.qr_slug=p_slug and s.token_hash=extensions.digest(p_secret,'sha256')
  and s.status='authorized' and s.credential_rotated and s.expires_at>now();
 if not found then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 select member_id into member from pronto_private.loyalty_verified_sessions
 where session_id=session_row.id and business_id=session_row.business_id;
 if member is null then raise exception 'loyalty_birthday_denied' using errcode='42501'; end if;
 if p_action='consent' then
  if jsonb_typeof(p_data->'enabled') is distinct from 'boolean'
   or p_data-array['enabled','month','day']<>'{}'::jsonb then
   raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
  want:=(p_data->>'enabled')::boolean;
  if not want and (p_data ? 'month' or p_data ? 'day') then
   raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
  if want and (coalesce(p_data->>'month','') !~ '^[0-9]{1,2}$'
    or coalesce(p_data->>'day','') !~ '^[0-9]{1,2}$'
    or (p_data->>'month')::int not between 1 and 12
    or (p_data->>'day')::int not between 1 and 31
    or (make_date(2000,(p_data->>'month')::int,1)
      +((p_data->>'day')::int-1)*interval '1 day')
         >=make_date(2000,(p_data->>'month')::int,1)+interval '1 month')
  then raise exception 'loyalty_birthday_invalid' using errcode='22023'; end if;
  perform 1 from pronto_private.loyalty_members
  where business_id=session_row.business_id and id=member for update;
  update pronto_private.loyalty_members set
   birthday_month=case when want then (p_data->>'month')::int else null end,
   birthday_day=case when want then (p_data->>'day')::int else null end
  where business_id=session_row.business_id and id=member;
  insert into pronto_private.loyalty_consents
   (business_id,member_id,purpose,notice_version,revoked_at)
  values(session_row.business_id,member,'birthday','pronto-rewards-2026-12',
   case when want then null else now() end);
 end if;
 select * into last_event from pronto_private.loyalty_consents
  where business_id=session_row.business_id and member_id=member
   and purpose='birthday' order by event_seq desc limit 1;
 return jsonb_build_object('enabled',coalesce(last_event.id is not null
  and last_event.revoked_at is null,false));
end $function$;

revoke execute on function public.pronto_restaurant_guest(uuid,text,text,text,text),
 public.pronto_restaurant_guest_identify(uuid,text,text,text,text,boolean),
 public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb),
 public.pronto_restaurant_guest_birthday(uuid,text,text,jsonb) from public;
grant execute on function public.pronto_restaurant_guest(uuid,text,text,text,text),
 public.pronto_restaurant_guest_identify(uuid,text,text,text,text,boolean),
 public.pronto_restaurant_guest_loyalty(uuid,text,text,jsonb),
 public.pronto_restaurant_guest_birthday(uuid,text,text,jsonb) to anon,authenticated;
