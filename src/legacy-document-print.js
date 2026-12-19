// A4 print previews for the legacy/local operational flows only.
import {brandedDocumentHTML} from './supabase-document-branding.js';
export function legacyReceiptHTML({sale,tenantId,tenantName,customerName='',money,methodLabel,lang='pt'}){
 if(!sale?.id||sale.tenantId!==tenantId||!Array.isArray(sale.lines)||!sale.lines.length||typeof money!=='function'||typeof methodLabel!=='function')throw Error('receipt_context_invalid');
 const en=lang==='en',pending=sale.syncStatus==='pending';
 const pick=(pt,enText)=>en?enText:pt;
 const provisional=pick('VENDA PROVISÓRIA — NÃO CONFIRMADA','PROVISIONAL SALE — NOT CONFIRMED');
 const notice=pick('Comprovativo operacional do modo local — SEM VALIDADE FISCAL.','Local operational receipt — NOT A FISCAL DOCUMENT.');
 const credit=sale.method==='credit';
 const meta=[
  [pick('Referência','Reference'),String(sale.id).slice(0,8).toUpperCase()],
  [pick('Estado','Status'),pending?provisional:pick('Registo operacional local','Local operational record')],
  ...(sale.customerId?[[pick('Cliente','Customer'),customerName||'—']]:[]),
  [pick('Pagamento','Payment'),methodLabel(sale.method)],
  ...(credit?[[pick('Vencimento','Due date'),sale.debtDueDate||'—']]:[])
 ];
 const sections=[{title:pick('Artigos','Items'),columns:[pick('Descrição','Description'),pick('Qtd.','Qty.'),pick('Preço unitário','Unit price'),pick('Total','Total')],
 rows:sale.lines.map(l=>[l.name,String(l.quantity)+(l.unit?' '+l.unit:''),money(l.price),money(l.total)])}];
 const summary=[
  ...(sale.discount?[[pick('Subtotal','Subtotal'),money(sale.subtotal)],[pick('Desconto','Discount'),money(sale.discount)]]:[]),
  [pick('Total','Total'),money(sale.total)],
  ...(sale.payments||[{method:sale.method,amount:sale.total}]).map(p=>[methodLabel(p.method),money(p.amount)]),
  ...(!credit&&sale.received!=null?[[pick('Recebido','Received'),money(sale.received)]]:[]),
  ...(sale.change!=null?[[pick('Troco','Change'),money(sale.change)]]:[])
 ];
 return brandedDocumentHTML({printButton:false,branding:{displayName:tenantName},title:pending?provisional:pick('Comprovativo de venda','Sale receipt'),
 subtitle:notice,meta,sections,summary,
 scopeNote:notice+(pending?' '+pick('Aguarda sincronização com o servidor.','Awaiting server synchronization.'):'')});
}
export function legacyReportHTML({report,tenantName,from,to,money,lang='pt'}){
 if(!report||typeof money!=='function')throw Error('report_context_invalid');
 const en=lang==='en',pick=(pt,enText)=>en?enText:pt;
 return brandedDocumentHTML({printButton:false,branding:{displayName:tenantName},title:pick('Relatório do negócio','Business report'),
 subtitle:pick('Relatório de gestão não fiscal — modo local.','Non-fiscal management report — local mode.'),
 meta:[[pick('Período (UTC)','Period (UTC)'),(from||'—')+' — '+(to||'—')],[pick('Cobertura de custos','Cost coverage'),report.costedSales+'/'+report.transactions]],
 sections:[{title:pick('Indicadores financeiros','Financial indicators'),columns:[pick('Descrição','Description'),pick('Valor','Amount')],
 rows:[
 [pick('Vendas líquidas','Net sales'),money(report.net)],
 [pick('Devoluções','Refunds'),money(report.refundTotal)],
 [pick('Compras','Purchases'),money(report.purchasesTotal)],
 [pick('Despesas','Expenses'),money(report.expensesTotal)],
 [pick('Margem bruta estimada parcial','Partial estimated gross margin'),money(report.estimatedGrossMargin)]
 ]}],scopeNote:pick('Documento não fiscal.','Non-fiscal document.')});
}
// The popup is opened in a user gesture and shows a print control. Do not expose an opener.
export function openLegacyDocument(html,{win=window,lang='pt'}={}){
 const popup=win.open('','_blank');if(!popup)return false;
 try{
  popup.opener=null;
  const button='<button type="button" class="legacy-document-print" onclick="window.print()">'+(lang==='en'?'Print / Save PDF':'Imprimir / Guardar PDF')+'</button>';
  const css='<style>@media print{.legacy-document-print{display:none!important}}</style>';
  popup.document.open();popup.document.write(html.replace('</head>',css+'</head>').replace('<body>','<body>'+button));popup.document.close();return true;
 }catch(error){popup.close();throw error;}
}
