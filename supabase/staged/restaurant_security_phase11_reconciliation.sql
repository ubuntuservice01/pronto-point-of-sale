-- Issue #148: non-monetary benefit exception review.
-- No automatic retroactive debit; manager explicitly accepts the exception.
create table pronto_private.loyalty_release_resolutions(
 redemption_id uuid primary key references pronto_private.loyalty_redemptions(id),
 actor_id uuid not null references auth.users(id),
 reason text not null check (char_length(btrim(reason)) between 10 and 500),
 resolved_at timestamptz not null default now()
);
alter table pronto_private.loyalty_release_resolutions enable row level security;
revoke all on pronto_private.loyalty_release_resolutions from public,anon,authenticated;

create function pronto_private.loyalty_review_guard()
returns trigger language plpgsql set search_path to '' as $fn$
begin
 if tg_op='UPDATE' then
  if old.fulfilled_at is not null or new.fulfilled_at is null then return new; end if;
 end if;
 perform 1 from pronto_private.loyalty_members
 where business_id=new.business_id and id=new.member_id for update;
 if exists(
  select 1 from pronto_private.loyalty_redemptions d
  where d.business_id=new.business_id and d.member_id=new.member_id
   and d.status='released' and d.fulfilled_at is not null
   and not exists(select 1 from pronto_private.loyalty_release_resolutions r where r.redemption_id=d.id)
 ) then raise exception 'loyalty_review_required' using errcode='42501'; end if;
 return new;
end $fn$;
revoke all on function pronto_private.loyalty_review_guard() from public,anon,authenticated;
create trigger loyalty_review_guard_insert before insert on pronto_private.loyalty_redemptions
for each row execute function pronto_private.loyalty_review_guard();
create trigger loyalty_review_guard_fulfill before update of fulfilled_at on pronto_private.loyalty_redemptions
for each row execute function pronto_private.loyalty_review_guard();

create function public.pronto_restaurant_loyalty_review(p_business uuid,p_branch uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $fn$
declare actor uuid:=auth.uid(); d pronto_private.loyalty_redemptions%rowtype;
 prior pronto_private.loyalty_release_resolutions%rowtype; note text; rid uuid; entries jsonb;
begin
 perform pronto_private.restaurant_guest_require_post();
 if actor is null or coalesce(pronto_private.restaurant_role(p_business,p_branch),'') not in ('owner','manager')
 or coalesce(p_action,'') not in ('queue','accept_exception')
 or jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4096
 then raise exception 'loyalty_review_denied' using errcode='42501'; end if;
 if p_action='queue' then
  if p_data<>'{}'::jsonb then raise exception 'loyalty_review_invalid' using errcode='22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.fulfilled_at,q.redemption_id),'[]'::jsonb) into entries
  from (select x.id redemption_id,x.tab_id,x.reward_id,x.points_cost,x.fulfilled_at
   from pronto_private.loyalty_redemptions x
   join pronto_private.restaurant_tabs t on t.id=x.tab_id and t.business_id=x.business_id
   where x.business_id=p_business and t.branch_id=p_branch
    and x.status='released' and x.fulfilled_at is not null
    and not exists(select 1 from pronto_private.loyalty_release_resolutions r where r.redemption_id=x.id)
   order by x.fulfilled_at,x.id limit 100) q;
  return jsonb_build_object('pending',entries);
 end if;
 note:=btrim(coalesce(p_data->>'reason',''));
 if p_data-array['redemption_id','reason']<>'{}'::jsonb
 or jsonb_typeof(p_data->'reason') is distinct from 'string'
 or char_length(note) not between 10 and 500
 or coalesce(p_data->>'redemption_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 then raise exception 'loyalty_review_invalid' using errcode='22023'; end if;
 rid:=(p_data->>'redemption_id')::uuid;
 select x.* into d from pronto_private.loyalty_redemptions x
 join pronto_private.restaurant_tabs t on t.id=x.tab_id and t.business_id=x.business_id
 where x.id=rid and x.business_id=p_business and t.branch_id=p_branch;
 if not found then raise exception 'loyalty_review_denied' using errcode='42501'; end if;
 perform 1 from pronto_private.loyalty_members where id=d.member_id and business_id=p_business for update;
 select * into d from pronto_private.loyalty_redemptions where id=rid for update;
 if d.status<>'released' or d.fulfilled_at is null then raise exception 'loyalty_review_invalid' using errcode='22023'; end if;
 select * into prior from pronto_private.loyalty_release_resolutions where redemption_id=rid;
 if found then
  if prior.reason<>note then raise exception 'loyalty_review_conflict' using errcode='40001'; end if;
  return jsonb_build_object('resolved',true,'duplicate',true);
 end if;
 insert into pronto_private.loyalty_release_resolutions(redemption_id,actor_id,reason) values(rid,actor,note);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload)
 values(p_business,actor,'restaurant.loyalty_release_exception_accepted',
  jsonb_build_object('branch_id',p_branch,'redemption_id',rid,'reason',note,'points_cost',d.points_cost));
 return jsonb_build_object('resolved',true,'duplicate',false);
end $fn$;
revoke all on function public.pronto_restaurant_loyalty_review(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.pronto_restaurant_loyalty_review(uuid,uuid,text,jsonb) to authenticated;
