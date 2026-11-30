import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import display from '../desktop/customer-display.cjs';
import {customerBasket,customerDisplay} from '../src/ui/pronto-customer-display.js';

test('Customer basket exposes only purchase information and integer centavos',()=>{
 const products=[{id:'PRIVATE',name:'Sumo',priceCents:15000,unit:'un',stock:15,cost:50}];
 const state=customerBasket({name:'Bar',cart:[{productId:'PRIVATE',quantity:2}],products,discount:'0',
  cash:{received:50000,change:20000}});
 assert.deepEqual(state.items,[{name:'Sumo',quantity:2,unit:15000,total:30000}]);
 assert.deepEqual([state.total,state.received,state.change],[30000,50000,20000]);
 assert.equal(customerDisplay({}),null);
 const cleaned=display.normalizeDisplayState({...state,customerName:'Privado',logo:'https://example.com/imagem',
  items:[{...state.items[0],customerId:'Privado'}]});
 assert.equal(cleaned.logo,'');
 assert.equal(cleaned.customerName,undefined);
 assert.equal(cleaned.items[0].customerId,undefined);
 assert.equal(display.normalizeDisplayState({...state,phase:'idle'}).change,null);
 assert.equal(display.normalizeDisplayState({...state,phase:'paid'}).items.length,0);
});

test('Display opens on the chosen monitor, clears on lock and returns after reconnect and restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'pronto-customer-'));
 const operator={id:1,bounds:{x:0,y:0,width:1280,height:800}};
 const monitor={id:2,bounds:{x:-800,y:0,width:800,height:600}};
 const messages=[],windows=[];
 let displays=[operator,monitor];
 class Window extends EventEmitter {
  constructor(options){
   super();windows.push(this);this.options=options;
   this.webContents=new EventEmitter();
   this.webContents.send=(channel,state)=>messages.push({channel,state});
   this.webContents.setWindowOpenHandler=()=>{};
  }
  loadFile(){this.webContents.emit('did-finish-load');return Promise.resolve();}
  setBounds(bounds){this.bounds=bounds;}
  showInactive(){this.shown=true;}
  isDestroyed(){return Boolean(this.destroyed);}
  destroy(){this.destroyed=true;this.emit('closed');}
 }
 const make=()=>{
  const screen=Object.assign(new EventEmitter(),{
   getAllDisplays:()=>displays,getPrimaryDisplay:()=>operator,getDisplayMatching:()=>operator
  });
  return {screen,controller:display.createCustomerDisplay({screen,BrowserWindow:Window,
   operatorWindow:()=>({isDestroyed:()=>false,getBounds:()=>operator.bounds}),
   settingsPath:()=>join(directory,'display.json')})};
 };
 const {controller,screen}=make();
 let restarted;
 try{
  await controller.start();
  assert.equal(windows.length,0);
  assert.deepEqual(await controller.save(1),{ok:false,code:'display_missing'});
  const photos=Array(3).fill('data:image/jpeg;base64,/9j/2Q==');
  await controller.save({target:2,photos,message:'Promoção'});
  assert.deepEqual(messages.at(-2).state.advertising,{photos,message:'Promoção'});
  await controller.save(2);
  assert.equal(windows[0].options.x,-800);
  assert.equal(windows[0].options.focusable,false);
  assert.equal(windows[0].shown,true);
  controller.publish({phase:'paid',total:30000,received:50000,change:20000});
  assert.equal(messages.at(-1).state.change,20000);
  controller.clear();
  assert.equal(messages.at(-1).state.phase,'idle');
  assert.equal(messages.at(-1).state.change,null);
  displays=[operator];
  screen.emit('display-removed');
  assert.equal(windows[0].isDestroyed(),true);
  displays=[operator,monitor];
  screen.emit('display-added');
  assert.equal(windows[1].shown,true);
  controller.close();
  restarted=make().controller;
  await restarted.start();
  assert.equal(windows[2].shown,true);
  assert.equal(restarted.settings().target,2);
  assert.deepEqual(restarted.settings().advertising,{count:3,message:'Promoção'});
  await restarted.save(null);
  assert.equal(windows[2].isDestroyed(),true);
 }finally{controller.close();restarted?.close();await rm(directory,{recursive:true,force:true});}
});
