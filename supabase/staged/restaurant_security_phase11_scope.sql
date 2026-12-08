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
