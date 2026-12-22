import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const asset=(path)=>new URL('../'+path,import.meta.url);
const html=readFileSync(asset('public/apresentacao/index.html'),'utf8');
const css=readFileSync(asset('public/apresentacao/landing.css'),'utf8');
const app=readFileSync(asset('src/supabase-auth-check-ui.js'),'utf8');
const sw=readFileSync(asset('public/sw.js'),'utf8');
test('Marketing landing has a standalone static route with local assets',()=>{
 for(const p of ['public/icon.svg','public/apresentacao/balcao.webp','public/patterns/pronto-commerce-pattern.svg'])assert.ok(existsSync(asset(p)),p);
 assert.match(html,/<html lang="pt-MZ">/);
 assert.match(html,/\/apresentacao\/landing.css/);
 assert.match(html,/\/apresentacao\/landing.js/);
 assert.match(html,/\/apresentacao\/balcao.webp/);
 assert.match(css,/dm-sans-latin.woff2/);
});
test('Visitors can reach login, self-service registration and WhatsApp',()=>{
 assert.match(html,/href="\/\?register=1"/);
 assert.match(html,/href="\/\?mode=supabase"/);
 assert.match(html,/wa\.me\/258877893631/);
 assert.match(app,/new URLSearchParams\(location.search\)\.get\('register'\)==='1'/);
 assert.ok(app.includes('class="pronto-learn-more" href="/apresentacao/index.html#precos">Consultar planos'));
 assert.ok(html.includes('<section id="precos"'));
});
test('Landing conveys the Pronto POS offer without fictional performance metrics',()=>{
 for(const item of ['10 dias grátis','Mercearias','Farmácias','M-Pesa','e-Mola','Ubuntu Service'])assert.ok(html.includes(item),item);
 assert.match(html,/Simulação visual, sem dados de clientes/);
 assert.match(html,/Planos e funcionalidades sujeitos a confirmação comercial/);
 assert.doesNotMatch(html,/milhares de clientes|[0-9]+% de satisfação/i);
});
test('Each advertised price opens WhatsApp for the correct plan, period and terminal count',()=>{
 const plans=html.split('<section id="precos"')[1].split('</section>')[0];
 assert.doesNotMatch(plans,/Essencial|Profissional|600 MT|1\.000 MT/i);
 const columns=[...plans.matchAll(/<th scope="col">([^<]+) <small>(\d+) terminais<\/small>/g)];
 assert.deepEqual(columns.map(m=>m.slice(1)),[['Básico','2'],['Comercial','5']]);
 const prices=[
  ['Mensal','700',null],
  ['Trimestral','4.400','8.900'],
  ['Semestral','8.150','17.400'],
  ['Anual','14.900','34.900']
 ];
 const rows=[...plans.matchAll(/<th scope="row">([^<]+)<\/th>([\s\S]*?)<\/tr>/g)];
 assert.equal(rows.length,prices.length);
 rows.forEach(([,period,cells],i)=>{
  assert.equal(period,prices[i][0]);
  const values=[...cells.matchAll(/<td>(.*?)<\/td>/g)];
  assert.equal(values.length,2);
  values.forEach(([,cell],j)=>{
   const price=prices[i][j+1];
   if(price===null){
    assert.doesNotMatch(cell,/href=|\d+ MT/);
    assert.match(cell,/Indisponível/);
    return;
   }
   const [,name,count]=columns[j];
   const [,href,label]=cell.match(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/);
   assert.equal(label,price+' MT');
   const url=new URL(href);
   assert.equal(url.origin+url.pathname,'https://wa.me/258877893631');
   const message=url.searchParams.get('text');
   for(const part of [name,period.toLowerCase(),count+' terminais',label])assert.ok(message.includes(part),part);
  });
 });
 for(const tel of ['877893631','845693631'])assert.ok(plans.includes('href="tel:+258'+tel+'"'));
});
test('Marketing screen is mobile-friendly and has navigation accessibility',()=>{
 assert.match(html,/class="skip"/);
 assert.match(html,/aria-controls="menu"/);
 assert.match(css,/@media\(max-width:640px\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(sw,/\/apresentacao\/index.html/);
});

test('Local demo matches the sale pictured and does not call a payment API',()=>{
 const script=readFileSync(asset('public/apresentacao/landing.js'),'utf8');
 assert.match(html,/lang="en" aria-label="English"/);
 assert.match(html,/data-price="60"/);
 const prices=[...html.matchAll(/data-price="(\d+)"/g)].map(m=>Number(m[1]));
 assert.ok(html.includes('class="amount">'+prices.reduce((a,b)=>a+b,0)+',00 MT'));
 assert.match(script,/"Venda registada": "Sale recorded"/);
 assert.match(script,/pronto\.landing\.lang/);
 assert.doesNotMatch(script,/fetch\(|XMLHttpRequest|sendBeacon\(/);
});

test('The demo includes locally cached product images and reuses the orange on the ticket',()=>{
 const demo=html.split('<div class="goods">')[1].split('</div>')[0];
 for(const name of ['laranja','pao','leite']){
  const path='/apresentacao/'+name+'.webp';
  assert.ok(existsSync(asset('public'+path)));
  assert.ok(demo.includes('<img src="'+path+'"'));
  assert.ok(sw.includes(path));
 }
 const hero=html.split('class="portrait"')[1].split('</section>')[0];
 for(const name of ['laranja','pao','leite']){
  assert.ok(hero.includes('class="outgoing"><img src="/apresentacao/'+name+'.webp"'));
  assert.ok(hero.split('class="payment"')[1].includes('/apresentacao/'+name+'.webp'));
 }
});
