import {showBusinessMenuItem} from './business-modules.js';

export const SHOP_NAVIGATION_ROLES = [
 ['owner','Proprietário'],['manager','Gerente'],['cashier','Caixa / Vendedor'],['stock','Stock'],['finance','Financeiro']
];

const viewRoles = {
 training:SHOP_NAVIGATION_ROLES.map(([role])=>role),
 sell:['owner','manager','cashier'],
 products:['owner','manager','stock'],
 cash:['owner','manager','cashier'],
 shift_handover:['owner','manager','cashier'],
 history:['owner','manager','cashier','finance'],
 customers:['owner','manager','cashier','finance'],
 debts:['owner','manager','cashier','finance'],
 suppliers:['owner','manager','stock','finance'],
 purchases:['owner','manager','stock','finance'],
 expenses:['owner','manager','finance'],
 held:['owner','manager','cashier'],
 returns:['owner','manager'],
 pharmacy:['owner','manager','cashier'],
 trace:['owner','manager','stock','finance'],
 inventory:['owner','manager','stock','finance'],
 stock_check:['owner','manager','stock','finance'],
 alerts:['owner','manager','stock','finance'],
 shopping_list:['owner','manager','stock','finance'],
 reports:['owner','manager','cashier','finance'],
 counter_summary:['owner'],
 operations:['owner','manager'],
 assistant:['owner','manager','finance','stock'],
 branding:['owner'],
 tax_authority:['owner','manager','finance'],
 settings:['owner'],
 team:['owner'],
 audit:['owner'],
 branches:['owner'],
 transfers:['owner','manager','stock','finance'],
 restock:['owner','manager','stock','cashier'],
 stock_usage:['owner','manager','cashier'],
 restaurant:['owner','manager','cashier'],
 kitchen:['owner','manager','cashier'],
 counter:['owner','manager','cashier'],
};
const menuItems = [
 ['operations','Painel de operações'],
 ['sell','Vender'],
 ['products','Produtos e stock'],
 ['cash','Caixa'],
 ['history','Vendas recentes'],
 ['customers','Clientes'],
 ['debts','Gestão de dívidas'],
 ['suppliers','Fornecedores'],
 ['purchases','Compras'],
 ['expenses','Despesas'],
 ['held','Vendas em espera'],
 ['returns','Devoluções'],
 ['pharmacy','Receitas médicas'],
 ['trace','Rastreabilidade'],
 ['inventory','Inventário'],
 ['stock_check','Conferência física'],
 ['alerts','Alertas'],
 ['shopping_list','Lista de compras'],
 ['reports','Relatórios'],
 ['assistant','Pronto AI'],
 ['training','Treinamento'],
 ['team','Colaboradores'],
 ['settings','Definições'],
 ['tax_authority','Autoridade Tributária'],
 ['audit','Auditoria'],
 ['branches','Filiais'],
 ['transfers','Transferências'],
 ['restock','Reposição de stock'],
 ['stock_usage','Perdas e ofertas'],
 ['restaurant','Mesas e pedidos'],
 ['kitchen','Cozinha'],
 ['counter','Pedidos do balcão'],
];

const pharmacyViews=['pharmacy','trace'];
const restaurantViews=['restaurant','kitchen','counter'];
// The simulator opens over the current view and is never a saved start page.
const settingsViews=['training','team','settings','audit','branches','operations','tax_authority'];
const validShopRole=role=>SHOP_NAVIGATION_ROLES.some(([id])=>id===role);

export function canOpenShopView(view,role,businessType){
 if(pharmacyViews.includes(view)&&businessType!=='pharmacy')return false;
 if(restaurantViews.includes(view)&&businessType!=='restaurant')return false;
 return Object.hasOwn(viewRoles,view)&&viewRoles[view].includes(role);
}

export function shopNavigation(role,businessType,enabledModules){
 return menuItems.filter(([view])=>canOpenShopView(view,role,businessType)&&showBusinessMenuItem(view,enabledModules));
}

export function defaultShopView(role){
 if(role==='stock')return 'products';
 return canOpenShopView('sell',role)?'sell':'history';
}

// Resolve the point of sale for both login and explicit navigation.
// A saved shortcut cannot grant access to a different sector.
export function shopDestination(view,grant,enabledModules){
 if(!canOpenShopView(view,grant.role,grant.businessType)||!showBusinessMenuItem(view,enabledModules))return null;
 if(view==='sell'&&grant.businessType==='restaurant'&&showBusinessMenuItem('restaurant',enabledModules))return 'restaurant';
 return view;
}

export function shopStartView(grant,preferences,enabledModules){
 const start=preferences?.find(row=>row.role===grant.role)?.startView;
 const selected=start&&shopNavigationChoices(grant.role,grant.businessType).some(([view])=>view===start)
  ?shopDestination(start,grant,enabledModules):null;
 return selected||shopDestination(defaultShopView(grant.role),grant,enabledModules);
}

export function shopNavigationChoices(role,businessType,{shortcuts=false}={}){
 return shopNavigation(role,businessType).filter(([view])=>
  !settingsViews.includes(view)&&(!shortcuts||view!=='sell'));
}

export function normalizeRoleNavigation(row){
 if(!validShopRole(row?.role)||!Array.isArray(row.shortcut_views)||row.shortcut_views.length>3){
  throw Error('shop_navigation_invalid');
 }
 const validView=view=>menuItems.some(([id])=>id===view)&&!settingsViews.includes(view);
 if((row.start_view!==null&&!validView(row.start_view))||
   row.shortcut_views.some(view=>view==='sell'||!validView(view))){
  throw Error('shop_navigation_invalid');
 }
 return {role:row.role,startView:row.start_view,shortcutViews:[...new Set(row.shortcut_views)]};
}

/* Presentation only: group the already authorised navigation items. */
const navigationGroups = [
 ['Operações',['operations','sell','cash','history','held','returns']],
 ['Clientes e atendimento',['customers','debts']],
 ['Restauração',['restaurant','counter','kitchen']],
 ['Farmácia',['pharmacy','trace']],
 ['Produtos e stock',['products','inventory','stock_check','transfers','restock','stock_usage','alerts']],
 ['Compras e finanças',['suppliers','purchases','shopping_list','expenses','reports']],
 ['Administração',['team','branches','settings','audit','assistant','tax_authority']],
 ['Aprendizagem',['training']]
];
export function groupShopNavigation(items){
 const remaining=new Map(items);
 const groups=navigationGroups.map(([label,keys])=>[label,keys.flatMap(key=>{
  if(!remaining.has(key))return [];
  const item=[key,remaining.get(key)];remaining.delete(key);return [item];
 })]).filter(([,entries])=>entries.length);
 if(remaining.size)groups.push(['Outras funcionalidades',[...remaining]]);
 return groups;
}
