import {supportTopics} from './support-knowledge.js';

const ignored=new Set('a ao as com da das de do dos e eu faz fazer fazerem faço faco na nas no nos o os para pelo por que quero se um uma voce meu minha me preciso como onde qual posso esta esse essa isso aqui'.split(' '));
const normalize=value=>String(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const forms={abre:'abrir',abro:'abrir',abertura:'abrir',transfere:'transferir',transfiro:'transferir',
 peco:'pedir',pede:'pedir',requisito:'requisitar',requisita:'requisitar',fecho:'fechar',
 recebo:'receber',recebe:'receber',crio:'criar',cria:'criar'};
const terms=value=>normalize(value).split(' ').filter(word=>word.length>1&&!ignored.has(word)).map(word=>forms[word]||word);
const words=value=>new Set(terms(value));
const topics=new Map(supportTopics.map(([id,title,keywords,text,related=[]])=>
 [id,{id,title,text,related,keywords:keywords.split('|').map(keyword=>({phrase:terms(keyword).join(' '),tokens:words(keyword)}))}]));

export const starterTopics=['conta','caixa','transferir','reposicao','impressao'].map(id=>topics.get(id));

export function supportTopic(id){return topics.get(id);}

function score(message,tokens,keywords){
 return Math.max(0,...keywords.map(({phrase,tokens:clues})=>{
  if(message.includes(' '+phrase+' '))return 5+clues.size*4;
  const matched=[...clues].filter(word=>tokens.has(word)).length;
  return matched>=2?matched*3:0;
 }));
}

export function answerSupport(question,previousId=''){
 const message=normalize(question);
 const tokens=words(question);
 if(!tokens.size)return {text:'Claro. Diga-me qual operação quer fazer, por exemplo «Como abro o caixa?» ou «Como peço reposição?».',suggestions:starterTopics};
 if(/^(oi|ola|bom dia|boa tarde|boa noite|obrigado|obrigada)$/.test(message))
  return {text:'Estou aqui para ajudar. Que operação quer fazer no Pronto POS?',suggestions:starterTopics};
 if(['conta','abrir','fechar','receber'].includes(message)){
  const options={conta:['conta','conta_mesa'],abrir:['conta','caixa','mesas'],fechar:['fechar','conta_mesa'],receber:['receber','turno','pagamentos']};
  return {text:'A qual destas operações se refere?',suggestions:options[message].map(id=>topics.get(id))};
 }
 if(previousId&&/^(e )?(depois|a seguir|qual o proximo passo)( agora)?$/.test(message)){
  const previous=topics.get(previousId);
  const suggestions=previous?.related.map(id=>topics.get(id))||[];
  if(suggestions.length)return {text:'Pode seguir por uma destas operações:',suggestions};
  return {text:'Em que passo ficou? Diga-me o botão ou a mensagem que está a ver.',suggestions:[]};
 }
 const ranked=[...topics.values()].map(topic=>({topic,score:score(' '+terms(question).join(' ')+' ',tokens,topic.keywords)}))
  .filter(match=>match.score>0).sort((a,b)=>b.score-a.score);
 if(!ranked.length){
  const previous=topics.get(previousId);
  return {text:'Ainda não encontrei uma instrução segura para essa pergunta. Pode dizer o nome do botão ou do ecrã? Também pode ligar para a equipa pelos números abaixo.',
   suggestions:previous?.related.length?previous.related.map(id=>topics.get(id)):starterTopics};
 }
 const best=ranked[0];
 const similar=ranked.filter(match=>match.score===best.score);
 if(similar.length>1)return {text:'Encontrei mais de uma operação possível. Qual quer consultar?',
  suggestions:similar.slice(0,4).map(match=>match.topic)};
 return {topic:best.topic,text:best.topic.text,suggestions:best.topic.related.map(id=>topics.get(id))};
}
