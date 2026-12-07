-- Phase 07. Deterministic forecasts over the existing preparation queue.
-- Configurations and the cache are private; neither creates production tasks.
create table pronto_private.restaurant_eta_sectors (
 business_id uuid not null, branch_id uuid not null,
 sector text not null check(sector in ('kitchen','bar')),
 revision integer not null default 1 check(revision>0),
 capacity integer not null check(capacity between 0 and 32),
 enabled boolean not null,
 open_days integer[] not null,
 opens_at time not null, closes_at time not null,
 batch_units numeric(12,3) not null check(batch_units between 0.001 and 1000),
 extra_batch_percent integer not null check(extra_batch_percent between 0 and 300),
 history_min_samples integer not null check(history_min_samples between 3 and 100),
 history_days integer not null check(history_days between 1 and 90),
 min_minutes integer not null check(min_minutes between 1 and 360),
 max_minutes integer not null check(max_minutes between min_minutes and 720),
 fallback_minutes integer not null check(fallback_minutes between min_minutes and max_minutes),
 overdue_minutes integer not null check(overdue_minutes between 1 and 60),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 primary key(business_id,branch_id,sector),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id),
 check(cardinality(open_days) between 1 and 7 and open_days <@ array[0,1,2,3,4,5,6])
);
create index restaurant_eta_sectors_actor on pronto_private.restaurant_eta_sectors(updated_by);
create table pronto_private.restaurant_eta_state (
 business_id uuid not null, branch_id uuid not null,
 revision bigint not null default 1 check(revision>0),
 fingerprint jsonb not null,
 updated_at timestamptz not null default now(),
 primary key(business_id,branch_id),
 foreign key(business_id,branch_id) references public.pronto_branches(business_id,id)
);
alter table pronto_private.restaurant_eta_sectors enable row level security;
alter table pronto_private.restaurant_eta_state enable row level security;
revoke all on pronto_private.restaurant_eta_sectors,pronto_private.restaurant_eta_state from public,anon,authenticated;

alter table pronto_private.restaurant_tab_items
 add column eta_duration_seconds integer check(eta_duration_seconds between 1 and 604800),
 add column eta_batch_factor numeric(16,6) check(eta_batch_factor between 1 and 3000000001),
 add column eta_source text check(eta_source in ('base','history','fallback')),
 add column eta_samples integer check(eta_samples>=0),
 add column eta_duration_limited boolean not null default false,
 add column eta_priority integer not null default 0 check(eta_priority between -10 and 10),
 add column eta_priority_revision integer not null default 1 check(eta_priority_revision>0),
 add column eta_initial_ready_at timestamptz,
 add column eta_initial_lower_minutes integer,
 add column eta_initial_upper_minutes integer,
 add column eta_initial_reason text,
 add column eta_captured_at timestamptz;
create index restaurant_eta_history on pronto_private.restaurant_tab_items(product_id,kitchen_ready_at desc)
 where kitchen_status='ready' and eta_batch_factor is not null;

create function pronto_private.restaurant_eta_config(p_business uuid,p_branch uuid,p_sector text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce((select jsonb_build_object('sector',sector,'revision',revision,'configured',true,
  'capacity',capacity,'enabled',enabled,'open_days',open_days,
  'opens_at',to_char(opens_at,'HH24:MI'),'closes_at',to_char(closes_at,'HH24:MI'),
  'batch_units',batch_units,'extra_batch_percent',extra_batch_percent,
  'history_min_samples',history_min_samples,'history_days',history_days,
  'min_minutes',min_minutes,'max_minutes',max_minutes,'fallback_minutes',fallback_minutes,'overdue_minutes',overdue_minutes)
  from pronto_private.restaurant_eta_sectors where business_id=p_business and branch_id=p_branch and sector=p_sector),
 jsonb_build_object('sector',p_sector,'revision',0,'configured',false,'capacity',0,'enabled',true,
  'open_days',jsonb_build_array(0,1,2,3,4,5,6),'opens_at','00:00','closes_at','00:00',
  'batch_units',1,'extra_batch_percent',100,'history_min_samples',10,'history_days',30,
  'min_minutes',1,'max_minutes',360,'fallback_minutes',15,'overdue_minutes',5))
$$;

-- Closed sectors return no promise, including a task which would finish outside
-- today's working window. Overnight windows are attributed to their start day.
create function pronto_private.restaurant_eta_window(p_config jsonb,p_now timestamptz)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'Africa/Maputo';
 start_time time:=(p_config->>'opens_at')::time; end_time time:=(p_config->>'closes_at')::time;
 day_no integer; work_date date:=local_now::date; closes timestamptz; reason text; next_day integer;
begin
 if not (p_config->>'configured')::boolean then reason:='unconfigured';
 elsif not (p_config->>'enabled')::boolean then reason:='disabled';
 elsif (p_config->>'capacity')::integer=0 then reason:='zero_capacity';
 else
  if start_time>end_time and local_now::time<end_time then work_date:=work_date-1; end if;
  day_no:=extract(dow from work_date)::integer;
  if not (p_config->'open_days' @> to_jsonb(array[day_no])) then reason:='closed';
  elsif start_time<end_time and (local_now::time<start_time or local_now::time>=end_time) then reason:='closed';
  elsif start_time>end_time and local_now::time>=end_time and local_now::time<start_time then reason:='closed';
  end if;
  if start_time<>end_time then
   closes:=(work_date+case when start_time>end_time then 1 else 0 end+end_time) at time zone 'Africa/Maputo';
  else
   for next_day in 1..7 loop
    if not (p_config->'open_days' @> to_jsonb(array[((day_no+next_day)%7)])) then
     closes:=(work_date+next_day)::timestamp at time zone 'Africa/Maputo';exit;
    end if;
   end loop;
  end if;
 end if;
 return jsonb_build_object('available',reason is null,'reason',reason,'closes_at',closes);
end $$;

create function pronto_private.restaurant_eta_duration(p_business uuid,p_branch uuid,p_product uuid,p_sector text,
 p_quantity numeric,p_base_minutes numeric,p_now timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare cfg jsonb:=pronto_private.restaurant_eta_config(p_business,p_branch,p_sector);
 sample_count integer; historical numeric; base numeric; duration numeric; factor numeric; source text;
begin
 factor:=1+greatest(0,ceil(p_quantity/(cfg->>'batch_units')::numeric)-1)*(cfg->>'extra_batch_percent')::numeric/100;
 base:=coalesce(p_base_minutes,(cfg->>'fallback_minutes')::numeric);
 source:=case when p_base_minutes is null then 'fallback' else 'base' end;
 -- Each real duration is normalized by its recorded batch factor. Changing
 -- settings therefore cannot reinterpret a previous multi-quantity sample.
 select count(*)::integer,percentile_cont(0.5) within group(order by seconds/eta_batch_factor)
 into sample_count,historical from (
  select i.eta_batch_factor,extract(epoch from (i.kitchen_ready_at-i.kitchen_started_at)) as seconds
  from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
  where t.business_id=p_business and t.branch_id=p_branch and i.product_id=p_product
   and coalesce(i.service_sector,'kitchen')=p_sector and i.kitchen_status='ready'
   and i.counter_status is distinct from 'cancelled' and i.eta_batch_factor is not null
   and i.kitchen_started_at is not null and i.kitchen_ready_at>i.kitchen_started_at
   and i.kitchen_ready_at<=p_now and i.kitchen_ready_at>=p_now-make_interval(days=>(cfg->>'history_days')::integer)
   and extract(epoch from(i.kitchen_ready_at-i.kitchen_started_at))/i.eta_batch_factor
    between (cfg->>'min_minutes')::integer*60 and (cfg->>'max_minutes')::integer*60
  order by i.kitchen_ready_at desc,i.id limit 1000
 ) valid;
 if sample_count>=(cfg->>'history_min_samples')::integer then base:=historical/60;source:='history'; end if;
 base:=greatest((cfg->>'min_minutes')::numeric,least((cfg->>'max_minutes')::numeric,base));
 duration:=least(604800,ceil(base*60*factor));
 return jsonb_build_object('seconds',duration,'limited',ceil(base*60*factor)>604800,'batch_factor',factor,'source',source,'sample_count',sample_count,
  'base_minutes',p_base_minutes,'estimated_minutes',base,'duration_minutes',ceil(duration/60));
end $$;

-- Pure scheduler: the caller supplies all real active work, then any simulation
-- lines. Preparing tasks keep their occupied slots and never become ready here.
-- Overdue preparation still occupies a slot for the configured rolling buffer.
create function pronto_private.restaurant_eta_schedule(p_config jsonb,p_tasks jsonb,p_now timestamptz)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare capacity integer:=(p_config->>'capacity')::integer; slots timestamptz[];
 win jsonb:=pronto_private.restaurant_eta_window(p_config,p_now); task jsonb; result jsonb:='[]';
 chosen integer; remaining numeric; target timestamptz; delay numeric; margin numeric; reason text;
 duration numeric; k integer; occupied integer:=0;
begin
 if capacity>0 then slots:=array_fill(p_now,array[capacity]); end if;
 if jsonb_array_length(p_tasks)>1000 or exists(select 1 from jsonb_array_elements(p_tasks) x where x->>'limited'='true') then
  win:=win||jsonb_build_object('reason','queue_limit'); end if;
 for task in select value from jsonb_array_elements(p_tasks)
  order by case when value->>'status'='preparing' then 0 else 1 end,
   case when value->>'status'<>'preparing' then -(value->>'priority')::integer else 0 end,
   (value->>'confirmed_at')::timestamptz,coalesce((value->>'simulated')::boolean,false),value->>'id'
 loop
  reason:=win->>'reason';target:=null;duration:=(task->>'seconds')::numeric;
  if reason is null then
   chosen:=1;
   for k in 2..capacity loop if slots[k]<slots[chosen] then chosen:=k; end if; end loop;
   if task->>'status'='preparing' then
    remaining:=greatest(0,duration-greatest(0,extract(epoch from
     (p_now-coalesce((task->>'started_at')::timestamptz,p_now)))));
    if remaining<=0 then remaining:=(p_config->>'overdue_minutes')::numeric*60; end if;
    -- If capacity was reduced below the already running count, retain all work
    -- conservatively on those slots; no active task disappears from the model.
    target:=greatest(p_now,slots[chosen])+make_interval(secs=>remaining::double precision);
    occupied:=occupied+1;
   else
    target:=greatest(p_now,slots[chosen])+make_interval(secs=>duration::double precision);
   end if;
   slots[chosen]:=target;
   if win->>'closes_at' is not null and target>(win->>'closes_at')::timestamptz then reason:='closed';target:=null; end if;
  end if;
  delay:=greatest(0,extract(epoch from(target-p_now)));
  margin:=greatest(120,ceil(duration*0.2));
  result:=result||jsonb_build_array(task||jsonb_build_object('available',reason is null,'reason',reason,
   'lower_minutes',case when reason is null then ceil(greatest(0,delay-margin)/60)::integer end,
   'upper_minutes',case when reason is null then ceil((delay+margin)/60)::integer end,
   'ready_at',target,'updated_at',p_now,'source',case when reason is null then task->>'source' end));
 end loop;
 return result;
end $$;

create function pronto_private.restaurant_eta_tasks(p_business uuid,p_branch uuid,p_sector text,p_now timestamptz)
returns jsonb language sql volatile security invoker set search_path='' as $$
 with scoped as materialized (
  select i.* from pronto_private.restaurant_tab_items i join pronto_private.restaurant_tabs t on t.id=i.tab_id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='open'
   and coalesce(i.service_sector,'kitchen')=p_sector and i.kitchen_status in ('queued','preparing')
   and i.counter_status is distinct from 'cancelled'
  order by i.added_at,i.id limit 1001
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'item_id',i.id,'tab_id',i.tab_id,
  'order_id',i.guest_order_id,'line_index',i.guest_line_index,'product_id',i.product_id,'sector',coalesce(i.service_sector,'kitchen'),
  'status',i.kitchen_status,'confirmed_at',i.added_at,'started_at',i.kitchen_started_at,
  'priority',i.eta_priority,'priority_revision',i.eta_priority_revision,'simulated',false,
  'seconds',coalesce(i.eta_duration_seconds,(d.value->>'seconds')::integer),
  'source',coalesce(i.eta_source,d.value->>'source'),'sample_count',coalesce(i.eta_samples,(d.value->>'sample_count')::integer),
  'limited',case when i.eta_duration_seconds is null then (d.value->>'limited')::boolean else i.eta_duration_limited end,
  'duration_minutes',ceil(coalesce(i.eta_duration_seconds,(d.value->>'seconds')::integer)::numeric/60)) order by i.added_at,i.id),'[]'::jsonb)
 from scoped i join pronto_private.restaurant_tabs t on t.id=i.tab_id
 left join pronto_private.restaurant_guest_orders o on o.id=i.guest_order_id and i.eta_duration_seconds is null
 left join pronto_private.restaurant_menu_drafts m on m.business_id=t.business_id and m.branch_id=t.branch_id and i.eta_duration_seconds is null
 left join pronto_private.restaurant_menu_publications p on p.business_id=m.business_id and p.branch_id=m.branch_id and p.revision=m.published_revision
 left join lateral (select x.value from jsonb_array_elements(coalesce(p.content->'items','[]')) x where x.value->>'product_id'=i.product_id::text limit 1) pub on true
 left join lateral (select pronto_private.restaurant_eta_duration(p_business,p_branch,i.product_id,coalesce(i.service_sector,'kitchen'),
  i.quantity,coalesce((o.items->i.guest_line_index->>'minutes')::numeric,(pub.value->>'minutes')::numeric),p_now) value
  where i.eta_duration_seconds is null) d on true
 where t.business_id=p_business and t.branch_id=p_branch and t.state='open'
  and coalesce(i.service_sector,'kitchen')=p_sector and i.kitchen_status in ('queued','preparing')
  and i.counter_status is distinct from 'cancelled'
$$;

-- The cache stores only a material-change fingerprint (no names or contacts).
-- Countdown ticks do not emit events; status/capacity or >=1-minute target
-- changes do. Reads always rebuild from persisted work, so missed events heal.
-- Cache ownership is nonblocking because existing service audit triggers can
-- already hold an audit-chain lock. A contended refresh returns a fresh MVCC
-- forecast and leaves projection/event repair to the next poll; it never waits
-- for another ETA owner while holding item/session/audit locks.
create function pronto_private.restaurant_eta_refresh(p_business uuid,p_branch uuid,p_now timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare sector text; cfg jsonb; items jsonb:='[]'; sectors jsonb:='[]'; fp jsonb; old_fp jsonb;
 changed_at timestamptz; rev bigint; owns_cache boolean;
begin
 owns_cache:=pg_try_advisory_xact_lock(hashtextextended('restaurant-eta:'||p_branch::text,0));
 foreach sector in array array['kitchen','bar'] loop
  cfg:=pronto_private.restaurant_eta_config(p_business,p_branch,sector);
  sectors:=sectors||jsonb_build_array(cfg||(pronto_private.restaurant_eta_window(cfg,p_now)-'closes_at'));
  items:=items||pronto_private.restaurant_eta_schedule(cfg,pronto_private.restaurant_eta_tasks(p_business,p_branch,sector,p_now),p_now);
 end loop;
 select jsonb_build_object('sectors',sectors,'items',coalesce(jsonb_agg(jsonb_build_object(
  'id',x->>'id','reason',x->>'reason','ready_at',date_trunc('minute',(x->>'ready_at')::timestamptz),
  'priority',x->'priority','priority_revision',x->'priority_revision','source',x->>'source') order by x->>'id'),'[]'::jsonb))
 into fp from jsonb_array_elements(items) x;
 if owns_cache then
  -- A first cache insert checks the parent FK. Do not wait behind a branch
  -- maintenance transaction while holding a guest session or service audit.
  begin
   perform 1 from public.pronto_branches where business_id=p_business and id=p_branch for key share nowait;
  exception when lock_not_available then owns_cache:=false;
  end;
 end if;
 if owns_cache then
  insert into pronto_private.restaurant_eta_state(business_id,branch_id,fingerprint,updated_at)
  values(p_business,p_branch,fp,p_now) on conflict(business_id,branch_id) do nothing;
  select fingerprint,updated_at,revision into old_fp,changed_at,rev from pronto_private.restaurant_eta_state
   where business_id=p_business and branch_id=p_branch for update;
  if old_fp is distinct from fp then
   update pronto_private.restaurant_eta_state set fingerprint=fp,updated_at=p_now,revision=revision+1
    where business_id=p_business and branch_id=p_branch returning updated_at,revision into changed_at,rev;
   insert into public.pronto_audit_events(business_id,actor_id,event,payload)
    values(p_business,auth.uid(),'restaurant.eta_updated',jsonb_build_object('branch_id',p_branch,'revision',rev));
  end if;
 else
  select updated_at,revision into changed_at,rev from pronto_private.restaurant_eta_state
   where business_id=p_business and branch_id=p_branch;
 end if;
 return jsonb_build_object('version',1,'revision',coalesce(rev,0),'generated_at',p_now,'changed_at',changed_at,'sectors',sectors,
  'items',coalesce((select jsonb_agg(x||jsonb_build_object('updated_at',p_now)) from jsonb_array_elements(items) x),'[]'::jsonb));
end $$;

create function pronto_private.restaurant_eta_item_seed()
returns trigger language plpgsql security invoker set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; base numeric; duration jsonb;
begin
 if new.kitchen_status is null or (tg_op='UPDATE' and old.kitchen_status is not null and new.quantity=old.quantity) then return new; end if;
 select * into t from pronto_private.restaurant_tabs where id=new.tab_id;
 if not exists(select 1 from public.pronto_businesses where id=t.business_id and business_type='restaurant') then return new; end if;
 if new.guest_order_id is not null then
  select (items->new.guest_line_index->>'minutes')::numeric into base
   from pronto_private.restaurant_guest_orders where id=new.guest_order_id;
 else
  select (x->>'minutes')::numeric into base from pronto_private.restaurant_menu_drafts m
   join pronto_private.restaurant_menu_publications p on p.business_id=m.business_id and p.branch_id=m.branch_id and p.revision=m.published_revision
   cross join lateral jsonb_array_elements(p.content->'items') x
   where m.business_id=t.business_id and m.branch_id=t.branch_id and x->>'product_id'=new.product_id::text limit 1;
 end if;
 duration:=pronto_private.restaurant_eta_duration(t.business_id,t.branch_id,new.product_id,
  coalesce(new.service_sector,'kitchen'),new.quantity,base,now());
 new.eta_duration_seconds:=(duration->>'seconds')::integer;
 new.eta_batch_factor:=(duration->>'batch_factor')::numeric;
 new.eta_source:=duration->>'source';new.eta_samples:=(duration->>'sample_count')::integer;
 new.eta_duration_limited:=(duration->>'limited')::boolean;
 return new;
end $$;
create trigger restaurant_eta_item_seed before insert or update of kitchen_status,quantity on pronto_private.restaurant_tab_items
 for each row execute function pronto_private.restaurant_eta_item_seed();

create function pronto_private.restaurant_eta_item_changed()
returns trigger language plpgsql security invoker set search_path='' as $$
declare t pronto_private.restaurant_tabs%rowtype; state jsonb; own jsonb;
begin
 if tg_op='UPDATE' and (new.kitchen_status,new.counter_status,new.eta_priority,new.quantity)
  is not distinct from (old.kitchen_status,old.counter_status,old.eta_priority,old.quantity) then return new; end if;
 if new.kitchen_status is null then return new; end if;
 select * into t from pronto_private.restaurant_tabs where id=new.tab_id;
 if not exists(select 1 from public.pronto_businesses where id=t.business_id and business_type='restaurant') then return new; end if;
 state:=pronto_private.restaurant_eta_refresh(t.business_id,t.branch_id,now());
 if new.guest_order_id is null and new.eta_captured_at is null and (tg_op='INSERT' or old.kitchen_status is null) then
  select x into own from jsonb_array_elements(state->'items') x where x->>'item_id'=new.id::text;
  update pronto_private.restaurant_tab_items set eta_captured_at=now(),eta_initial_ready_at=(own->>'ready_at')::timestamptz,
   eta_initial_lower_minutes=(own->>'lower_minutes')::integer,eta_initial_upper_minutes=(own->>'upper_minutes')::integer,
   eta_initial_reason=case when own is null then 'queue_limit' else own->>'reason' end where id=new.id;
 end if;
 return new;
end $$;
create trigger restaurant_eta_item_changed after insert or update of kitchen_status,counter_status,eta_priority,quantity
 on pronto_private.restaurant_tab_items for each row execute function pronto_private.restaurant_eta_item_changed();

-- An accepted order may insert several rows at the same confirmation time.
-- Capture only after all chosen rows exist, so UUID tie ordering cannot make an
-- earlier row's historical prediction omit a sibling inserted later.
create function pronto_private.restaurant_eta_order_confirmed()
returns trigger language plpgsql security invoker set search_path='' as $$
declare state jsonb;
begin
 if old.status='pending' and new.status in ('accepted','partially_accepted') then
  state:=pronto_private.restaurant_eta_refresh(new.business_id,new.branch_id,now());
  with forecasts as materialized (
   select i.id,q.value from pronto_private.restaurant_tab_items i
   left join lateral(select x as value from jsonb_array_elements(state->'items') x where (x->>'item_id')::uuid=i.id) q on true
   where i.guest_order_id=new.id and i.eta_captured_at is null
  )
  update pronto_private.restaurant_tab_items i set eta_captured_at=now(),eta_initial_ready_at=(f.value->>'ready_at')::timestamptz,
   eta_initial_lower_minutes=(f.value->>'lower_minutes')::integer,eta_initial_upper_minutes=(f.value->>'upper_minutes')::integer,
   eta_initial_reason=case when f.value is null then 'queue_limit' else f.value->>'reason' end
  from forecasts f where i.id=f.id;
 end if;
 return new;
end $$;
create trigger restaurant_eta_order_confirmed after update of status on pronto_private.restaurant_guest_orders
 for each row execute function pronto_private.restaurant_eta_order_confirmed();

create function pronto_private.restaurant_eta_role(p_business uuid,p_branch uuid)
returns text language plpgsql stable security invoker set search_path='' as $$
declare role text:=pronto_private.active_member_role(p_business);
begin
 if auth.uid() is null or coalesce(role,'') not in ('owner','manager','cashier','comanda','kitchen')
  or not pronto_private.branch_allowed(p_business,p_branch) or not exists(
   select 1 from public.pronto_businesses b join public.pronto_branches f on f.business_id=b.id
   where b.id=p_business and f.id=p_branch and b.business_type='restaurant' and b.status='active' and f.active) then
  raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 -- An expired add-on may still finish accepted service. It cannot configure new
 -- service or estimate a new guest cart without an active entitlement.
 if pronto_private.restaurant_premium_state(p_business,p_branch)<>'active' and not exists(
  select 1 from pronto_private.restaurant_guest_orders o join pronto_private.restaurant_tabs t on t.id=o.tab_id
   where o.business_id=p_business and o.branch_id=p_branch and o.status in ('accepted','partially_accepted') and t.state='open') then
  raise exception 'restaurant_premium_required' using errcode='42501'; end if;
 return role;
end $$;

create function pronto_private.restaurant_eta_public_value(p_value jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('available',coalesce((p_value->>'available')::boolean,false),
  'reason',p_value->>'reason','lower_minutes',p_value->'lower_minutes','upper_minutes',p_value->'upper_minutes',
  'ready_at',p_value->'ready_at','updated_at',p_value->'updated_at','source',p_value->'source')
$$;
create function pronto_private.restaurant_eta_unavailable(p_reason text,p_now timestamptz)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('available',false,'reason',p_reason,'lower_minutes',null,'upper_minutes',null,
  'ready_at',null,'updated_at',p_now,'source',null)
$$;
create function pronto_private.restaurant_eta_aggregate(p_items jsonb,p_now timestamptz)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare active_items jsonb; blocked jsonb; n integer; sources integer; result jsonb;
begin
 select coalesce(jsonb_agg(x),'[]'::jsonb) into active_items from jsonb_array_elements(p_items) x
  where coalesce(x->>'reason','') not in ('completed','cancelled');
 n:=jsonb_array_length(active_items);
 if n=0 then return pronto_private.restaurant_eta_unavailable('completed',p_now)||jsonb_build_object('items',p_items); end if;
 select x into blocked from jsonb_array_elements(active_items) x where not coalesce((x->>'available')::boolean,false) limit 1;
 if blocked is not null then
  return pronto_private.restaurant_eta_unavailable(blocked->>'reason',p_now)||jsonb_build_object('items',p_items); end if;
 select count(distinct x->>'source')::integer,jsonb_build_object('available',true,'reason',null,
  'lower_minutes',max((x->>'lower_minutes')::integer),'upper_minutes',max((x->>'upper_minutes')::integer),
  'ready_at',max((x->>'ready_at')::timestamptz),'updated_at',max((x->>'updated_at')::timestamptz),
  'source',min(x->>'source'),'items',p_items) into sources,result from jsonb_array_elements(active_items) x;
 if sources>1 then result:=result||jsonb_build_object('source','mixed'); end if;
 return result;
end $$;

create function public.pronto_restaurant_eta(p_business uuid,p_branch uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare role text; state jsonb; products jsonb:='[]';
begin
 perform pronto_private.restaurant_guest_require_post();
 role:=pronto_private.restaurant_eta_role(p_business,p_branch);
 state:=pronto_private.restaurant_eta_refresh(p_business,p_branch,now());
 if role in ('owner','manager') then
  select coalesce(jsonb_agg(jsonb_build_object('product_id',x->>'product_id','sector',x->>'sector',
   'source',duration->>'source','sample_count',duration->'sample_count',
   'base_minutes',duration->'base_minutes','estimated_minutes',duration->'estimated_minutes') order by x->>'sector',x->>'product_id'),'[]'::jsonb)
  into products from pronto_private.restaurant_menu_drafts m
  join pronto_private.restaurant_menu_publications p on p.business_id=m.business_id and p.branch_id=m.branch_id and p.revision=m.published_revision
  cross join lateral jsonb_array_elements(p.content->'items') x
  cross join lateral (select pronto_private.restaurant_eta_duration(p_business,p_branch,(x->>'product_id')::uuid,
   x->>'sector',1,(x->>'minutes')::numeric,now()) duration) d
  where m.business_id=p_business and m.branch_id=p_branch;
 end if;
 -- Cache metadata spans both sectors and stays private. In particular a kitchen
 -- operator cannot infer bar activity from its projection revision.
 return (state-'revision'-'changed_at')||jsonb_build_object('sectors',coalesce((select jsonb_agg(x) from jsonb_array_elements(state->'sectors') x
   where role<>'kitchen' or x->>'sector'='kitchen'),'[]'::jsonb),
  'items',coalesce((select jsonb_agg(pronto_private.restaurant_eta_public_value(x)||jsonb_build_object(
   'item_id',x->'item_id','tab_id',x->'tab_id','order_id',x->'order_id','line_index',x->'line_index','sector',x->'sector',
   'priority',x->'priority','priority_revision',x->'priority_revision','sample_count',x->'sample_count','duration_minutes',x->'duration_minutes'))
   from jsonb_array_elements(state->'items') x where role<>'kitchen' or x->>'sector'='kitchen'),'[]'::jsonb),'products',products);
end $$;
revoke all on function public.pronto_restaurant_eta(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_eta(uuid,uuid) to authenticated;

create function public.pronto_restaurant_eta_configure(p_business uuid,p_branch uuid,p_sector text,p_revision integer,p_config jsonb,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare role text; current_revision integer; days integer[]; reason text:=btrim(coalesce(p_reason,''));
 key text; allowed text[]:=array['capacity','enabled','open_days','opens_at','closes_at','batch_units','extra_batch_percent',
  'history_min_samples','history_days','min_minutes','max_minutes','fallback_minutes','overdue_minutes'];
begin
 perform pronto_private.restaurant_guest_require_post();
 role:=pronto_private.restaurant_eta_role(p_business,p_branch);
 if role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 perform pronto_private.require_restaurant_premium(p_business,p_branch);
 if p_sector is null or p_sector not in ('kitchen','bar') or p_revision is null or p_revision<0
  or length(reason) not between 3 and 180 or reason ~ '[[:cntrl:]]'
  or p_config is null or jsonb_typeof(p_config)<>'object' or octet_length(p_config::text)>4096
  or p_config-allowed<>'{}'::jsonb or not(p_config ?& allowed)
  or jsonb_typeof(p_config->'enabled') is distinct from 'boolean'
  or jsonb_typeof(p_config->'open_days') is distinct from 'array'
  or jsonb_array_length(p_config->'open_days') not between 1 and 7
  or coalesce(p_config->>'opens_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  or coalesce(p_config->>'closes_at','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  or coalesce(p_config->>'batch_units','') !~ '^[0-9]{1,4}(\.[0-9]{1,3})?$' then
  raise exception 'restaurant_eta_config_invalid' using errcode='22023'; end if;
 foreach key in array array['capacity','extra_batch_percent','history_min_samples','history_days','min_minutes','max_minutes','fallback_minutes','overdue_minutes'] loop
  if coalesce(p_config->>key,'') !~ '^[0-9]{1,4}$' then raise exception 'restaurant_eta_config_invalid' using errcode='22023'; end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(p_config->'open_days') x where jsonb_typeof(x)<>'number' or x::text !~ '^[0-6]$') then
  raise exception 'restaurant_eta_config_invalid' using errcode='22023'; end if;
 select array_agg(value::text::integer order by value::text::integer) into days from jsonb_array_elements(p_config->'open_days');
 if cardinality(days)<>(select count(distinct x) from unnest(days) x)
  or (p_config->>'capacity')::integer not between 0 and 32
  or (p_config->>'batch_units')::numeric not between 0.001 and 1000
  or (p_config->>'extra_batch_percent')::integer not between 0 and 300
  or (p_config->>'history_min_samples')::integer not between 3 and 100
  or (p_config->>'history_days')::integer not between 1 and 90
  or (p_config->>'min_minutes')::integer not between 1 and 360
  or (p_config->>'max_minutes')::integer not between (p_config->>'min_minutes')::integer and 720
  or (p_config->>'fallback_minutes')::integer not between (p_config->>'min_minutes')::integer and (p_config->>'max_minutes')::integer
  or (p_config->>'overdue_minutes')::integer not between 1 and 60 then
  raise exception 'restaurant_eta_config_invalid' using errcode='22023'; end if;
 -- Only configuration writers use this lock. Avoid an exclusive branch lock:
 -- forecast cache FK checks may run while a service transaction holds audit.
 perform pg_advisory_xact_lock(hashtextextended('restaurant-eta-config:'||p_branch::text||':'||p_sector,0));
 select revision into current_revision from pronto_private.restaurant_eta_sectors
  where business_id=p_business and branch_id=p_branch and sector=p_sector for update;
 if coalesce(current_revision,0)<>p_revision then raise exception 'restaurant_eta_conflict' using errcode='40001'; end if;
 insert into pronto_private.restaurant_eta_sectors(business_id,branch_id,sector,revision,capacity,enabled,open_days,opens_at,closes_at,
  batch_units,extra_batch_percent,history_min_samples,history_days,min_minutes,max_minutes,fallback_minutes,overdue_minutes,updated_by)
 values(p_business,p_branch,p_sector,p_revision+1,(p_config->>'capacity')::integer,(p_config->>'enabled')::boolean,days,
  (p_config->>'opens_at')::time,(p_config->>'closes_at')::time,(p_config->>'batch_units')::numeric,(p_config->>'extra_batch_percent')::integer,
  (p_config->>'history_min_samples')::integer,(p_config->>'history_days')::integer,(p_config->>'min_minutes')::integer,
  (p_config->>'max_minutes')::integer,(p_config->>'fallback_minutes')::integer,(p_config->>'overdue_minutes')::integer,auth.uid())
 on conflict(business_id,branch_id,sector) do update set revision=excluded.revision,capacity=excluded.capacity,enabled=excluded.enabled,
  open_days=excluded.open_days,opens_at=excluded.opens_at,closes_at=excluded.closes_at,batch_units=excluded.batch_units,
  extra_batch_percent=excluded.extra_batch_percent,history_min_samples=excluded.history_min_samples,history_days=excluded.history_days,
  min_minutes=excluded.min_minutes,max_minutes=excluded.max_minutes,fallback_minutes=excluded.fallback_minutes,
  overdue_minutes=excluded.overdue_minutes,updated_at=now(),updated_by=auth.uid();
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,auth.uid(),'restaurant.eta_configured',jsonb_build_object('branch_id',p_branch,'sector',p_sector,
  'previous_revision',p_revision,'revision',p_revision+1,'config',p_config,'reason',reason));
 return public.pronto_restaurant_eta(p_business,p_branch);
end $$;
revoke all on function public.pronto_restaurant_eta_configure(uuid,uuid,text,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_eta_configure(uuid,uuid,text,integer,jsonb,text) to authenticated;

create function public.pronto_restaurant_eta_priority(p_business uuid,p_branch uuid,p_item uuid,p_revision integer,p_priority integer,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare role text; line pronto_private.restaurant_tab_items%rowtype; tab uuid; reason text:=btrim(coalesce(p_reason,''));
begin
 perform pronto_private.restaurant_guest_require_post();
 role:=pronto_private.restaurant_eta_role(p_business,p_branch);
 if role not in ('owner','manager') then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 if p_priority is null or p_priority not between -10 and 10 or p_revision is null or p_revision<1
  or length(reason) not between 3 and 180 or reason ~ '[[:cntrl:]]' then
  raise exception 'restaurant_eta_priority_invalid' using errcode='22023'; end if;
 select t.id into tab from pronto_private.restaurant_tabs t join pronto_private.restaurant_tab_items i on i.tab_id=t.id
  where t.business_id=p_business and t.branch_id=p_branch and t.state='open' and i.id=p_item;
 if tab is null then raise exception 'restaurant_access_denied' using errcode='42501'; end if;
 perform 1 from pronto_private.restaurant_tabs where id=tab and state='open' for update;
 if not found then raise exception 'restaurant_eta_conflict' using errcode='40001'; end if;
 select * into line from pronto_private.restaurant_tab_items where id=p_item and tab_id=tab for update;
 if line.kitchen_status is distinct from 'queued' or line.counter_status='cancelled' or line.eta_priority_revision<>p_revision then
  raise exception 'restaurant_eta_conflict' using errcode='40001'; end if;
 if line.eta_priority<>p_priority then
  update pronto_private.restaurant_tab_items set eta_priority=p_priority,eta_priority_revision=eta_priority_revision+1 where id=p_item;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(p_business,auth.uid(),'restaurant.eta_priority_changed',jsonb_build_object('branch_id',p_branch,
    'item_id',p_item,'previous_priority',line.eta_priority,'priority',p_priority,'revision',p_revision+1,'reason',reason));
 end if;
 return public.pronto_restaurant_eta(p_business,p_branch);
end $$;
revoke all on function public.pronto_restaurant_eta_priority(uuid,uuid,uuid,integer,integer,text) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_eta_priority(uuid,uuid,uuid,integer,integer,text) to authenticated;

create function public.pronto_restaurant_guest_eta(p_slug uuid,p_secret text,p_menu_revision integer default null,p_items jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s pronto_private.restaurant_guest_sessions%rowtype; state jsonb; publication jsonb; revision integer;
 input jsonb; entry jsonb; product public.pronto_products%rowtype; duration jsonb; sector text; cfg jsonb; simulated jsonb:='[]';
 result_cart jsonb; simulated_result jsonb:='[]'; orders jsonb:='[]'; order_row record; line record;
 own_items jsonb; forecast jsonb; idx integer:=0; quantity numeric; total_quantity numeric:=0;
begin
 s:=pronto_private.restaurant_order_session(p_slug,p_secret,false);
 if not pronto_private.restaurant_order_can_read(s) then raise exception 'restaurant_guest_unavailable' using errcode='42501'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or octet_length(p_items::text)>4096 or jsonb_array_length(p_items)>20 then
  raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
 if jsonb_array_length(p_items)>0 then
  perform pronto_private.restaurant_order_require_active(s);
  select m.published_revision,p.content into revision,publication from pronto_private.restaurant_menu_drafts m
   join pronto_private.restaurant_menu_publications p on p.business_id=m.business_id and p.branch_id=m.branch_id and p.revision=m.published_revision
   where m.business_id=s.business_id and m.branch_id=s.branch_id;
  if revision is null or p_menu_revision is distinct from revision then
   raise exception 'restaurant_order_reconfirmation_required' using errcode='40001'; end if;
  for input in select value from jsonb_array_elements(p_items) loop
   if jsonb_typeof(input)<>'object' or input-array['product_id','quantity']<>'{}'::jsonb
    or coalesce(input->>'product_id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or coalesce(input->>'quantity','') !~ '^[0-9]{1,2}(\.[0-9]{1,3})?$' then
    raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
   quantity:=(input->>'quantity')::numeric;total_quantity:=total_quantity+quantity;
   if quantity<=0 or quantity>20 or total_quantity>50 then raise exception 'restaurant_order_invalid' using errcode='22023'; end if;
   select * into product from public.pronto_products where id=(input->>'product_id')::uuid
    and business_id=s.business_id and branch_id=s.branch_id and active;
   if not found or (not product.allow_fractional and quantity<>trunc(quantity)) then
    raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   select x into entry from jsonb_array_elements(publication->'items') x where x->>'product_id'=product.id::text;
   if entry is null or not coalesce((entry->>'available')::boolean,false) or product.price_cents<>(entry->>'price_cents')::bigint then
    raise exception 'restaurant_order_unavailable' using errcode='22023'; end if;
   duration:=pronto_private.restaurant_eta_duration(s.business_id,s.branch_id,product.id,entry->>'sector',quantity,(entry->>'minutes')::numeric,now());
   simulated:=simulated||jsonb_build_array(jsonb_build_object('id','cart-'||lpad(idx::text,2,'0'),'line_index',idx,
    'sector',entry->>'sector','status','queued','confirmed_at',now(),'priority',0,'simulated',true,
    'seconds',duration->'seconds','limited',duration->'limited','source',duration->'source'));
   idx:=idx+1;
  end loop;
 end if;
 state:=pronto_private.restaurant_eta_refresh(s.business_id,s.branch_id,now());
 if jsonb_array_length(simulated)>0 then
  foreach sector in array array['kitchen','bar'] loop
   cfg:=pronto_private.restaurant_eta_config(s.business_id,s.branch_id,sector);
   simulated_result:=simulated_result||pronto_private.restaurant_eta_schedule(cfg,
    coalesce((select jsonb_agg(x) from jsonb_array_elements(state->'items') x where x->>'sector'=sector),'[]'::jsonb)
    ||coalesce((select jsonb_agg(x) from jsonb_array_elements(simulated) x where x->>'sector'=sector),'[]'::jsonb),now());
  end loop;
  select coalesce(jsonb_agg(pronto_private.restaurant_eta_public_value(x)||jsonb_build_object('line_index',x->'line_index')
   order by (x->>'line_index')::integer),'[]'::jsonb) into own_items
   from jsonb_array_elements(simulated_result) x where x->>'simulated'='true';
  result_cart:=pronto_private.restaurant_eta_aggregate(own_items,now());
 end if;
 for order_row in select o.id from pronto_private.restaurant_guest_orders o where o.session_id=s.id and o.tab_id=s.tab_id
  and o.status in ('accepted','partially_accepted') order by o.created_at desc,o.id limit 20 loop
  own_items:='[]';
  for line in select i.id,i.guest_line_index,i.kitchen_status,i.counter_status,i.delivered_at
   from pronto_private.restaurant_tab_items i where i.guest_order_id=order_row.id order by i.guest_line_index loop
   select x into forecast from jsonb_array_elements(state->'items') x where x->>'item_id'=line.id::text;
   if line.kitchen_status='cancelled' or line.counter_status='cancelled' then
    forecast:=pronto_private.restaurant_eta_unavailable('cancelled',now());
   elsif line.kitchen_status='ready' or line.delivered_at is not null then
    forecast:=pronto_private.restaurant_eta_unavailable('completed',now());
   elsif forecast is null then forecast:=pronto_private.restaurant_eta_unavailable('queue_limit',now()); end if;
   own_items:=own_items||jsonb_build_array(pronto_private.restaurant_eta_public_value(forecast)||jsonb_build_object('line_index',line.guest_line_index));
  end loop;
  orders:=orders||jsonb_build_array(pronto_private.restaurant_eta_aggregate(own_items,now())||jsonb_build_object('order_id',order_row.id));
 end loop;
 return jsonb_build_object('version',1,'generated_at',now(),'cart',result_cart,'orders',orders);
end $$;
revoke all on function public.pronto_restaurant_guest_eta(uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_guest_eta(uuid,text,integer,jsonb) to anon,authenticated;

-- Helpers are deliberately unreachable through PostgREST or direct app roles.
do $revoke$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='pronto_private' and p.proname like 'restaurant_eta_%' loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
 end loop;
end $revoke$;
comment on function public.pronto_restaurant_guest_eta(uuid,text,integer,jsonb) is
 'Intentional capability RPC. POST, rotated session proof and tenant-scoped authorized tab. Returns only that session forecasts; simulation never inserts or changes preparation work.';
comment on table pronto_private.restaurant_eta_state is
 'Material forecast fingerprint only. Rebuilt from existing tab items; never used as the source of preparation status. No customer names, contacts or credentials.';
comment on column pronto_private.restaurant_tab_items.eta_initial_ready_at is
 'Server forecast captured when preparation work was confirmed. Compare with kitchen_ready_at for actual end-to-end error; null means no estimate was available.';
