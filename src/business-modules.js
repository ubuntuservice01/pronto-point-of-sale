export const BUSINESS_MODULES = [
 {id:'restaurant',label:'Restauração',views:['restaurant','kitchen','counter'],description:'Mesas e comandas, Cozinha e Pedidos do balcão'},
 {id:'purchases',label:'Compras e fornecedores',views:['suppliers','purchases','shopping_list'],description:'Fornecedores, Compras e Lista de compras'},
 {id:'credit',label:'Clientes e dívidas',views:['customers','debts'],description:'Clientes e Gestão de dívidas'},
 {id:'expenses',label:'Despesas',views:['expenses'],description:'Registo e consulta de despesas'},
 {id:'stock_movements',label:'Movimentos de stock',views:['transfers','restock','stock_usage'],description:'Transferências, Reposição de stock, Perdas e ofertas'}
];

export const BUSINESS_MODULE_PRESETS = [
 {id:'restaurant',label:'Restaurante e bar',modules:['restaurant','purchases','expenses','stock_movements']},
 {id:'grocery',label:'Mercearia',modules:['purchases','credit','expenses','stock_movements']},
 {id:'general',label:'Comércio geral',modules:['purchases','credit','expenses']}
];

export function showBusinessMenuItem(view,enabledModules){
 return enabledModules == null || !BUSINESS_MODULES.some(module=>module.views.includes(view)&&!enabledModules.includes(module.id));
}

export function normalizeBusinessModules(value){
 if(!Array.isArray(value)||value.some(id=>!BUSINESS_MODULES.some(module=>module.id===id))){
  throw Error('business_modules_invalid');
 }
 return BUSINESS_MODULES.map(module=>module.id).filter(id=>value.includes(id));
}
