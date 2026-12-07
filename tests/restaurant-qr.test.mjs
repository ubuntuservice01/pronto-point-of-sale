import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {restaurantQrUrl,RESTAURANT_QR_PUBLIC_ORIGIN} from '../src/restaurant-qr.js';
import {renderRestaurantGuestAdmin,renderRestaurantGuestBadge} from '../src/restaurant-guest-admin-ui.js';

const slug='ac7ed418-33d4-470f-bd7b-17175b7b3c77';
const table={table_id:'f0761224-4636-4071-b2de-b7ef1cae4387',table_name:'Mesa 1',slug,active:true,revision:1};
const pending={id:'99206d8f-5fa0-4c23-9dcf-4c8854bda4ce',table_id:table.table_id,table_name:table.table_name,reference:'A1B2C3',status:'pending',created_at:'2026-12-07T10:00:00Z',expires_at:'2026-12-07T10:05:00Z',revision:0,device:'Safari · iOS'};

test('Permanent QR contains only the public table slug on a stable HTTPS origin',()=>{
 assert.equal(restaurantQrUrl(slug.toUpperCase()),RESTAURANT_QR_PUBLIC_ORIGIN+'/mesa/index.html?mesa='+slug);
 assert.equal(restaurantQrUrl(slug,'https://restaurante.ubuntuservice.digital'),
  'https://restaurante.ubuntuservice.digital/mesa/index.html?mesa='+slug);
 for(const invalid of ['',slug+'?secret=a','javascript:alert(1)',null])assert.throws(()=>restaurantQrUrl(invalid),/restaurant_qr_invalid/);
 for(const origin of ['http://pronto-pos-ubuntu.lovable.app','https://localhost','https://localhost.','https://127.0.0.1','https://127.0.0.1.','https://192.168.1.1','https://[::1]','https://caixa.local','https://example.com','https://restaurante.test','https://user:pass@pronto-pos-ubuntu.lovable.app','https://pronto-pos-ubuntu.lovable.app/?access_token=secret','https://pronto-pos-ubuntu.lovable.app/#secret','https://pronto-pos-ubuntu.lovable.app/admin','https://pronto-pos-ubuntu.lovable.app:5173'])
  assert.throws(()=>restaurantQrUrl(slug,origin),/restaurant_qr_origin_invalid/,origin);
});

test('Generated QR points directly to a shipped guest HTML file without directory-index routing',()=>{
 const pathname=new URL(restaurantQrUrl(slug)).pathname;
 const document=readFileSync(new URL('../public'+pathname,import.meta.url),'utf8');
 assert.match(document,/id="guest-access"/);
 assert.match(document,/<script type="module" src="\/src\/restaurant-guest\.js"><\/script>/);
});

test('Counter controls require a physical confirmation for each pending session',()=>{
 const html=renderRestaurantGuestAdmin({role:'cashier',premiumActive:true,queue:{sessions:[pending]},qr:{tables:[table]}});
 assert.match(html,/data-guest-form="decide"/);
 assert.match(html,/name="confirmed" required/);
 assert.match(html,/name="session_id" value="99206d8f-5fa0-4c23-9dcf-4c8854bda4ce"/);
 assert.match(html,/name="revision" value="0"/);
 assert.match(html,/name="decision" value="approve"/);
 assert.match(html,/name="decision" value="reject" formnovalidate/);
 assert.match(html,/A1B2C3/);
 assert.match(html,/ainda não ocupa a mesa/);
 assert.match(html,/data-guest-action="png"/);
 assert.doesNotMatch(html,/data-guest-action="(?:ensure|disable|enable|rotate)"/);
 assert.match(renderRestaurantGuestBadge({sessions:[pending,{...pending,status:'authorized'}]}),/>1<\/span>/);
});

test('Premium suspension removes approvals but retains session revocation controls',()=>{
 const html=renderRestaurantGuestAdmin({role:'owner',premiumActive:false,queue:{sessions:[pending,{...pending,id:'authorized',status:'authorized'}]},qr:{tables:[table]}});
 assert.doesNotMatch(html,/name="decision" value="approve"/);
 assert.match(html,/name="decision" value="revoke"/);
 assert.match(html,/name="decision" value="reject"/);
 assert.match(html,/data-guest-action="ensure" disabled/);
 assert.match(html,/data-guest-action="disable" data-table-id="f0761224-4636-4071-b2de-b7ef1cae4387">/);
 assert.match(html,/data-guest-action="rotate" data-table-id="f0761224-4636-4071-b2de-b7ef1cae4387" disabled/);
 assert.match(html,/Novas autorizações indisponíveis/);
 for(const role of ['comanda','kitchen','staff','',null])assert.equal(renderRestaurantGuestAdmin({role,premiumActive:true,queue:{sessions:[pending]},qr:{tables:[table]}}),'');
});

test('QR printing excludes inactive codes and escapes all restaurant and device labels',()=>{
 const hostile='<img src=x onerror="alert(1)">';
 const html=renderRestaurantGuestAdmin({role:'owner',premiumActive:true,queue:{sessions:[{...pending,table_name:hostile,device:hostile,reference:hostile}]},
  qr:{business_name:hostile,branch_name:hostile,tables:[{...table,table_name:hostile,active:false},{...table,table_id:'uncreated',slug:null,active:false}]}});
 assert.doesNotMatch(html,/<img|<script/);
 assert.match(html,/&lt;img/);
 assert.match(html,/data-guest-action="png" data-table-id="f0761224-4636-4071-b2de-b7ef1cae4387" disabled/);
 assert.match(html,/data-guest-action="print-all" disabled/);
 assert.match(html,/data-guest-action="enable"/);
 assert.match(html,/data-guest-action="ensure" data-table-id="uncreated"/);
 assert.doesNotMatch(html,/<a href=/);
});
