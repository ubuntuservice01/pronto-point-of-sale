-- Phase 10.4.1-2 candidate: author financial rewards only as disabled drafts.
-- No checkout, VAT, fiscal documents, stock or point settlement is changed.
alter table pronto_private.loyalty_rewards
 add column min_spend_cents bigint not null default 0 check (min_spend_cents between 0 and 100000000);
alter table pronto_private.loyalty_rewards
 add constraint loyalty_financial_draft_only check (kind='benefit' or not enabled),
 add constraint loyalty_financial_draft_shape check (
 kind='benefit' or (
 branch_id is not null and ends_at is not null and
 ((kind='fixed_discount' and discount_cents is not null and discount_cents between 1 and 100000000 and discount_bps is null and product_id is null)
 or (kind='percent_discount' and discount_bps is not null and discount_bps between 1 and 10000 and discount_cents is null and product_id is null)
 or (kind='free_product' and product_id is not null and discount_cents is null and discount_bps is null))));
-- Fiscal offer review only: append-only proposals, never approval, issuance or stock reservation.
create table pronto_private.loyalty_offer_fiscal_reviews (
 reward_id uuid not null references pronto_private.loyalty_rewards(id) on delete restrict,
 version integer not null check(version>0),
 business_id uuid not null references public.pronto_businesses(id),
 branch_id uuid not null,
 product_id uuid not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 proposal jsonb not null check(jsonb_typeof(proposal)='object'),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 primary key(reward_id,version),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 foreign key(business_id,product_id) references public.pronto_products(business_id,id)
);
alter table pronto_private.loyalty_offer_fiscal_reviews enable row level security;
revoke all on pronto_private.loyalty_offer_fiscal_reviews from public,anon,authenticated;
create trigger loyalty_offer_review_immutable before update or delete on pronto_private.loyalty_offer_fiscal_reviews
 for each row execute function pronto_private.loyalty_immutable();
create trigger loyalty_offer_review_no_truncate before truncate on pronto_private.loyalty_offer_fiscal_reviews
 for each statement execute function pronto_private.loyalty_immutable();

create function pronto_private.loyalty_offer_fiscal_review(p_business uuid,p_branch uuid,p_data jsonb)
returns jsonb language plpgsql set search_path to '' as $offer$
declare actor uuid:=auth.uid(); r pronto_private.loyalty_rewards%rowtype;
 p public.pronto_products%rowtype; b public.pronto_batches%rowtype; version_now integer;
 tax_mode text; input_vat text; basis bigint; rate integer; proposed_vat bigint;
 tax_reference text; accounting_note text; snapshot_data jsonb; proposal_data jsonb;
begin
 if actor is null or coalesce(pronto_private.restaurant_role(p_business,p_branch),'')<>'owner'
  or pronto_private.restaurant_premium_state(p_business,p_branch) is distinct from 'active'
  or not exists(select 1 from public.pronto_businesses where id=p_business and business_type='restaurant')
 then raise exception 'loyalty_offer_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096
  or p_data-array['reward_id','expected_version','tax_mode','input_vat','tax_reference','accounting_note','basis_cents','rate_bps']<>'{}'::jsonb
  or coalesce(p_data->>'reward_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  or coalesce(p_data->>'expected_version','') !~ '^(0|[1-9][0-9]{0,8})$'
  or jsonb_typeof(p_data->'tax_reference') is distinct from 'string'
  or jsonb_typeof(p_data->'accounting_note') is distinct from 'string'
  or length(btrim(p_data->>'tax_reference')) not between 10 and 500
  or length(btrim(p_data->>'accounting_note')) not between 10 and 500
  or coalesce(p_data->>'tax_mode','') not in ('commercial_discount','gratuitous_taxable','gratuitous_other')
  or coalesce(p_data->>'input_vat','') not in ('deducted','not_deducted','partial','unknown')
 then raise exception 'loyalty_offer_review_invalid' using errcode='22023'; end if;
 tax_mode:=p_data->>'tax_mode';input_vat:=p_data->>'input_vat';
 tax_reference:=btrim(p_data->>'tax_reference');accounting_note:=btrim(p_data->>'accounting_note');
 if tax_mode='gratuitous_taxable' then
  if input_vat='unknown' or coalesce(p_data->>'basis_cents','') !~ '^[1-9][0-9]{0,11}$'
   or coalesce(p_data->>'rate_bps','') !~ '^[1-9][0-9]{0,3}$' then
   raise exception 'loyalty_offer_review_tax_invalid' using errcode='22023'; end if;
  basis:=(p_data->>'basis_cents')::bigint;rate:=(p_data->>'rate_bps')::integer;
  if rate>3000 then raise exception 'loyalty_offer_review_tax_invalid' using errcode='22023'; end if;
  proposed_vat:=round(basis::numeric*rate/10000)::bigint;
 elsif p_data ? 'basis_cents' or p_data ? 'rate_bps' then
  -- Never infer exemption or zero VAT from a non-taxable proposal.
  raise exception 'loyalty_offer_review_tax_invalid' using errcode='22023';
 end if;
 select * into r from pronto_private.loyalty_rewards where id=(p_data->>'reward_id')::uuid
  and business_id=p_business and branch_id=p_branch and kind='free_product' and not enabled for update;
 if not found then raise exception 'loyalty_offer_not_found' using errcode='42501'; end if;
 select coalesce(max(version),0) into version_now from pronto_private.loyalty_offer_fiscal_reviews
  where reward_id=r.id and business_id=p_business and branch_id=p_branch;
 if version_now<>(p_data->>'expected_version')::integer then
  raise exception 'loyalty_offer_review_changed' using errcode='40001'; end if;
 select * into p from public.pronto_products where id=r.product_id and business_id=p_business
  and branch_id=p_branch and active for share;
 -- First supported preview is one indivisible unit. Other units require an explicit model.
 if not found or p.unit<>'un' or p.allow_fractional or p.stock<1 or p.price_cents<=0 then
  raise exception 'loyalty_offer_product_unavailable' using errcode='22023'; end if;
 select * into b from public.pronto_batches where business_id=p_business and product_id=p.id
  and qty>0 and (expires_on is null or expires_on>(now() at time zone 'Africa/Maputo')::date)
  order by expires_on asc nulls last,received_at,id limit 1 for share;
 if not found or b.qty<1 or b.unit_cost_cents is null or b.unit_cost_cents<=0
  or nullif(btrim(b.lot_number),'') is null then
  raise exception 'loyalty_offer_cost_or_lot_missing' using errcode='22023'; end if;
 snapshot_data:=jsonb_build_object('product_id',p.id,'product_name',p.name,'product_revision',p.revision,
  'quantity',1,'unit',p.unit,'catalogue_price_cents',p.price_cents,'observed_stock',p.stock,
  'batch_id',b.id,'lot_number',b.lot_number,'expires_on',b.expires_on,'unit_cost_cents',b.unit_cost_cents,
  'catalogue_fiscal_treatment',p.fiscal_treatment,'catalogue_fiscal_rate_bps',p.fiscal_rate_bps,
  'points_cost',r.points_cost,'observed_at',now());
 proposal_data:=jsonb_build_object('tax_mode',tax_mode,'input_vat',input_vat,'tax_reference',tax_reference,
  'accounting_note',accounting_note,'basis_cents',basis,'rate_bps',rate,'proposed_vat_cents',proposed_vat,
  'status','pending_fiscal_review','stock_reserved',false,'approved',false);
 insert into pronto_private.loyalty_offer_fiscal_reviews(reward_id,version,business_id,branch_id,product_id,snapshot,proposal,created_by)
 values(r.id,version_now+1,p_business,p_branch,p.id,snapshot_data,proposal_data,actor);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_offer_fiscal_review',
 jsonb_build_object('reward_id',r.id,'branch_id',p_branch,'version',version_now+1,'product_id',p.id,
 'status','pending_fiscal_review'));
 return jsonb_build_object('ok',true,'rule_key',r.id,'version',version_now+1);
end $offer$;
revoke all on function pronto_private.loyalty_offer_fiscal_review(uuid,uuid,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pronto_restaurant_loyalty(p_business uuid, p_branch uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  or p_action not in ('snapshot','configure','rule','verify','pause','reward_create','reward_toggle','reward_financial_create','offer_fiscal_review') then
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
     'starts_at',r.starts_at,'ends_at',r.ends_at,
     'discount_cents',r.discount_cents,'discount_bps',r.discount_bps,'product_id',r.product_id,
     'min_spend_cents',r.min_spend_cents,
     'offer_review',case when role_name in ('owner','manager') and r.kind='free_product' then
      (select jsonb_build_object('version',o.version,'created_at',o.created_at,'snapshot',o.snapshot,'proposal',o.proposal)
       from pronto_private.loyalty_offer_fiscal_reviews o where o.reward_id=r.id and o.business_id=p_business
        and o.branch_id=p_branch order by o.version desc limit 1) else null end)
     order by r.name,r.id)
     from pronto_private.loyalty_rewards r
     where r.business_id=p_business and r.branch_id=p_branch),'[]'::jsonb),
   'financial_products',case when role_name in ('owner','manager') then coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'name',q.name) order by q.name,q.id) from
    (select p.id,p.name from public.pronto_products p where p.business_id=p_business and p.branch_id=p_branch and p.active order by p.name,p.id limit 500) q),'[]'::jsonb) else '[]'::jsonb end,
   'financial_drafts_supported',true,'offer_review_supported',true);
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
 if p_action='offer_fiscal_review' then
  return pronto_private.loyalty_offer_fiscal_review(p_business,p_branch,p_data);
 end if;
 if p_action='configure' then
  if jsonb_typeof(p_data->'enabled')<>'boolean' then raise exception 'loyalty_invalid' using errcode='22023'; end if;
  insert into pronto_private.loyalty_programs(business_id,enabled,updated_by)
   values(p_business,(p_data->>'enabled')::boolean,actor)
  on conflict(business_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 elsif p_action='reward_financial_create' then
  if pronto_private.restaurant_premium_state(p_business,p_branch) is distinct from 'active'
   or actor is null then raise exception 'loyalty_access_denied' using errcode='42501'; end if;
  if jsonb_typeof(p_data->'name') is distinct from 'string'
   or length(btrim(p_data->>'name')) not between 3 and 120
   or length(coalesce(p_data->>'description',''))>1000
   or coalesce(p_data->>'kind','') not in ('fixed_discount','percent_discount','free_product')
   or coalesce(p_data->>'points_cost','') !~ '^[1-9][0-9]{0,5}$|^1000000$'
   or coalesce(p_data->>'min_spend_cents','') !~ '^(0|[1-9][0-9]{0,7}|100000000)$'
   or coalesce(p_data->>'valid_days','') !~ '^[1-9][0-9]{0,2}$'
   or p_data-array['name','description','kind','points_cost','min_spend_cents','valid_days','discount_cents','discount_bps','product_id']<>'{}'::jsonb then
    raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  if (p_data->>'valid_days')::integer not between 1 and 365 then raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  if p_data->>'kind'='fixed_discount' then
   if coalesce(p_data->>'discount_cents','') !~ '^[1-9][0-9]{0,7}$|^100000000$'
    or p_data ? 'discount_bps' or p_data ? 'product_id' then raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  elsif p_data->>'kind'='percent_discount' then
   if coalesce(p_data->>'discount_bps','') !~ '^[1-9][0-9]{0,3}$|^10000$'
    or p_data ? 'discount_cents' or p_data ? 'product_id' then raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
  else
   if coalesce(p_data->>'product_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or p_data ? 'discount_cents' or p_data ? 'discount_bps' then raise exception 'loyalty_invalid_reward' using errcode='22023'; end if;
   if not exists(select 1 from public.pronto_products p where p.id=(p_data->>'product_id')::uuid
     and p.business_id=p_business and p.branch_id=p_branch and p.active) then
    raise exception 'loyalty_product_unavailable' using errcode='42501'; end if;
  end if;
  insert into pronto_private.loyalty_rewards
   (business_id,branch_id,name,description,kind,points_cost,min_spend_cents,
    discount_cents,discount_bps,product_id,enabled,starts_at,ends_at)
  values(p_business,p_branch,btrim(p_data->>'name'),coalesce(p_data->>'description',''),
   p_data->>'kind',(p_data->>'points_cost')::integer,(p_data->>'min_spend_cents')::bigint,
   (p_data->>'discount_cents')::bigint,(p_data->>'discount_bps')::integer,(p_data->>'product_id')::uuid,
   false,now(),now()+make_interval(days=>(p_data->>'valid_days')::integer))
  returning id into existing_rule;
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
end $function$;
revoke execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.pronto_restaurant_loyalty(uuid,uuid,text,jsonb) to authenticated;
