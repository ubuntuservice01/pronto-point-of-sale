export function createShopRouteHistory(limit=30){
 let routes=[],position=-1;
 const destination=(step,allowed)=>{
  for(let index=position+step;index>=0&&index<routes.length;index+=step){
   if(allowed(routes[index]))return index;
  }
  return -1;
 };
 return {
  record(view,section){
   const route={view,section:view==='settings'?section:null};
   const current=routes[position];
   if(current?.view===route.view&&current.section===route.section)return;
   routes=[...routes.slice(0,position+1),route].slice(-limit);
   position=routes.length-1;
  },
  canMove(step,allowed){return destination(step,allowed)!==-1;},
  move(step,allowed){
   const index=destination(step,allowed);
   if(index===-1)return null;
   position=index;
   return routes[position];
  },
  clear(){routes=[];position=-1;}
 };
}
