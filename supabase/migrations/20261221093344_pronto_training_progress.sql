-- The sandbox never posts to the sales, inventory, payments or fiscal APIs.
-- Only completed exercises are recorded. Access follows active membership.
create table pronto_private.training_progress (
 business_id uuid not null,
 user_id uuid not null,
 lesson text not null,
 completed_at timestamptz not null default now(),
 primary key (business_id,user_id,lesson),
 foreign key (business_id,user_id) references public.pronto_memberships(business_id,user_id) on delete cascade
);
alter table pronto_private.training_progress enable row level security;
revoke all on pronto_private.training_progress from public,anon,authenticated,service_role;

-- Keep the assigned lessons identical to src/training-model.js. The final
-- item is the practical assessment. Neither role nor sector comes from the UI.
create function pronto_private.training_path(p_role text,p_sector text)
returns text[] language sql immutable set search_path='' as $$
 select (case
   when p_role in ('owner','manager') then array['start','sale','cash','products','credit','inventory','fiscal','reports']
   when p_role='cashier' then array['start','sale','cash','credit']
   when p_role='stock' then array['start','products','inventory']
   when p_role='finance' then array['start','credit','fiscal','reports']
   when p_role='comanda' then array['start','tables']
   when p_role='kitchen' then array['start','kitchen']
   else array[]::text[] end)
  || (case
   when p_sector='restaurant' and p_role in ('owner','manager','cashier') then array['tables','kitchen']
   when p_sector='pharmacy' and p_role in ('owner','manager','cashier','stock') then array['lots']
   else array[]::text[] end)
  || (case p_role
    when 'stock' then 'exam_stock' when 'finance' then 'exam_reports'
    when 'comanda' then 'exam_tables' when 'kitchen' then 'exam_kitchen'
    else 'exam_sale' end);
$$;
revoke all on function pronto_private.training_path(text,text) from public,anon,authenticated;

create function pronto_private.training_progress_read_write(
 p_business uuid,p_lesson text,p_answers jsonb,p_team boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 member_role text:=pronto_private.active_member_role(p_business);
 sector text;
 course text[];
 expected jsonb;
 done text[];
 finished timestamptz;
 person text;
 roster jsonb;
begin
 if actor is null or member_role is null or member_role not in ('owner','manager','cashier','stock','finance','kitchen','comanda')
    or (p_team and member_role<>'owner') then
  raise exception 'training_forbidden' using errcode='42501';
 end if;
 select case when b.business_type in ('restaurant','pharmacy') then b.business_type else 'general' end
 into strict sector from public.pronto_businesses b where b.id=p_business;
 course:=pronto_private.training_path(member_role,sector);
 if p_lesson is not null then
  if p_team or not (p_lesson=any(course)) then raise exception 'training_invalid_lesson'; end if;
  expected:=(case p_lesson
    when 'start' then '["market","support","lock"]'
    when 'sale' then '["1,1,0","cash","100","25"]'
    when 'cash' then '["500","850","handover"]'
    when 'products' then '["un","25","36"]'
    when 'credit' then '["celina","credit","180"]'
    when 'inventory' then '["23","out","19"]'
    when 'fiscal' then '["ft","rc","nc"]'
    when 'reports' then '["1250","650"]'
    when 'tables' then '["t4","2,1,0","send"]'
    when 'kitchen' then '["prepare","ready"]'
    when 'lots' then '["b","a"]'
    when 'exam_sale' then '["2,0,3","70","30"]'
    when 'exam_stock' then '["25","count"]'
    when 'exam_reports' then '["950","500"]'
    when 'exam_tables' then '["1,2,0","230"]'
    when 'exam_kitchen' then '["16","5"]'
   end)::jsonb;
  if expected is null or expected is distinct from p_answers then raise exception 'training_incorrect'; end if;
  if p_lesson=course[cardinality(course)] and exists (
    select from unnest(course) as u(id)
    where u.id<>p_lesson and not exists (
      select from pronto_private.training_progress t
      where t.business_id=p_business and t.user_id=actor and t.lesson=u.id
    )
  ) then raise exception 'training_incomplete'; end if;
  insert into pronto_private.training_progress (business_id,user_id,lesson)
    values (p_business,actor,p_lesson) on conflict do nothing;
 end if;

 select coalesce(array_agg(t.lesson order by t.completed_at),'{}'::text[]),max(t.completed_at)
 into done,finished from pronto_private.training_progress t
 where t.business_id=p_business and t.user_id=actor and t.lesson=any(course);
 select p.display_name into person from public.pronto_profiles p where p.user_id=actor;

 if p_team then
  select coalesce(jsonb_agg(jsonb_build_object('name',s.name,'role',s.role,'completed',s.completed)
    order by s.name,s.user_id),'[]'::jsonb) into roster
  from (
    select m.user_id,m.role,coalesce(p.display_name,'Colaborador '||left(m.user_id::text,6)) as name,
      coalesce(array_agg(t.lesson) filter(where t.lesson is not null),'{}'::text[]) as completed
    from public.pronto_memberships m
    left join public.pronto_profiles p on p.user_id=m.user_id
    left join pronto_private.training_progress t on t.business_id=m.business_id
      and t.user_id=m.user_id and t.lesson=any(pronto_private.training_path(m.role,sector))
    where m.business_id=p_business and m.user_id<>actor and m.active
    group by m.user_id,m.role,p.display_name
  ) s;
 end if;
 return jsonb_build_object('role',member_role,'sector',sector,'name',person,'completed',done,
  'completed_at',case when done @> course then finished end,'team',roster);
end;
$$;
revoke all on function pronto_private.training_progress_read_write(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function pronto_private.training_progress_read_write(uuid,text,jsonb,boolean) to authenticated;

create function public.pronto_training_progress(p_business uuid,p_lesson text default null,p_answers jsonb default null,p_team boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
 select pronto_private.training_progress_read_write(p_business,p_lesson,p_answers,p_team);
$$;
revoke all on function public.pronto_training_progress(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.pronto_training_progress(uuid,text,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
