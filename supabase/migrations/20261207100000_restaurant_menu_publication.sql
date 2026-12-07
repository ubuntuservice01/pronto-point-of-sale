-- Restaurant menu drafts and immutable publication revisions; existing product catalogue remains authoritative.
create table pronto_private.restaurant_menu_drafts (
 business_id uuid not null, branch_id uuid not null, revision integer not null default 0,
 content jsonb not null default '{"title":"","color":"#183b32","video":"","items":[]}'::jsonb,
 published_revision integer, public_slug uuid not null unique default gen_random_uuid(), updated_at timestamptz not null default now(),
 primary key(business_id,branch_id), foreign key(business_id,branch_id) references public.pronto_branches(business_id,id)
);
create table pronto_private.restaurant_menu_publications (
 business_id uuid not null, branch_id uuid not null, revision integer not null,
 content jsonb not null, published_at timestamptz not null default now(), published_by uuid not null references auth.users(id),
 primary key(business_id,branch_id,revision),
 foreign key(business_id,branch_id) references pronto_private.restaurant_menu_drafts(business_id,branch_id)
);
alter table pronto_private.restaurant_menu_drafts enable row level security;
alter table pronto_private.restaurant_menu_publications enable row level security;
revoke all on pronto_private.restaurant_menu_drafts,pronto_private.restaurant_menu_publications from public,anon,authenticated;
create function pronto_private.require_menu_editor(p_business uuid,p_branch uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_business is null or p_branch is null or
 coalesce(pronto_private.active_member_role(p_business),'') not in ('owner','manager') or
 not coalesce(pronto_private.branch_allowed(p_business,p_branch),false) then
 raise exception 'menu_access_denied' using errcode='42501'; end if;
 perform pronto_private.require_restaurant_premium(p_business,p_branch);
end $$;
revoke all on function pronto_private.require_menu_editor(uuid,uuid) from public,anon,authenticated;
create function public.pronto_restaurant_menu(p_business uuid,p_branch uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform pronto_private.require_menu_editor(p_business,p_branch);
 select jsonb_build_object('revision',d.revision,'content',d.content,'published_revision',d.published_revision,'public_slug',d.public_slug)
 into result from pronto_private.restaurant_menu_drafts d where d.business_id=p_business and d.branch_id=p_branch;
 return coalesce(result,jsonb_build_object('revision',0,'content',jsonb_build_object('title','','color','#183b32','video','','items','[]'::jsonb),'published_revision',null));
end $$;
revoke all on function public.pronto_restaurant_menu(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_menu(uuid,uuid) to authenticated;
create function public.pronto_restaurant_menu_save(p_business uuid,p_branch uuid,p_revision integer,p_action text,p_content jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d pronto_private.restaurant_menu_drafts%rowtype; item jsonb; extra jsonb; product_row public.pronto_products%rowtype; items jsonb:='[]'; seen uuid[]:='{}'; normalized jsonb; pid uuid; extras jsonb;
begin
 perform pronto_private.require_menu_editor(p_business,p_branch);
 if p_action is null or p_action not in ('save','publish','unpublish') or p_revision is null or p_revision<0 then raise exception 'menu_invalid'; end if;
 perform 1 from public.pronto_branches where business_id=p_business and id=p_branch for update;
 perform pronto_private.require_menu_editor(p_business,p_branch);
 insert into pronto_private.restaurant_menu_drafts(business_id,branch_id) values(p_business,p_branch) on conflict do nothing;
 select * into strict d from pronto_private.restaurant_menu_drafts where business_id=p_business and branch_id=p_branch for update;
 if d.revision<>p_revision then raise exception 'menu_conflict' using errcode='40001'; end if;
 if p_action='unpublish' then
 update pronto_private.restaurant_menu_drafts set revision=revision+1,published_revision=null,updated_at=now() where business_id=p_business and branch_id=p_branch;
 return public.pronto_restaurant_menu(p_business,p_branch); end if;
 if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>150000 or
 coalesce(length(p_content->>'title'),0)>120 or coalesce(p_content->>'color','') !~ '^#[0-9A-Fa-f]{6}$' or
 coalesce(p_content->>'video','') !~ '^([A-Za-z0-9_-]{11})?$' or coalesce(jsonb_typeof(p_content->'items'),'')<>'array'
 then raise exception 'menu_invalid'; end if;
 if jsonb_array_length(p_content->'items')>200 then raise exception 'menu_invalid'; end if;
 for item in select value from jsonb_array_elements(p_content->'items') loop
 if jsonb_typeof(item)<>'object' or coalesce(length(btrim(item->>'category')),0) not between 1 and 80 or
 coalesce(length(item->>'description'),0)>1000 or coalesce(length(item->>'ingredients'),0)>1000 or coalesce(length(item->>'allergens'),0)>500 or
 coalesce(item->>'video','') !~ '^([A-Za-z0-9_-]{11})?$' or coalesce(item->>'minutes','') !~ '^[0-9]{1,3}$' or
 coalesce(item->>'sector','') not in ('kitchen','bar') or coalesce(jsonb_typeof(item->'available'),'')<>'boolean'
 then raise exception 'menu_item_invalid'; end if;
 if (item->>'minutes')::int not between 1 and 360 then raise exception 'menu_item_invalid'; end if;
 pid:=(item->>'product_id')::uuid;
 if pid is null or pid=any(seen) then raise exception 'menu_product_duplicate'; end if;
 seen:=array_append(seen,pid);
 select * into product_row from public.pronto_products p where p.id=pid and p.business_id=p_business and p.branch_id=p_branch and p.active;
 if not found then raise exception 'menu_product_scope' using errcode='42501'; end if;
 extras:='[]';
 if coalesce(jsonb_typeof(item->'extras'),'')<>'array' then raise exception 'menu_extra_invalid'; end if;
 if jsonb_array_length(item->'extras')>15 then raise exception 'menu_extra_invalid'; end if;
 for extra in select value from jsonb_array_elements(item->'extras') loop
 if jsonb_typeof(extra)<>'object' or coalesce(length(btrim(extra->>'name')),0) not between 1 and 80 or coalesce(extra->>'price_cents','') !~ '^[0-9]{1,8}$' then raise exception 'menu_extra_invalid'; end if;
 extras:=extras||jsonb_build_array(jsonb_build_object('name',btrim(extra->>'name'),'price_cents',(extra->>'price_cents')::bigint));
 end loop;
 items:=items||jsonb_build_array(jsonb_build_object('product_id',pid,'name',product_row.name,'price_cents',product_row.price_cents,
 'photo_path',product_row.photo_path,'category',btrim(item->>'category'),'description',coalesce(item->>'description',''),'ingredients',coalesce(item->>'ingredients',''),
 'allergens',coalesce(item->>'allergens',''),'minutes',(item->>'minutes')::int,'sector',item->>'sector','available',(item->>'available')::boolean,'video',coalesce(item->>'video',''),'extras',extras));
 end loop;
 normalized:=jsonb_build_object('title',coalesce(p_content->>'title',''),'color',p_content->>'color','video',coalesce(p_content->>'video',''),'items',items);
 if p_action='publish' and (length(btrim(normalized->>'title'))=0 or jsonb_array_length(items)=0) then raise exception 'menu_empty'; end if;
 update pronto_private.restaurant_menu_drafts set content=normalized,revision=revision+1,updated_at=now(),published_revision=case when p_action='publish' then revision+1 else published_revision end where business_id=p_business and branch_id=p_branch returning * into d;
 if p_action='publish' then insert into pronto_private.restaurant_menu_publications(business_id,branch_id,revision,content,published_by) values(p_business,p_branch,d.revision,d.content,auth.uid()); end if;
 return public.pronto_restaurant_menu(p_business,p_branch);
end $$;
revoke all on function public.pronto_restaurant_menu_save(uuid,uuid,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.pronto_restaurant_menu_save(uuid,uuid,integer,text,jsonb) to authenticated;

-- Expose only the current published version. Private catalogue remains protected.
create function public.pronto_public_restaurant_menu(p_slug uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',pub.content->>'title','color',pub.content->>'color','video',pub.content->>'video',
 'revision',pub.revision,'items',coalesce((
 select jsonb_agg(jsonb_build_object('name',item->>'name','category',item->>'category','description',item->>'description',
 'ingredients',item->>'ingredients','allergens',item->>'allergens','minutes',item->'minutes','price_cents',item->'price_cents',
 'available',coalesce((item->>'available')::boolean,false) and p.price_cents=(item->>'price_cents')::bigint,
 'video',item->>'video','extras',item->'extras',
 'photo_path',case when p.photo_path=item->>'photo_path' then p.photo_path else null end) order by ord)
 from jsonb_array_elements(pub.content->'items') with ordinality as entries(item,ord)
 join public.pronto_products p on p.id=(item->>'product_id')::uuid and p.business_id=d.business_id and p.branch_id=d.branch_id and p.active
 ),'[]'::jsonb))
 from pronto_private.restaurant_menu_drafts d
 join pronto_private.restaurant_menu_publications pub on pub.business_id=d.business_id and pub.branch_id=d.branch_id and pub.revision=d.published_revision
 where d.public_slug=p_slug and pronto_private.restaurant_premium_state(d.business_id,d.branch_id)='active'
$$;
revoke all on function public.pronto_public_restaurant_menu(uuid) from public,anon,authenticated;
grant execute on function public.pronto_public_restaurant_menu(uuid) to anon,authenticated;
-- No listing, signing, uploads or mutation through this policy.
create function pronto_private.published_menu_photo(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from pronto_private.restaurant_menu_drafts d
 join pronto_private.restaurant_menu_publications pub on pub.business_id=d.business_id and pub.branch_id=d.branch_id and pub.revision=d.published_revision
 cross join lateral jsonb_array_elements(pub.content->'items') item
 join public.pronto_products p on p.id=(item->>'product_id')::uuid and p.business_id=d.business_id and p.branch_id=d.branch_id and p.active
 where p.photo_path=p_path and item->>'photo_path'=p_path and pronto_private.restaurant_premium_state(d.business_id,d.branch_id)='active')
$$;
revoke all on function pronto_private.published_menu_photo(text) from public,anon,authenticated;
grant execute on function pronto_private.published_menu_photo(text) to anon;
create policy pronto_published_menu_photo_read on storage.objects for select to anon
 using (bucket_id='pronto-product-photos' and storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) and pronto_private.published_menu_photo(name));
