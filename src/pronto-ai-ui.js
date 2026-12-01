const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderProntoAI({history=[],busy=false,error='',branchName='',role='owner'}={}){
 const messages=history.map(item=>'<article class="pronto-ai-message '+(item.role==='assistant'?'assistant':'user')+'"><span>'+(item.role==='assistant'?'Pronto AI':'Você')+'</span><p>'+esc(item.content).replace(/\n/g,'<br>')+'</p></article>').join('');
 const suggestions=['Quanto vendemos nos últimos 30 dias?','Que produtos precisam de reposição?','Como está o IVA deste mês?','Quais são os produtos mais vendidos?'];
 return '<section class="pronto-ai-page">'+
  '<header class="pronto-ai-heading"><div><span class="pronto-ai-eyebrow">PRONTO POS · INTELIGÊNCIA</span><h2>Pronto AI</h2><p>O teu negócio, mais inteligente. Pergunte sobre os dados desta loja e receba respostas baseadas nos registos do sistema.</p></div><span class="pronto-ai-status">Assistente de gestão</span></header>'+
  '<div class="pronto-ai-scope"><span>Filial analisada</span><strong>'+esc(branchName||'Filial actual')+'</strong><small>Perfil: '+esc(role)+'</small></div>'+
  '<div class="pronto-ai-conversation" aria-live="polite">'+(messages||'<div class="pronto-ai-welcome"><span class="pronto-ai-spark">✦</span><h3>Bom dia. Vamos analisar o negócio?</h3><p>Posso ajudar a interpretar vendas, stock, despesas, dívidas e indicadores fiscais. Não altero nenhum registo.</p><div class="pronto-ai-suggestions">'+suggestions.map(s=>'<button type="button" data-pronto-ai-suggestion="'+esc(s)+'">'+esc(s)+'</button>').join('')+'</div></div>')+
  (busy?'<article class="pronto-ai-message assistant"><span>Pronto AI</span><p class="pronto-ai-thinking">A analisar os dados da loja…</p></article>':'')+
  (error?'<p class="pronto-ai-error" role="alert">'+esc(error)+'</p>':'')+'</div>'+
  '<form id="pronto-ai-form" class="pronto-ai-form"><label class="sr-only" for="pronto-ai-question">Escreva a sua pergunta</label><textarea id="pronto-ai-question" name="question" rows="2" maxlength="1200" placeholder="Ex.: Quanto vendemos esta semana e o que devo melhorar?" required '+(busy?'disabled':'')+'></textarea><button type="submit" '+(busy?'disabled':'')+'>Perguntar <span aria-hidden="true">↑</span></button></form>'+
  '<p class="pronto-ai-disclaimer">As respostas são análises de apoio à gestão, não substituem a contabilidade. Os valores financeiros são consultados no servidor e a IA não pode executar operações.</p>'+
 '</section>';
}
