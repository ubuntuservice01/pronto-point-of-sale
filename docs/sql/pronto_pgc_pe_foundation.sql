-- Decreto 70/2009, Titulo II, cap. 2.4. Initial verified PGC-PE subset, not exhaustive.
-- Source: https://fracessoriasa.co.mz/wp-content/uploads/2021/03/29-Plano-de-Contas-BR-Decreto-70-2009-de-22-de-Dezembro.pdf
create table public.pronto_pgc_templates(
 template_version text not null,code text not null check(code~'^[1-8](\.[0-9]{1,5}){0,6}$'),name text not null,
 parent_code text generated always as (case when strpos(code,'.')=0 then null else regexp_replace(code,'\.[^.]+$','') end) stored,
 postable boolean not null default false,primary key(template_version,code),foreign key(template_version,parent_code) references public.pronto_pgc_templates(template_version,code),
 check(position('.' in code)>0 or not postable)
);
alter table public.pronto_pgc_templates enable row level security;
revoke all on public.pronto_pgc_templates from public,anon,authenticated,service_role;
grant select on public.pronto_pgc_templates to authenticated;
create policy pgc_template_read on public.pronto_pgc_templates for select to authenticated using ((select auth.uid()) is not null);
insert into public.pronto_pgc_templates(template_version,code,name,postable) values
('MZ-PE-2009-base-v1','1','Meios financeiros',false),
('MZ-PE-2009-base-v1','1.1','Caixa',true),
('MZ-PE-2009-base-v1','1.2','Bancos',false),
('MZ-PE-2009-base-v1','1.2.1','Depósitos à ordem',true),
('MZ-PE-2009-base-v1','1.2.2','Depósitos com pré-aviso',true),
('MZ-PE-2009-base-v1','1.2.3','Depósitos a prazo',true),
('MZ-PE-2009-base-v1','2','Inventários e activos biológicos',false),
('MZ-PE-2009-base-v1','2.1','Compras',false),
('MZ-PE-2009-base-v1','2.1.1','Mercadorias',true),
('MZ-PE-2009-base-v1','2.1.2','Matérias primas, auxiliares e materiais',false),
('MZ-PE-2009-base-v1','2.1.2.1','Matérias primas',false),
('MZ-PE-2009-base-v1','2.1.2.2','Matérias auxiliares',false),
('MZ-PE-2009-base-v1','2.1.2.3','Materiais',false),
('MZ-PE-2009-base-v1','2.1.2.3.1','Combustíveis e lubrificantes',false),
('MZ-PE-2009-base-v1','2.1.2.3.2','Embalagens comerciais',false),
('MZ-PE-2009-base-v1','2.1.2.3.3','Peças e sobressalentes',false),
('MZ-PE-2009-base-v1','2.1.2.3.9','Materiais diversos',false),
('MZ-PE-2009-base-v1','2.1.7','Devoluções de compras',true),
('MZ-PE-2009-base-v1','2.1.8','Descontos e abatimentos em compras',true),
('MZ-PE-2009-base-v1','2.2','Mercadorias',false),
('MZ-PE-2009-base-v1','2.2.1','Mercadorias em trânsito',true),
('MZ-PE-2009-base-v1','2.2.2','Mercadorias em poder de terceiros',true),
('MZ-PE-2009-base-v1','2.3','Produtos acabados e intermédios',false),
('MZ-PE-2009-base-v1','2.3.1','Produtos acabados em poder de terceiros',false),
('MZ-PE-2009-base-v1','2.4','Subprodutos, desperdícios, resíduos e refugos',false),
('MZ-PE-2009-base-v1','2.4.1','Subprodutos',false),
('MZ-PE-2009-base-v1','2.4.2','Desperdícios, resíduos e refugos',false),
('MZ-PE-2009-base-v1','2.5','Produtos ou serviços em curso',true),
('MZ-PE-2009-base-v1','2.6','Matérias primas, auxiliares e materiais',false),
('MZ-PE-2009-base-v1','2.6.1','Matérias primas',false),
('MZ-PE-2009-base-v1','2.6.2','Matérias auxiliares',false),
('MZ-PE-2009-base-v1','2.6.3','Materiais',false),
('MZ-PE-2009-base-v1','2.6.3.1','Combustíveis e lubrificantes',false),
('MZ-PE-2009-base-v1','2.7','Activos biológicos',false),
('MZ-PE-2009-base-v1','2.8','Regularização de inventários',false),
('MZ-PE-2009-base-v1','2.9','Ajustamentos para o valor realizável líquido',false),
('MZ-PE-2009-base-v1','3','Investimentos de capital',false),
('MZ-PE-2009-base-v1','3.1','Investimentos financeiros',false),
('MZ-PE-2009-base-v1','3.2','Activos tangíveis',false),
('MZ-PE-2009-base-v1','3.2.1','Construções',false),
('MZ-PE-2009-base-v1','3.2.1.1','Edifícios industriais',false),
('MZ-PE-2009-base-v1','3.2.1.2','Edifícios administrativos e comerciais',false),
('MZ-PE-2009-base-v1','3.2.1.3','Edifícios para habitação e outros fins sociais',false),
('MZ-PE-2009-base-v1','3.2.1.6','Vias de comunicação e construções afins',false),
('MZ-PE-2009-base-v1','3.2.2','Equipamento básico',false),
('MZ-PE-2009-base-v1','3.2.3','Mobiliário e equipamento administrativo e social',false),
('MZ-PE-2009-base-v1','3.2.4','Equipamento de transporte',false),
('MZ-PE-2009-base-v1','3.2.5','Taras e vasilhame',false),
('MZ-PE-2009-base-v1','3.2.6','Ferramentas e utensílios',false),
('MZ-PE-2009-base-v1','3.2.9','Outros activos tangíveis',false),
('MZ-PE-2009-base-v1','3.3','Activos intangíveis',false),
('MZ-PE-2009-base-v1','3.3.1','Despesas de desenvolvimento',false),
('MZ-PE-2009-base-v1','3.4','Investimentos em curso',false),
('MZ-PE-2009-base-v1','3.6','Activos tangíveis de investimento',false),
('MZ-PE-2009-base-v1','3.8','Amortizações acumuladas',false),
('MZ-PE-2009-base-v1','3.9','Ajustamentos de investimentos financeiros',false),
('MZ-PE-2009-base-v1','4','Contas a receber, contas a pagar, acréscimos e diferimentos',false),
('MZ-PE-2009-base-v1','4.1','Clientes',false),
('MZ-PE-2009-base-v1','4.1.1','Clientes c/c',true),
('MZ-PE-2009-base-v1','4.1.2','Clientes - títulos a receber',true),
('MZ-PE-2009-base-v1','4.1.8','Clientes de cobrança duvidosa',true),
('MZ-PE-2009-base-v1','4.1.9','Adiantamentos de clientes',true),
('MZ-PE-2009-base-v1','4.2','Fornecedores',false),
('MZ-PE-2009-base-v1','4.2.1','Fornecedores c/c',true),
('MZ-PE-2009-base-v1','4.2.2','Fornecedores - títulos a pagar',true),
('MZ-PE-2009-base-v1','4.2.9','Adiantamentos a fornecedores',true),
('MZ-PE-2009-base-v1','4.3','Empréstimos obtidos',false),
('MZ-PE-2009-base-v1','4.4','Estado',false),
('MZ-PE-2009-base-v1','4.4.1','Imposto sobre o rendimento',false),
('MZ-PE-2009-base-v1','4.4.1.1','Estimativa de imposto',false),
('MZ-PE-2009-base-v1','4.4.1.2','Pagamentos por conta',false),
('MZ-PE-2009-base-v1','4.4.1.3','Pagamento especial por conta',false),
('MZ-PE-2009-base-v1','4.4.2','Impostos retidos na fonte',false),
('MZ-PE-2009-base-v1','4.4.2.1','Rendimentos de trabalho dependente',false),
('MZ-PE-2009-base-v1','4.4.2.2','Rendimentos profissionais',false),
('MZ-PE-2009-base-v1','4.4.2.3','Rendimentos de capitais',false),
('MZ-PE-2009-base-v1','4.4.2.4','Rendimentos prediais',false),
('MZ-PE-2009-base-v1','4.4.2.5','Outros rendimentos',false),
('MZ-PE-2009-base-v1','4.4.3','Imposto sobre o valor acrescentado',false),
('MZ-PE-2009-base-v1','4.4.3.1','IVA suportado',false),
('MZ-PE-2009-base-v1','4.4.3.1.1','Inventários',true),
('MZ-PE-2009-base-v1','4.4.3.1.2','Activos tangíveis e intangíveis',true),
('MZ-PE-2009-base-v1','4.4.3.1.3','Outros bens e serviços',true),
('MZ-PE-2009-base-v1','4.4.3.2','IVA dedutível',false),
('MZ-PE-2009-base-v1','4.4.3.2.1','Inventários',true),
('MZ-PE-2009-base-v1','4.4.3.2.2','Activos tangíveis e intangíveis',true),
('MZ-PE-2009-base-v1','4.4.3.2.3','Outros bens e serviços',true),
('MZ-PE-2009-base-v1','4.4.3.3','IVA liquidado',false),
('MZ-PE-2009-base-v1','4.4.3.3.1','Operações gerais',true),
('MZ-PE-2009-base-v1','4.4.3.3.2','Autoconsumos e operações gratuitas',true),
('MZ-PE-2009-base-v1','4.4.3.3.3','Operações especiais',true),
('MZ-PE-2009-base-v1','4.4.3.4','IVA regularizações',false),
('MZ-PE-2009-base-v1','4.4.3.4.1','Mensais a favor do sujeito passivo',true),
('MZ-PE-2009-base-v1','4.4.3.4.2','Mensais a favor do Estado',true),
('MZ-PE-2009-base-v1','4.4.3.4.3','Anuais por cálculo do pro rata definitivo',true),
('MZ-PE-2009-base-v1','4.4.3.5','IVA apuramento',true),
('MZ-PE-2009-base-v1','4.4.3.6','IVA liquidações oficiosas',true),
('MZ-PE-2009-base-v1','4.4.3.7','IVA a pagar',true),
('MZ-PE-2009-base-v1','4.4.3.8','IVA a recuperar',true),
('MZ-PE-2009-base-v1','4.4.3.9','IVA reembolsos pedidos',true),
('MZ-PE-2009-base-v1','4.4.4','Restantes impostos',false),
('MZ-PE-2009-base-v1','4.4.4.1','Imposto de selo',false),
('MZ-PE-2009-base-v1','4.4.4.2','Impostos autárquicos',false),
('MZ-PE-2009-base-v1','4.4.5','Rectificações de impostos, contribuições e outros tributos',false),
('MZ-PE-2009-base-v1','4.4.9','Contribuições para o INSS',false),
('MZ-PE-2009-base-v1','4.5','Outros devedores',false),
('MZ-PE-2009-base-v1','4.6','Outros credores',false),
('MZ-PE-2009-base-v1','4.7','Ajustamentos de contas a receber',false),
('MZ-PE-2009-base-v1','4.8','Provisões',false),
('MZ-PE-2009-base-v1','4.9','Acréscimos e diferimentos',false),
('MZ-PE-2009-base-v1','4.9.1','Acréscimos de gastos',false),
('MZ-PE-2009-base-v1','4.9.1.1','Juros a pagar',false),
('MZ-PE-2009-base-v1','4.9.1.2','Remunerações a pagar',false),
('MZ-PE-2009-base-v1','4.9.1.9','Outros acréscimos de gastos',false),
('MZ-PE-2009-base-v1','4.9.2','Rendimentos diferidos',false),
('MZ-PE-2009-base-v1','4.9.2.3','Réditos de contratos de construção',false),
('MZ-PE-2009-base-v1','4.9.2.4','Subsídios para investimentos',false),
('MZ-PE-2009-base-v1','4.9.2.9','Outros rendimentos diferidos',false),
('MZ-PE-2009-base-v1','4.9.3','Acréscimos de rendimentos',false),
('MZ-PE-2009-base-v1','4.9.3.1','Juros a receber',false),
('MZ-PE-2009-base-v1','4.9.3.3','Réditos de contratos de construção',false),
('MZ-PE-2009-base-v1','4.9.3.9','Outros acréscimos de rendimentos',false),
('MZ-PE-2009-base-v1','4.9.4','Gastos diferidos',false),
('MZ-PE-2009-base-v1','5','Capital próprio',false),
('MZ-PE-2009-base-v1','5.1','Capital',true),
('MZ-PE-2009-base-v1','5.2','Acções ou quotas próprias',false),
('MZ-PE-2009-base-v1','5.3','Prestações suplementares',false),
('MZ-PE-2009-base-v1','5.4','Prémios de emissão de acções ou quotas',false),
('MZ-PE-2009-base-v1','5.5','Reservas',false),
('MZ-PE-2009-base-v1','5.6','Excedentes de revalorização de activos tangíveis e intangíveis',false),
('MZ-PE-2009-base-v1','5.8','Outras variações no capital próprio',false),
('MZ-PE-2009-base-v1','5.9','Resultados transitados',false),
('MZ-PE-2009-base-v1','6','Gastos e perdas',false),
('MZ-PE-2009-base-v1','6.1','Custo dos inventários',false),
('MZ-PE-2009-base-v1','6.2','Gastos com o pessoal',false),
('MZ-PE-2009-base-v1','6.3','Fornecimentos e serviços de terceiros',false),
('MZ-PE-2009-base-v1','6.4','Ajustamentos do período',false),
('MZ-PE-2009-base-v1','6.5','Amortizações do período',false),
('MZ-PE-2009-base-v1','6.6','Provisões do período',false),
('MZ-PE-2009-base-v1','6.8','Outros gastos e perdas operacionais',false),
('MZ-PE-2009-base-v1','6.9','Gastos e perdas financeiros',false),
('MZ-PE-2009-base-v1','7','Rendimentos e ganhos',false),
('MZ-PE-2009-base-v1','7.1','Vendas',false),
('MZ-PE-2009-base-v1','7.1.1','Mercadorias',true),
('MZ-PE-2009-base-v1','7.1.2','Produtos acabados',true),
('MZ-PE-2009-base-v1','7.2','Prestação de serviços',true),
('MZ-PE-2009-base-v1','7.3','Investimentos realizados pela própria empresa',false),
('MZ-PE-2009-base-v1','7.4','Reversões do período',false),
('MZ-PE-2009-base-v1','7.5','Rendimentos suplementares',false),
('MZ-PE-2009-base-v1','7.6','Outros rendimentos e ganhos operacionais',false),
('MZ-PE-2009-base-v1','7.8','Rendimentos e ganhos financeiros',false),
('MZ-PE-2009-base-v1','8','Resultados',false),
('MZ-PE-2009-base-v1','8.1','Resultados operacionais',true),
('MZ-PE-2009-base-v1','8.2','Resultados financeiros',true),
('MZ-PE-2009-base-v1','8.3','Resultados correntes',true),
('MZ-PE-2009-base-v1','8.5','Imposto sobre o rendimento',true),
('MZ-PE-2009-base-v1','8.8','Resultado líquido do período',true),
('MZ-PE-2009-base-v1','8.9','Dividendos antecipados',true);
create table public.pronto_accounting_plans(
 business_id uuid primary key references public.pronto_businesses(id) on delete restrict,template_version text not null check(template_version='MZ-PE-2009-base-v1'),regime text not null check(regime='PGC-PE'),created_by uuid not null references auth.users(id),created_at timestamptz not null default now()
);
create table public.pronto_gl_accounts(
 business_id uuid not null references public.pronto_accounting_plans(business_id) on delete restrict,
 code text not null check(code~'^[1-8](\.[0-9]{1,5}){0,6}$'),name text not null check(length(btrim(name)) between 2 and 250),
 parent_code text generated always as (case when strpos(code,'.')=0 then null else regexp_replace(code,'\.[^.]+$','') end) stored,
 official boolean not null,postable boolean not null,active boolean not null default true,
 created_at timestamptz not null default now(),primary key(business_id,code),
 foreign key(business_id,parent_code) references public.pronto_gl_accounts(business_id,code) on delete restrict,
 check(position('.' in code)>0 or not postable)
);
alter table public.pronto_accounting_plans enable row level security;
alter table public.pronto_gl_accounts enable row level security;
revoke all on public.pronto_accounting_plans,public.pronto_gl_accounts from public,anon,authenticated,service_role;
grant select on public.pronto_accounting_plans,public.pronto_gl_accounts to authenticated;
create policy accounting_plan_read on public.pronto_accounting_plans for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create policy gl_accounts_read on public.pronto_gl_accounts for select to authenticated using ((select auth.uid()) is not null and pronto_private.member_role(business_id)='owner');
create function pronto_private.init_pgc(p_business uuid,p_regime text) returns jsonb language plpgsql security definer set search_path='' as $$
declare inserted int;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'pgc_access_denied';end if;
 if p_regime is distinct from 'PGC-PE' then raise exception 'pgc_regime_unavailable';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':pgc',0));
 insert into public.pronto_accounting_plans(business_id,template_version,regime,created_by) values(p_business,'MZ-PE-2009-base-v1',p_regime,auth.uid()) on conflict(business_id) do nothing;
 insert into public.pronto_gl_accounts(business_id,code,name,official,postable) select p_business,code,name,true,postable from public.pronto_pgc_templates where template_version='MZ-PE-2009-base-v1' on conflict(business_id,code) do nothing;
 get diagnostics inserted=row_count;
 if inserted>0 then insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.pgc.initialize',jsonb_build_object('regime',p_regime,'count',inserted));end if;
 return jsonb_build_object('inserted',inserted,'total',(select count(*) from public.pronto_gl_accounts where business_id=p_business));
end $$;
revoke all on function pronto_private.init_pgc(uuid,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.init_pgc(uuid,text) to authenticated;
create function public.pronto_pgc_initialize(p_business uuid,p_regime text) returns jsonb language sql security invoker set search_path='' as $$select pronto_private.init_pgc(p_business,p_regime)$$;
revoke all on function public.pronto_pgc_initialize(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_pgc_initialize(uuid,text) to authenticated;
create function pronto_private.add_gl_subaccount(p_business uuid,p_parent text,p_name text) returns text language plpgsql security definer set search_path='' as $$
declare parent public.pronto_gl_accounts%rowtype;n int;newcode text;
begin
 if auth.uid() is null or coalesce(pronto_private.member_role(p_business),'')<>'owner' then raise exception 'pgc_access_denied';end if;
 if p_name is null or length(btrim(p_name)) not between 2 and 250 then raise exception 'pgc_name_invalid';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_business::text||':pgc',0));
 select * into parent from public.pronto_gl_accounts where business_id=p_business and code=p_parent and active;
 if not found or not parent.official or position('.' in p_parent)=0 or array_length(string_to_array(p_parent,'.'),1)>=7 then raise exception 'pgc_parent_invalid';end if;
 select coalesce(max(split_part(code,'.',array_length(string_to_array(p_parent,'.'),1)+1)::int),90000)+1 into n from public.pronto_gl_accounts where business_id=p_business and parent_code=p_parent and not official;
 if n>99999 then raise exception 'pgc_subaccount_limit';end if;
 newcode:=p_parent||'.'||n::text;
 insert into public.pronto_gl_accounts(business_id,code,name,official,postable) values(p_business,newcode,btrim(p_name),false,true);
 insert into public.pronto_audit_events(business_id,actor_id,event,payload) values(p_business,auth.uid(),'record.pgc.subaccount',jsonb_build_object('code',newcode,'parent_code',p_parent));
 return newcode;
end $$;
revoke all on function pronto_private.add_gl_subaccount(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function pronto_private.add_gl_subaccount(uuid,text,text) to authenticated;
create function public.pronto_pgc_subaccount(p_business uuid,p_parent text,p_name text) returns text language sql security invoker set search_path='' as $$select pronto_private.add_gl_subaccount(p_business,p_parent,p_name)$$;
revoke all on function public.pronto_pgc_subaccount(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.pronto_pgc_subaccount(uuid,text,text) to authenticated;
create function pronto_private.guard_gl_accounts() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op in ('DELETE','TRUNCATE') then raise exception 'pgc_account_immutable';end if;
 if old.business_id is distinct from new.business_id or old.code is distinct from new.code or old.name is distinct from new.name or old.official is distinct from new.official or old.postable is distinct from new.postable or old.created_at is distinct from new.created_at then raise exception 'pgc_account_immutable';end if;
 return new;
end $$;
revoke all on function pronto_private.guard_gl_accounts() from public,anon,authenticated,service_role;
create trigger gl_account_guard before update or delete on public.pronto_gl_accounts for each row execute function pronto_private.guard_gl_accounts();
create trigger gl_account_no_truncate before truncate on public.pronto_gl_accounts for each statement execute function pronto_private.guard_gl_accounts();
comment on table public.pronto_pgc_templates is 'Verified initial PGC-PE subset; remaining detailed official codes and PGC-NIRF must be imported and reviewed before accounting release.';
