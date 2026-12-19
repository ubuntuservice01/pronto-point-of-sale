import {skeleton} from './workspace.js';
let current=null;
export function startProntoLoading({title='A preparar a sua loja',mode='shop'}={}){
 if(typeof document==='undefined'||!document.body)return {finish:async()=>{},cancel:()=>{},setTitle:()=>{}};
 if(current?.node.isConnected)return current.api;
 const node=document.createElement('div');
 node.className='pronto-load-overlay';node.dataset.mode=mode;
 node.innerHTML='<div class="pronto-load-panel"><strong>Pronto POS</strong>'+skeleton()+'</div>';
 const setTitle=value=>{node.querySelector('.ui-loading span').textContent=String(value);};
 const cancel=()=>{node.remove();if(current?.node===node)current=null;};
 const api={setTitle,cancel,finish:async()=>cancel()};
 setTitle(title);current={node,api};document.body.append(node);
 return api;
}
export function stopProntoLoading(){current?.api.cancel();}
