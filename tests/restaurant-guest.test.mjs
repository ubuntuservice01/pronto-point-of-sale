import test from 'node:test';
import assert from 'node:assert/strict';
import {createRestaurantGuestClient,createGuestSecret,guestDeviceLabel,tableSlug,guestErrorMessage} from '../src/restaurant-guest.js';

const slug='11111111-1111-4111-8111-111111111111';
const otherSlug='22222222-2222-4222-8222-222222222222';
const sessionId='33333333-3333-4333-8333-333333333333';
const pending={id:sessionId,reference:'A19BE2',status:'pending',expires_at:'2026-12-07T18:05:00Z',credential_rotated:false,digital_enabled:false,can_claim:false};
function storage(){const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),values};}
function response(value,status=200){return {ok:status>=200&&status<300,status,json:async()=>value};}
function fixture(handler){
 const saved=storage(),calls=[];
 const client=createRestaurantGuestClient({storage:saved,deviceLabel:'Android · Chrome',fetchImpl:async(url,options)=>{const call={url,options,payload:JSON.parse(options.body)};calls.push(call);return handler(call,calls.length);}});
 return {saved,calls,client};
}

test('table slug accepts one opaque UUID and rejects ambiguous or executable links',()=>{
 assert.equal(tableSlug('?mesa='+slug),slug);
 for(const search of ['?mesa=abc','?menu='+slug,'?mesa='+slug+'&mesa='+otherSlug,'?mesa=javascript:alert(1)','?mesa=../../private'])assert.equal(tableSlug(search),null);
});

test('guest credentials use 256 random bits and limited browser labels contain no raw user agent',()=>{
 const first=createGuestSecret(),second=createGuestSecret();assert.match(first,/^[a-f0-9]{64}$/);assert.notEqual(first,second);
 assert.throws(()=>createGuestSecret({}),/crypto_unavailable/);
 assert.equal(guestDeviceLabel('Mozilla/5.0 (Linux; Android 13; secret-device-id) Chrome/123.0.0.0 Mobile Safari/537.36'),'Android · Chrome');
 assert.equal(guestDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1'),'iOS · Safari');
 assert.equal(guestDeviceLabel('<script>private contact</script>'),'Navegador');
});

test('public table lookup never creates a session, sends no token and uses private-safe transport',async()=>{
 const {client,calls,saved}=fixture(()=>response({table_name:'Mesa 1',business_name:'Restaurante',available:true,menu:{items:[]}}));
 assert.equal((await client.table(slug)).table_name,'Mesa 1');assert.equal(saved.values.size,0);assert.equal(client.hasSession(slug),false);
 assert.match(calls[0].url,/pronto_public_restaurant_table$/);assert.deepEqual(calls[0].payload,{p_slug:slug});
 assert.equal(calls[0].options.method,'POST');assert.equal(calls[0].options.cache,'no-store');assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.referrerPolicy,'no-referrer');
});

test('request response loss retries the same persisted credential and reload does not request again',async()=>{
 const {client,calls}=fixture((_call,n)=>{if(n===1)throw Error('network lost');return response(pending);});
 await assert.rejects(client.request(slug));assert.equal(client.hasSession(slug),true);
 assert.deepEqual(await client.request(slug),pending);assert.equal(calls[0].payload.p_secret,calls[1].payload.p_secret);
 await client.resume(slug);assert.equal(calls[2].payload.p_action,'status');assert.equal(calls[2].payload.p_secret,calls[0].payload.p_secret);
 assert.equal(calls[1].payload.p_device,'Android · Chrome');assert.equal(calls[2].payload.p_device,'');
 for(const call of calls)assert.ok(!call.url.includes(call.payload.p_secret));
});

test('another table and another browser session never reuse a credential',async()=>{
 const {client,calls}=fixture(()=>response(pending));await client.request(slug);await client.request(otherSlug);
 assert.notEqual(calls[0].payload.p_secret,calls[1].payload.p_secret);
 const second=fixture(()=>response(pending));await second.client.request(slug);assert.notEqual(second.calls[0].payload.p_secret,calls[0].payload.p_secret);
});

test('storage failure prevents a request that could not be recovered',async()=>{
 let networkCalls=0;
 const client=createRestaurantGuestClient({storage:{getItem:()=>null,setItem:()=>{throw Error('disabled');}},fetchImpl:async()=>{networkCalls++;return response(pending);}});
 await assert.rejects(client.request(slug),/storage_unavailable/);assert.equal(networkCalls,0);
});

test('approval rotates the credential, discards the old token and hides unexpected private fields',async()=>{
 let approved=false;const authorized={...pending,status:'authorized',can_claim:true};
 const {client,calls,saved}=fixture(call=>response(call.payload.p_action==='claim'?{...authorized,credential_rotated:true,digital_enabled:true,can_claim:false,private_account:'must not escape'}:approved?authorized:pending));
 await client.request(slug);approved=true;const result=await client.resume(slug);
 assert.equal(result.status,'authorized');assert.equal(result.credential_rotated,true);assert.equal(result.private_account,undefined);
 const claim=calls.find(call=>call.payload.p_action==='claim');assert.notEqual(claim.payload.p_new_secret,claim.payload.p_secret);
 assert.equal(JSON.parse([...saved.values.values()][0]).secret,claim.payload.p_new_secret);assert.ok(![...saved.values.values()][0].includes(claim.payload.p_secret));
});

test('lost rotation response is recovered with the new credential before the old one is used',async()=>{
 let credential=null,rotated=null,approved=false,lose=true;
 const authorized={...pending,status:'authorized',credential_rotated:true,digital_enabled:true};
 const {client,calls,saved}=fixture(call=>{
  const p=call.payload;
  if(p.p_action==='request'){credential=p.p_secret;return response(pending);}
  if(p.p_action==='claim'){rotated=p.p_new_secret;if(lose){lose=false;throw Error('lost claim response');}return response(authorized);}
  if(p.p_secret===rotated)return response(authorized);
  if(rotated)return response(null);
  return response(approved?{...authorized,credential_rotated:false,digital_enabled:false,can_claim:true}:pending);
 });
 await client.request(slug);approved=true;await assert.rejects(client.resume(slug));
 const staged=JSON.parse([...saved.values.values()][0]);assert.equal(staged.secret,credential);assert.equal(staged.claimSecret,rotated);
 const start=calls.length;assert.equal((await client.resume(slug)).credential_rotated,true);assert.equal(calls.length,start+1);assert.equal(calls.at(-1).payload.p_secret,rotated);
 assert.deepEqual(JSON.parse([...saved.values.values()][0]),{version:1,secret:rotated});
});

test('uncommitted rotation can be retried using the same staged replacement',async()=>{
 let stage=null,attempt=0;
 const authorized={...pending,status:'authorized',credential_rotated:false,can_claim:true};
 const {client,calls}=fixture(call=>{
  const p=call.payload;if(p.p_action==='request')return response(pending);
  if(p.p_action==='claim'){attempt++;if(attempt===1){stage=p.p_new_secret;throw Error('request never reached server');}assert.equal(p.p_new_secret,stage);return response({...authorized,credential_rotated:true,digital_enabled:true,can_claim:false});}
  return response(p.p_secret===stage?null:authorized);
 });
 await client.request(slug);await assert.rejects(client.resume(slug));assert.equal((await client.resume(slug)).credential_rotated,true);
 assert.equal(calls.filter(call=>call.payload.p_action==='claim').length,2);
});

test('Premium expiry allows own status but does not rotate or request automatically',async()=>{
 const {client,calls}=fixture(call=>response(call.payload.p_action==='request'?pending:{...pending,status:'authorized',digital_enabled:false}));
 await client.request(slug);const result=await client.resume(slug);assert.equal(result.status,'authorized');assert.equal(result.digital_enabled,false);assert.equal(calls.length,2);
 assert.equal(calls[1].payload.p_action,'status');
});

test('revocation or licence suspension racing credential exchange preserves the authoritative blocked state',async()=>{
 let suspended=false;
 const suspendedCase=fixture(call=>{
  if(call.payload.p_action==='request')return response(pending);
  if(call.payload.p_action==='claim'){suspended=true;return response({message:'restaurant_premium_required'},403);}
  return response({...pending,status:'authorized',can_claim:!suspended});
 });
 await suspendedCase.client.request(slug);
 const status=await suspendedCase.client.resume(slug);assert.equal(status.status,'authorized');assert.equal(status.can_claim,false);assert.equal(status.digital_enabled,false);
 const revokedCase=fixture(call=>response(call.payload.p_action==='request'?pending:call.payload.p_action==='claim'?{...pending,status:'revoked'}:{...pending,status:'authorized',can_claim:true}));
 await revokedCase.client.request(slug);assert.equal((await revokedCase.client.resume(slug)).status,'revoked');
});

test('terminal states remain terminal until an explicit new request and leave uses only own credential',async()=>{
 const {client,calls}=fixture(call=>response(call.payload.p_action==='request'?pending:{...pending,status:'revoked',digital_enabled:false}));
 await client.request(slug);assert.equal((await client.resume(slug)).status,'revoked');assert.equal(calls.length,2);
 await client.request(slug,{newSession:true});assert.notEqual(calls[0].payload.p_secret,calls[2].payload.p_secret);
 await client.leave(slug);assert.equal(calls.at(-1).payload.p_action,'leave');assert.equal(calls.at(-1).payload.p_secret,calls[2].payload.p_secret);
});

test('invalid API data and rate limits fail closed without exposing backend details',async()=>{
 const invalid=fixture(()=>response({...pending,status:'admin'}));await assert.rejects(invalid.client.request(slug),/invalid_response/);
 const limited=fixture(()=>response({message:'restaurant_guest_rate_limited'},429));await assert.rejects(limited.client.request(slug),/rate_limited/);
 assert.ok(!guestErrorMessage(Error('private secret value')).includes('private secret value'));
});

test('own terminal closure is optional, read only and strips payment/account data from the response',async()=>{
 const closed={...pending,status:'closed',credential_rotated:true};
 let payload={...closed,closure:{kind:'paid',closed_at:'2026-12-07T17:30:00Z',sale_id:otherSlug,total_cents:999999,customer:'OTHER CUSTOMER'}};
 const {client,calls,saved}=fixture(call=>response(call.payload.p_action==='request'?pending:payload));
 await client.request(slug);
 const result=await client.resume(slug);
 assert.deepEqual(result,{...closed,closure:{kind:'paid',closed_at:'2026-12-07T17:30:00Z'}});
 assert.equal(calls.at(-1).payload.p_action,'status');
 const persisted=JSON.stringify([...saved.values.values()]);
 for(const text of ['paid','closed_at','OTHER CUSTOMER','999999',otherSlug])assert.ok(!persisted.includes(text));
 payload={...closed,closure:{kind:'cancelled',closed_at:'2026-12-07T17:30:00Z'}};
 assert.equal((await client.resume(slug)).closure.kind,'cancelled');
 payload=closed;assert.deepEqual(await client.resume(slug),closed,'old servers return a generic closure without inferring payment');
 payload={...closed,closure:null};assert.deepEqual(await client.resume(slug),closed);
 payload={...closed,status:'expired'};assert.equal((await client.resume(slug)).closure,undefined);
});

test('a payment label requires consistent closed-session evidence and rejects malformed or unrelated closure',async()=>{
 const closure={kind:'paid',closed_at:'2026-12-07T17:30:00Z'},base={...pending,status:'closed',credential_rotated:true,closure};
 for(const value of [
  {...base,status:'authorized'}, {...base,status:'expired'}, {...base,status:'revoked'}, {...base,status:'blocked'},
  {...base,credential_rotated:false}, {...base,digital_enabled:true}, {...base,can_claim:true},
  {...base,closure:{...closure,kind:'refunded'}}, {...base,closure:{...closure,closed_at:'invalid'}},
  {...base,closure:{...closure,closed_at:'2026-12-07T18:05:00Z'}},
  {...base,closure:{...closure,closed_at:'2026-12-07T18:06:00Z'}}, {...base,closure:{...closure,closed_at:0}},
  {...base,closure:[]}, {...base,closure:'paid'}
 ]){
  const {client}=fixture(call=>response(call.payload.p_action==='request'?pending:value));
  await client.request(slug);await assert.rejects(client.resume(slug),/guest_invalid_response/);
 }
});
