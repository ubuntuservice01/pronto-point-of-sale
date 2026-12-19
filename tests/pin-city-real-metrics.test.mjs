import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PIN_IDLE_MS,PIN_FOOTER_TEXT,pinScreen,pinKeyboardKey,editUnlockPin} from '../src/supabase-pin-lock.js';
const file=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('PIN shows the brand and five digits without decorative scenery',()=>{
 const markup=pinScreen({mode:'unlock',email:'vendedor@exemplo.co.mz'});
 assert.doesNotMatch(markup,/pin-city-landscape/);
 assert.match(markup,/pronto-pin-brand/);
 assert.match(file('src/pin-city.css'),/\.pronto-pin-backdrop\.pin-city-theme/);
 assert.match(markup,/Ecrã bloqueado/);
 assert.match(markup,/Desbloquear/);

 assert.doesNotMatch(markup,/Ubuntu Servers/);
 assert.equal(PIN_FOOTER_TEXT,'Desenvolvido pela Ubuntu Service Limitada.');
 assert.ok(markup.includes('<footer class="pin-city-credit"><span>'+PIN_FOOTER_TEXT+'</span>'));
 assert.ok(markup.includes('© '+new Date().getFullYear()+' · Todos os direitos reservados.'));

 assert.equal((markup.match(/data-pin-key=/g)||[]).length,12);
 assert.equal((markup.match(/<span><\/span>/g)||[]).length,5);
 assert.equal(PIN_IDLE_MS,600000);
 for(const mode of ['create','change','recover'])assert.match(pinScreen({mode}),/pronto-pin-form/);
 assert.doesNotMatch(pinScreen({email:'<img src=x onerror=alert(1)>'}),/<img src=x onerror/);
});

test('Physical keyboard PIN accepts number row and Numpad without duplicate digits',()=>{
 assert.equal(pinKeyboardKey({key:'1',code:'Digit1'}),'1');
 assert.equal(pinKeyboardKey({key:'2',code:'Numpad2'}),'2');
 assert.equal(pinKeyboardKey({key:'Backspace'}),'Backspace');
 assert.equal(pinKeyboardKey({key:'Delete'}),'Delete');
 assert.equal(pinKeyboardKey({key:'Enter'}),'Enter');
 for(const event of [{key:'3',ctrlKey:true},{key:'4',metaKey:true},{key:'5',altKey:true},{key:'6',isComposing:true},{key:'Tab'}])
  assert.equal(pinKeyboardKey(event),null);
 let pin='';
 for(const key of ['1','2','3','4','5','6'])pin=editUnlockPin(pin,key);
 assert.equal(pin,'12345');
 assert.equal(editUnlockPin(pin,'Backspace'),'1234');
 assert.equal(editUnlockPin(pin,'Delete'),'');
 assert.equal(editUnlockPin(pin,'Escape'),'');
 assert.equal(editUnlockPin('12X','3'),'123');
 const lock=file('src/supabase-pin-lock.js');
 assert.match(lock,/doc\.addEventListener\('keydown',onPinKeyboard,\{signal,capture:true\}\)/);
 assert.match(lock,/if\(e\.target===entry&&key!=='Delete'&&key!=='Escape'\)return/);
 assert.match(lock,/if\(!entry\|\|destroyed\|\|processing\|\|e\.defaultPrevented\)return/);
 assert.match(lock,/form id="pronto-pin-form" autocomplete="off" novalidate/);
});

test('PIN keeps business figures out of all lock states and does not fetch reports to unlock',()=>{
 const metrics={todayCents:35000,monthCents:246000,todayCount:3,monthCount:17};
 for(const mode of ['unlock','create','change','recover']){
  const html=pinScreen({mode,metrics});
  assert.doesNotMatch(html,/data-pin-kpi|pin-city-stats|Vendas de|Transacções|350,00 MT|460,00 MT/);
  assert.match(html,/pronto-pin-form/);
 }
 const dashboard=file('src/supabase-shop-dashboard.js');
 assert.doesNotMatch(dashboard,/refreshPinMetrics|PinKPIs|reportsSnapshot\(initialBusiness,initialBranch/);
 const lock=file('src/supabase-pin-lock.js');
 assert.match(lock,/root\.inert=true/);
 assert.match(lock,/client\.sessionPin/);
 assert.match(file('src/supabase-auth-check-ui.js'),/mountProntoPinGate/);
});

test('Scoped PIN styles avoid wallpaper on slow connections',()=>{
 const css=file('src/pin-city.css');
 const index=file('index.html');
 const sw=file('public/sw.js');
 assert.doesNotMatch(css,/pin-city-bg|backdrop-filter:blur|@keyframes/);
 assert.match(css,/var\(--superficie\)/);
 assert.match(css,/min-height:44px/);
 assert.match(index,/href="\/src\/pin-city\.css"/);
 assert.doesNotMatch(sw,/\/src\/pin-city-ui\.js/);
 assert.doesNotMatch(sw,/\/pin-city-bg\.webp/);
});
