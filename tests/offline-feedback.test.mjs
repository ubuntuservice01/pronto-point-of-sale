import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountProntoOfflineNotice} from '../src/ui/pronto-feedback.js';
class Node{
 constructor(){this.children=[];this.dataset={};this.attrs={};this.events={};}
 append(...x){this.children.push(...x);}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,fn){this.events[k]=fn;}
 remove(){this.removed=true;}
}
test('Offline notice appears initially and on disconnect, minimizes, recovers and cleans up',()=>{
 const doc={body:new Node(),createElement:()=>new Node()},listeners={};
 const win={addEventListener:(k,f)=>listeners[k]=f,removeEventListener:k=>delete listeners[k]};
 const cleanup=mountProntoOfflineNotice({doc,win,nav:{onLine:false}});
 const card=doc.body.children[0],toggle=card.children[0].children[1],detail=card.children[1],image=detail.children[1];
 assert.equal(card.hidden,false);assert.equal(image.src,'/pronto_pos_offline.gif');
 image.events.error();assert.equal(detail.children[0].hidden,false);
 image.events.load();assert.equal(image.hidden,false);
 toggle.events.click();assert.equal(detail.hidden,true);
 listeners.online();assert.equal(card.hidden,true);
 listeners.offline();assert.equal(card.hidden,false);assert.equal(detail.hidden,false);
 cleanup();assert.equal(card.removed,true);assert.equal(listeners.offline,undefined);
});
test('Neutral notifications and optional offline asset cache',()=>{
 const css=readFileSync(new URL('../src/ui/pronto-feedback.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/border-left/);
 const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
 assert.match(sw,/pronto_pos_offline\.gif/);assert.match(sw,/Optional artwork/);
});

test('Expanded offline notice is centered while minimized notice stays out of the way',()=>{
 const css=readFileSync(new URL('../src/ui/pronto-feedback.css',import.meta.url),'utf8');
 assert.match(css,/\.pronto-offline-notice\{[^}]*top:50%;left:50%;transform:translate\(-50%,-50%\)/);
 assert.match(css,/\.pronto-offline-notice\[data-collapsed="true"\]\{[^}]*top:auto;left:auto;[^}]*transform:none/);
 assert.match(css,/\.pronto-offline-art\{[^}]*object-fit:contain;object-position:center/);
 assert.match(css,/max-height:calc\(100dvh - 32px\)/);
});
