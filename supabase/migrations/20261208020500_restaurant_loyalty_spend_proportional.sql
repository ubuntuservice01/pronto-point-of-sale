-- Fase 10.2: additive proportional spending points. Existing visits stay immutable.
-- For 'spend', points=points per full min_spend_cents and visits_required=1.
-- E.g. 250.00 MT / 100.00 MT * 1 = 2 (integer rounding down).
-- Historic visit/frequency rules and ledger entries are unchanged.
alter table pronto_private.loyalty_rule_versions
 drop constraint loyalty_rule_versions_kind_check,
 drop constraint loyalty_rule_visits;
alter table pronto_private.loyalty_rule_versions
 add constraint loyalty_rule_versions_kind_check check(kind in ('visit','frequency','spend')),
 add constraint loyalty_rule_visits check(
  (kind in ('visit','spend') and visits_required=1)
  or (kind='frequency' and visits_required>=2)
 );
-- Refund safety: proportional points are fully revoked on the first refund.
-- This conservative policy avoids leaving over-issued points and uses the
-- existing one-reversal-per-grant immutable ledger; partial recalculation is
-- deliberately out of scope until an incremental compensation ledger exists.
create or replace function pronto_private.loyalty_after_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare member uuid; unique_members integer; rule_row pronto_private.loyalty_rule_versions%rowtype;
 visit_id uuid; grant_points integer; window_start timestamptz; qualifying uuid[]; last_completion timestamptz;
begin
 if new.state<>'paid' or old.state='paid' or new.sale_id is null
  or new.table_id is null then return new; end if;
 if pronto_private.restaurant_premium_state(new.business_id,new.branch_id)<>'active' then return new; end if;
 if not exists(select 1 from pronto_private.loyalty_programs p where p.business_id=new.business_id and p.enabled) then return new; end if;
 select count(distinct v.member_id),min(v.member_id::text)::uuid into unique_members,member
 from pronto_private.loyalty_verified_sessions v
 join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
 where s.business_id=new.business_id and s.branch_id=new.branch_id and s.tab_id=new.id
  and v.business_id=new.business_id and v.verified_at<=new.closed_at;
 if unique_members<>1 then return new; end if;
 -- Serialise all grants and reversals for this member.
 perform 1 from pronto_private.loyalty_members m where m.business_id=new.business_id and m.id=member for update;
 insert into pronto_private.loyalty_visits(business_id,branch_id,member_id,tab_id,sale_id,paid_at,eligible_cents)
 select new.business_id,new.branch_id,member,new.id,s.id,new.closed_at,greatest(0,s.total_cents)
 from public.pronto_sales s where s.id=new.sale_id and s.business_id=new.business_id
  and s.branch_id=new.branch_id and s.status='completed'
 on conflict(tab_id) do nothing returning id into visit_id;
 if visit_id is null then return new; end if;
 -- The highest-priority active version is applied; further campaigns are exclusive by default.
 select r.* into rule_row from pronto_private.loyalty_rule_versions r
 where r.business_id=new.business_id and r.enabled
  and (r.branch_id is null or r.branch_id=new.branch_id)
  and r.starts_at<=new.closed_at and (r.ends_at is null or r.ends_at>new.closed_at)
  and r.min_spend_cents<= (select eligible_cents from pronto_private.loyalty_visits where id=visit_id)
  and not exists (select 1 from pronto_private.loyalty_rule_versions newer
   where newer.business_id=r.business_id and newer.rule_key=r.rule_key and newer.version>r.version)
 order by r.priority desc,r.created_at,r.id limit 1;
 if not found then return new; end if;
 select max(v.paid_at) into last_completion from pronto_private.loyalty_ledger l
 join pronto_private.loyalty_visits v on v.id=l.completed_visit_id
 where l.business_id=new.business_id and l.member_id=member and l.kind='grant'
  and l.rule_version_id=rule_row.id;
 window_start:=greatest(coalesce(last_completion,'-infinity'::timestamptz),
  new.closed_at-make_interval(days=>rule_row.window_days));
 select array_agg(id order by paid_at,id) into qualifying from (
  select v.id,v.paid_at from pronto_private.loyalty_visits v
  where v.business_id=new.business_id and v.member_id=member and v.branch_id=new.branch_id
   and (v.paid_at>window_start or v.id=visit_id) and v.paid_at<=new.closed_at
   and v.eligible_cents>=rule_row.min_spend_cents
   and (rule_row.kind<>'visit' or v.id=visit_id)
  order by v.paid_at desc,v.id desc limit rule_row.visits_required
 ) v;
 if coalesce(cardinality(qualifying),0)<rule_row.visits_required then return new; end if;
 -- A cycle must begin within its campaign window, not merely have enough rows.
 if (select max(v.paid_at)-min(v.paid_at) from pronto_private.loyalty_visits v
     where v.id=any(qualifying))>make_interval(days=>rule_row.window_days) then return new; end if;
 -- For spend rules, `points` means points PER full `min_spend_cents`.
 -- Use integer minor currency units; fractional spending never earns a point.
 -- Bound the award to the original 100,000 point rule maximum.
 grant_points:=case when rule_row.kind='spend' then
   least(100000::numeric,
     floor((select eligible_cents::numeric from pronto_private.loyalty_visits
            where id=visit_id)/rule_row.min_spend_cents::numeric)
       * rule_row.points::numeric)::integer
 else rule_row.points end;
 if grant_points<1 then return new; end if;
 insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,source_visits)
 values(new.business_id,member,'grant',grant_points,rule_row.id,visit_id,qualifying)
 on conflict(business_id,member_id,kind,rule_version_id,completed_visit_id) do nothing;
 return new;
exception when others then
 -- Fidelity benefits must not cause a successfully authorised sale to fail.
 -- Roll back the failed benefit's subtransaction and flag manual reconciliation.
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_grant_pending_review',
    jsonb_build_object('branch_id',new.branch_id,'tab_id',new.id,'error_code',sqlstate));
 exception when others then null;
 end;
 return new;
end $$;

create or replace function pronto_private.loyalty_after_refund() returns trigger
language plpgsql security definer set search_path='' as $$
declare v pronto_private.loyalty_visits%rowtype; credit pronto_private.loyalty_ledger%rowtype;
begin
 select * into v from pronto_private.loyalty_visits
 where business_id=new.business_id and sale_id=new.sale_id;
 if not found then return new; end if;
 perform 1 from pronto_private.loyalty_members where business_id=v.business_id and id=v.member_id for update;
 select * into v from pronto_private.loyalty_visits where id=v.id for update;
 update pronto_private.loyalty_visits set eligible_cents=greatest(0,
  (select s.total_cents-coalesce(sum(h.amount_cents),0)
   from public.pronto_sales s left join public.pronto_return_headers h
    on h.sale_id=s.id and h.business_id=s.business_id
   where s.id=v.sale_id group by s.id,s.total_cents))
 where id=v.id returning * into v;
 for credit in
  select l.* from pronto_private.loyalty_ledger l
  join pronto_private.loyalty_rule_versions r on r.id=l.rule_version_id
  where l.business_id=v.business_id and l.member_id=v.member_id and l.kind='grant'
   and v.id=any(l.source_visits) and (v.eligible_cents<r.min_spend_cents or r.kind='spend')
   and not exists(select 1 from pronto_private.loyalty_ledger x where x.reverses_id=l.id)
 loop
  insert into pronto_private.loyalty_ledger(business_id,member_id,kind,points_delta,rule_version_id,completed_visit_id,reverses_id,source_visits)
   values(credit.business_id,credit.member_id,'refund_reversal',-credit.points_delta,
    credit.rule_version_id,credit.completed_visit_id,credit.id,credit.source_visits)
   on conflict do nothing;
 end loop;
 return new;
exception when others then
 -- An optional loyalty journal must never block a legitimate refund.
 begin
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(new.business_id,null,'restaurant.loyalty_refund_pending_review',
    jsonb_build_object('return_id',new.id,'sale_id',new.sale_id,'error_code',sqlstate));
 exception when others then null;
 end;
 return new;
end $$;

create or replace function public.pronto_restaurant_loyalty(p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); role_name text; member uuid; sess pronto_private.restaurant_guest_sessions%rowtype;
 profile pronto_private.restaurant_guest_profiles%rowtype; program pronto_private.loyalty_programs%rowtype;
 existing_rule uuid; next_version integer; new_rule pronto_private.loyalty_rule_versions%rowtype;
 previous_rule pronto_private.loyalty_rule_versions%rowtype; expected_version integer;
begin
 perform pronto_private.restaurant_guest_require_post();
 role_name:=pronto_private.restaurant_role(p_business,p_branch);
 if coalesce(role_name,'') not in ('owner','manager','cashier') or
  (select business_type from public.pronto_businesses where id=p_business)<>'restaurant'
  then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096
  or p_action not in ('snapshot','configure','rule','verify','pause','reward_create','reward_toggle') then
  raise exception 'loyalty_invalid' using errcode='22023'; end if;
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
   'total_members',(select count(*) from pronto_private.loyalty_members where business_id=p_business),
   'total_visits',(select count(*) from pronto_private.loyalty_visits where business_id=p_business and branch_id=p_branch),
   'points_issued',coalesce((select sum(points_delta) from pronto_private.loyalty_ledger where business_id=p_business),0),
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
  select * into sess from pronto_private.restaurant_guest_sessions
    where id=(p_data->>'session_id')::uuid and business_id=p_business and branch_id=p_branch
     and status='authorized' and credential_rotated and expires_at>now() for update;
  if not found or not exists(select 1 from pronto_private.restaurant_tabs t
    where t.id=sess.tab_id and t.state='open') then
   raise exception 'loyalty_session_invalid' using errcode='42501'; end if;
  select * into profile from pronto_private.restaurant_guest_profiles where session_id=sess.id;
  if not found or profile.phone !~ '^\+[1-9][0-9]{7,14}$' then
   raise exception 'loyalty_identity_required' using errcode='22023'; end if;
  insert into pronto_private.loyalty_members(business_id,phone_normalized,display_name,verified_at,verified_by)
   values(p_business,profile.phone,profile.name,now(),actor)
   on conflict(business_id,phone_normalized) do update set verified_at=excluded.verified_at,verified_by=excluded.verified_by
   returning id into member;
  if exists(select 1 from pronto_private.loyalty_verified_sessions v
    join pronto_private.restaurant_guest_sessions s on s.id=v.session_id
    where s.tab_id=sess.tab_id and s.business_id=p_business and v.member_id<>member) then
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
  if jsonb_typeof(p_data->'enabled')<>'boolean' then raise exception 'loyalty_invalid' using errcode='22023'; end if;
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
  if (p_data->>'kind') not in ('visit','frequency','spend')
   or (p_data->>'points')::integer not between 1 and 100000
   or (p_data->>'min_spend_cents')::bigint<1
   or (p_data->>'visits_required')::integer not between 1 and 100
   or (p_data->>'window_days')::integer not between 1 and 365 then
   raise exception 'loyalty_invalid_rule' using errcode='22023'; end if;
  existing_rule:=coalesce((p_data->>'rule_key')::uuid,gen_random_uuid());
  perform pg_advisory_xact_lock(hashtextextended(p_business::text||existing_rule::text,0));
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
