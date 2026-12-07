import test from 'node:test';
import assert from 'node:assert/strict';
import {createPendingGuestServiceStore,restaurantGuestServiceError} from '../src/restaurant-guest-service.js';

const slug='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
function memory(){const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key),values};}

test('service references survive reload without storing contacts, totals or a replayable request body',()=>{
 const storage=memory(),store=createPendingGuestServiceStore({storage}),first=store.begin(slug,session,'waiter');
 assert.deepEqual(Object.keys(first).sort(),['key','kind','version']);assert.match(first.key,/^[a-f0-9-]{36}$/);
 assert.deepEqual(createPendingGuestServiceStore({storage}).begin(slug,session,'waiter'),first);
 assert.notEqual(store.begin(slug,session,'bill').key,first.key);
 assert.notEqual(store.begin(slug,other,'waiter').key,first.key);
 assert.notEqual(store.begin(other,session,'waiter').key,first.key);
 store.clear(slug,session,'waiter',other);assert.deepEqual(store.read(slug,session,'waiter'),first);
 assert.equal(store.clear(slug,session,'waiter',first.key),true);assert.equal(store.read(slug,session,'waiter'),null);
});

test('service storage failures and malformed references fail closed',()=>{
 assert.throws(()=>createPendingGuestServiceStore({storage:{getItem:()=>null,setItem(){throw Error('quota');}}}).begin(slug,session,'bill'),/storage/);
 const malformed=createPendingGuestServiceStore({storage:{getItem:()=>JSON.stringify({version:1,key:other,kind:'bill'})}});
 assert.throws(()=>malformed.read(slug,session,'waiter'),/storage/);
 assert.throws(()=>malformed.begin('invalid',session,'bill'),/storage/);
 const corrupt=createPendingGuestServiceStore({storage:{getItem:()=>'{"version":1,"key":"PRIVATE CONTACT","kind":"bill"}'}});
 assert.throws(()=>corrupt.read(slug,session,'bill'),/storage/);
 const sticky=memory();sticky.removeItem=()=>{};const store=createPendingGuestServiceStore({storage:sticky}),saved=store.begin(slug,session,'bill');
 assert.equal(store.clear(slug,session,'bill',saved.key),false);assert.equal(store.begin(slug,session,'bill').key,saved.key);
});

test('service errors guide recovery without reflecting database details',()=>{
 assert.match(restaurantGuestServiceError({detail:'restaurant_service_cooldown'}),/Aguarde/);
 assert.match(restaurantGuestServiceError(Error('restaurant_service_storage')),/armazenamento/);
 assert.match(restaurantGuestServiceError({detail:'restaurant_bill_pending_orders'}),/confirmação do balcão/);
 assert.match(restaurantGuestServiceError({detail:'restaurant_service_session_closed'}),/indisponível/);
 assert.doesNotMatch(restaurantGuestServiceError(Error('PRIVATE CONTACT +258 84 123 4567')),/PRIVATE|258/);
});
