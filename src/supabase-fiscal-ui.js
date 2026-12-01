import {esc,MONEY} from './supabase-shop-core.js';
const regimes=[['vat_registered','Regime normal de IVA'],['small_taxpayer','Pequeno contribuinte'],['exempt','Isento'],['not_registered','Não registado para IVA']];
export function normalizeFiscalSnapshot(raw){
 const settings=Array.isArray(raw?.settings)?raw.settings[0]:raw?.settings;
 const rules=Array.isArray(raw?.rules)?raw.rules:[];
 return {settings:settings?{taxRegime:settings.tax_regime,pricesIncludeVat:settings.prices_include_vat===true,effectiveFrom:settings.effective_from,defaultRateBps:Number(settings.default_rate_bps)||0}:null,
  rules:rules.map(r=>({category:String(r.category||''),treatment:r.treatment,rateBps:Number(r.rate_bps)||0,exemptionReason:r.exemption_reason||''}))};
}
export function renderFiscalSettings({fiscal,role='owner'}={}){
 const s=fiscal?.settings||{taxRegime:'not_registered',pricesIncludeVat:true,effectiveFrom:new Date().toISOString().slice(0,10),defaultRateBps:1600};
 const rules=fiscal?.rules||[];
 return '<section class="shop-box"><h3>Enquadramento fiscal da empresa</h3>'+
  '<p class="shop-help">Estas definições são independentes por empresa e aplicam-se às vendas futuras. Confirme o enquadramento e as taxas com o contabilista antes de activar o cálculo fiscal.</p>'+
  '<form id="shop-fiscal-settings-form" class="shop-form">'+
  '<label>Enquadramento<select name="tax_regime">'+regimes.map(([v,l])=>'<option value="'+v+'"'+(s.taxRegime===v?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'+
  '<label>Data de início das regras<input type="date" name="effective_from" required value="'+esc(s.effectiveFrom)+'"></label>'+
  '<label>Taxa padrão (%)<input name="default_rate" type="number" min="0" max="30" step="0.01" required value="'+(s.defaultRateBps/100).toFixed(2)+'"></label>'+
  '<label class="shop-check-label"><input type="checkbox" name="prices_include_vat"'+(s.pricesIncludeVat?' checked':'')+'> Os preços do catálogo já incluem IVA</label>'+
  '<h4>Regras fiscais por categoria</h4><p class="shop-help">Uma regra por linha: categoria | tratamento | taxa (%) | motivo da isenção (quando aplicável). Exemplo: Livros | reduced | 5 |</p>'+
  '<textarea name="category_rules" rows="5" maxlength="12000" placeholder="Alimentação | standard | 16 |&#10;Livros | reduced | 5 |&#10;Serviços isentos | exempt | 0 | Base legal aplicável">'+
  esc(rules.map(r=>[r.category,r.treatment,(r.rateBps/100).toFixed(2),r.exemptionReason].join(' | ')).join('\n'))+'</textarea>'+
  '<p class="shop-help">Tratamentos: standard, reduced, exempt, out_of_scope ou custom. Para isenções, indique sempre o motivo. O tratamento individual do produto terá prioridade sobre a categoria.</p>'+
  '<button type="submit" class="shop-submit"'+(role==='owner'?'':' disabled')+'>Guardar configuração fiscal</button></form></section>'+
  '<section class="shop-box"><h3>Estado do módulo fiscal</h3>'+
  '<p class="shop-help">'+(fiscal?.settings?'Configuração fiscal carregada. As alterações serão aplicadas apenas às novas vendas.':'Ainda não existe configuração fiscal guardada para esta empresa.')+'</p>'+
  '<p class="shop-help">A configuração fiscal não transforma o comprovativo actual numa factura fiscal certificada. A emissão de documentos fiscais depende de validação legal e integração própria.</p></section>';
}
export function parseFiscalSettingsForm(form){
 const f=new FormData(form),rules=[];
 for(const line of String(f.get('category_rules')||'').split(/\r?\n/)){
  if(!line.trim())continue;
  const [category='',treatment='standard',rate='0',reason='']=line.split('|').map(x=>x.trim());
  const rateNumber=Number(rate.replace(',','.'));
  if(!category||!['standard','reduced','exempt','out_of_scope','custom'].includes(treatment)||
   !Number.isFinite(rateNumber)||rateNumber<0||rateNumber>30)throw Error('Regra fiscal inválida: '+line);
  rules.push({category,treatment,rate_bps:Math.round(rateNumber*100),exemption_reason:reason||null});
 }
 if(rules.length>200)throw Error('Máximo de 200 regras por empresa.');
 return {tax_regime:String(f.get('tax_regime')||''),effective_from:String(f.get('effective_from')||''),
  default_rate_bps:Math.round(Number(String(f.get('default_rate')||'').replace(',','.'))*100),
  prices_include_vat:f.has('prices_include_vat'),category_rules:rules};
}
