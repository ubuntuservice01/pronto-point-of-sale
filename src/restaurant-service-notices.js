// A single ready order is one persistent alert, even with several ready lines.
// The server-derived delivery/cancellation state removes it on the next read.
export const restaurantReadyOrders=queue=>(queue?.orders||[]).filter(order=>
 ['accepted','partially_accepted'].includes(order.status)&&order.items?.some(item=>item.service_status==='ready'));
export const restaurantReadyOrderCount=queue=>restaurantReadyOrders(queue).length;
export const restaurantOrderNoticeCount=queue=>(queue?.pending_count||0)+restaurantReadyOrderCount(queue);

export const restaurantServiceKindLabels=Object.freeze({waiter:'Chamar empregado',cutlery:'Pedir talheres',napkins:'Pedir guardanapos',assistance:'Pedir ajuda',bill:'Pedido de conta'});
export const restaurantServiceNoticeCount=queue=>Number.isSafeInteger(queue?.total_count)&&queue.total_count>=0?queue.total_count:0;
export const restaurantServiceActiveRequests=queue=>(queue?.requests||[]).filter(row=>['pending','acknowledged'].includes(row.status));
