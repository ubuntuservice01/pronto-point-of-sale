// A single ready order is one persistent alert, even with several ready lines.
// The server-derived delivery/cancellation state removes it on the next read.
export const restaurantReadyOrders=queue=>(queue?.orders||[]).filter(order=>
 ['accepted','partially_accepted'].includes(order.status)&&order.items?.some(item=>item.service_status==='ready'));
export const restaurantReadyOrderCount=queue=>restaurantReadyOrders(queue).length;
export const restaurantOrderNoticeCount=queue=>(queue?.pending_count||0)+restaurantReadyOrderCount(queue);
