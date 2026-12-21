-- Limits belong to a plan ID. Changing a price or reassigning a licence
-- must never transfer a device to a different business.
create table pronto_private.terminal_limits(
 plan_id uuid primary key references public.pronto_plans(id) on delete cascade,
 seats integer not null check(seats>0)
);
create table pronto_private.pos_terminals(
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.pronto_businesses(id) on delete cascade,
 fingerprint bytea not null, label text not null,
 created_at timestamptz not null default clock_timestamp(),
 last_seen timestamptz not null default clock_timestamp(),
 revoked_at timestamptz, unique(business_id,fingerprint)
);
alter table pronto_private.pos_terminals enable row level security;
alter table pronto_private.terminal_limits enable row level security;
revoke all on pronto_private.pos_terminals,pronto_private.terminal_limits from public,anon,authenticated;
insert into pronto_private.terminal_limits
select id,case when name like 'Básico %' then 2 else 5 end from public.pronto_plans
where name in ('Básico mensal · 2 terminais','Básico trimestral · 2 terminais','Básico semestral · 2 terminais',
 'Básico anual · 2 terminais','Comercial trimestral · 5 terminais','Comercial semestral · 5 terminais','Comercial anual · 5 terminais');

-- The existing admin RPC verifies the operator and records the price and plan creation.
-- Freeze the tier label once provisioned. Create a new variant to change capacity.
create function pronto_private.terminal_plan_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if tg_op='UPDATE' then
  if new.name is distinct from old.name and (exists(select 1 from pronto_private.terminal_limits where plan_id=old.id)
     or btrim(new.name) ~* '^(b[áa]sico|comercial|personalizado)') then raise exception 'terminal_plan_name_locked'; end if;
  return new;
 end if;
 if btrim(new.name) ~* '^personalizado' then
  if not coalesce(pronto_private.is_ubuntu_super_admin(),false) then raise exception 'admin_required'; end if;
  n:=substring(new.name from '^Personalizado · .+ · ([1-9][0-9]*) (?:terminais|terminal)$')::integer;
  if n is null then raise exception 'terminal_capacity_required'; end if;
 elsif btrim(new.name) ~* '^b[áa]sico' then
  n:=2;
 elsif btrim(new.name) ~* '^comercial' then
  n:=5;
 end if;
 if n is not null then
  if right(new.name,length(n::text||' terminais')+3) <> ' · '||n::text||' terminais'
     and not (n=1 and right(new.name,length(' · 1 terminal'))=' · 1 terminal') then raise exception 'terminal_capacity_required'; end if;
  insert into pronto_private.terminal_limits values(new.id,n);
 end if;
 return new;
end $$;
create trigger terminal_plan_guard after insert or update of name on public.pronto_plans
for each row execute function pronto_private.terminal_plan_guard();

-- Serialise seats, including simultaneous activations on two different branches.
create function pronto_private.terminal_access(b uuid,op text,target uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 cap integer; plan text; token text; fp bytea; item pronto_private.pos_terminals;
 used integer; owner_access boolean; result jsonb;
begin
 select l.seats,p.name into cap,plan from public.pronto_subscriptions s
 join public.pronto_plans p on p.id=s.plan_id
 left join pronto_private.terminal_limits l on l.plan_id=p.id
 where s.business_id=b for update of s;
 if op='use' and cap is null then return null; end if;
 owner_access:=coalesce(pronto_private.member_role(b)='owner',false);
 if op is null or op not in ('use','list','remove','restore') or (op<>'use' and not owner_access)
    or (op='use' and coalesce(pronto_private.member_role(b),'') not in ('owner','manager','cashier')) then
  raise exception 'terminal_access_denied';
 end if;
 token:=nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info';
 if token ~ '^pronto-pos/[a-f0-9-]{36}$' then fp:=sha256(convert_to(b::text||token,'UTF8')); end if;
 select count(*) into used from pronto_private.pos_terminals where business_id=b and revoked_at is null;
 if op='use' then
  if fp is null then raise exception 'terminal_id_required'; end if;
  select * into item from pronto_private.pos_terminals where business_id=b and fingerprint=fp;
  if item.revoked_at is not null then raise exception 'terminal_revoked'; end if;
  if item.id is null then
   if used>=cap then raise exception 'terminal_limit'; end if;
   insert into pronto_private.pos_terminals(business_id,fingerprint,label) values(b,fp,'Terminal '||upper(left(encode(fp,'hex'),6)));
  else
   update pronto_private.pos_terminals set last_seen=clock_timestamp() where id=item.id;
  end if;
  return null;
 end if;
 if op in ('remove','restore') then
  select * into item from pronto_private.pos_terminals where business_id=b and id=target;
  if not found then raise exception 'unknown_terminal'; end if;
  if op='restore' and (cap is null or used>=cap) then raise exception 'terminal_limit'; end if;
  update pronto_private.pos_terminals set revoked_at=case when op='remove' then clock_timestamp() end
   where business_id=b and id=target and (revoked_at is null)=(op='remove');
  if not found then raise exception 'terminal_changed'; end if;
  insert into public.pronto_audit_events(business_id,actor_id,event,payload)
   values(b,auth.uid(),'terminal.'||op,jsonb_build_object('terminal',target));
 end if;
 select jsonb_build_object('plan',plan,'limit',cap,'items',coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'label',label,'current',fingerprint=fp,'last_seen',last_seen,'removed',revoked_at is not null)
  order by revoked_at nulls first,created_at),'[]'::jsonb)) into result from pronto_private.pos_terminals where business_id=b;
 return result;
end $$;

create function public.pronto_terminal_manage(p_business uuid,p_action text,p_terminal uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_action is null or p_action not in ('list','remove','restore') then raise exception 'terminal_action'; end if;
 return pronto_private.terminal_access(p_business,p_action,p_terminal);
end $$;
create function pronto_private.enforce_sale_terminal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pronto_private.terminal_access(new.business_id,'use');
 return new;
end $$;
create trigger enforce_sale_terminal before insert on public.pronto_sales for each row execute function pronto_private.enforce_sale_terminal();
create trigger enforce_cash_terminal before insert on public.pronto_cash_sessions for each row execute function pronto_private.enforce_sale_terminal();

-- On a downgrade retain the oldest seats. Removed devices need owner approval to return.
create function pronto_private.resize_terminals() returns trigger language plpgsql security definer set search_path='' as $$
declare cap integer;
begin
 select seats into cap from pronto_private.terminal_limits where plan_id=new.plan_id;
 if cap is not null then
  update pronto_private.pos_terminals set revoked_at=clock_timestamp() where id in (
   select id from pronto_private.pos_terminals where business_id=new.business_id and revoked_at is null order by created_at,id offset cap);
 end if;
 return new;
end $$;
create trigger resize_terminals after insert or update of plan_id on public.pronto_subscriptions for each row execute function pronto_private.resize_terminals();
revoke all on function pronto_private.terminal_plan_guard(),pronto_private.terminal_access(uuid,text,uuid),
 pronto_private.resize_terminals(),pronto_private.enforce_sale_terminal(),public.pronto_terminal_manage(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.pronto_terminal_manage(uuid,text,uuid) to authenticated;
