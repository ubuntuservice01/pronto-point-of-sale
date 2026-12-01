// Fiscal calculations for Pronto POS. All money values are integer cents.
export const FISCAL_TREATMENTS = ['standard','reduced','exempt','out_of_scope','custom'];

export function validateFiscalSettings(settings) {
  if (!settings || !['vat_registered','small_taxpayer','exempt','not_registered'].includes(settings.taxRegime)) throw Error('fiscal_regime_invalid');
  if (!Number.isInteger(settings.defaultRateBps) || settings.defaultRateBps < 0 || settings.defaultRateBps > 3000) throw Error('fiscal_rate_invalid');
  if (typeof settings.pricesIncludeVat !== 'boolean') throw Error('fiscal_price_mode_invalid');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(settings.effectiveFrom || ''))) throw Error('fiscal_effective_date_invalid');
  return settings;
}

export function resolveFiscalRule({product={}, categoryRules=[], settings}) {
  validateFiscalSettings(settings);
  const category = categoryRules.find(rule => rule.category === product.category);
  const treatment = product.fiscalTreatment || category?.treatment || 'standard';
  const rateBps = product.fiscalRateBps ?? (product.fiscalTreatment ? settings.defaultRateBps : category?.rateBps ?? settings.defaultRateBps);
  const reason = product.fiscalExemptionReason || category?.exemptionReason || null;
  if (!FISCAL_TREATMENTS.includes(treatment) || !Number.isInteger(rateBps) || rateBps < 0 || rateBps > 3000) throw Error('fiscal_rule_invalid');
  if (['exempt','out_of_scope'].includes(treatment) && (!reason || reason.trim().length < 3)) throw Error('fiscal_exemption_reason_required');
  return { treatment, rateBps: ['exempt','out_of_scope'].includes(treatment) || settings.taxRegime !== 'vat_registered' ? 0 : rateBps, exemptionReason: reason };
}

export function calculateFiscalLine({grossCents, rateBps, pricesIncludeVat=true}) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0 || !Number.isInteger(rateBps) || rateBps < 0 || rateBps > 3000) throw Error('fiscal_amount_invalid');
  if (rateBps === 0) return {netCents:grossCents, vatCents:0, grossCents};
  if (pricesIncludeVat) {
    const netCents = Math.round(grossCents * 10000 / (10000 + rateBps));
    return {netCents, vatCents:grossCents-netCents, grossCents};
  }
  const vatCents = Math.round(grossCents * rateBps / 10000);
  return {netCents:grossCents, vatCents, grossCents:grossCents+vatCents};
}

export function calculateFiscalSale({lines, discountCents=0, settings, categoryRules=[]}) {
  validateFiscalSettings(settings);
  if (!Array.isArray(lines) || !lines.length || !Number.isSafeInteger(discountCents) || discountCents < 0) throw Error('fiscal_sale_invalid');
  const prepared = lines.map(line => {
    const gross = line.grossCents;
    if (!Number.isSafeInteger(gross) || gross < 0) throw Error('fiscal_amount_invalid');
    const rule = resolveFiscalRule({product:line.product||{}, categoryRules, settings});
    return {...line, rule, gross};
  });
  prepared.sort((a,b)=>String(a.product?.id||a.productId||'').localeCompare(String(b.product?.id||b.productId||'')));
  const subtotal = prepared.reduce((sum,line)=>sum+line.gross,0);
  if (discountCents > subtotal) throw Error('fiscal_discount_invalid');
  let remainingDiscount = discountCents;
  let remainingGross = subtotal;
  const result = prepared.map((line,index) => {
    const share = index===prepared.length-1 ? remainingDiscount : (subtotal ? Math.floor(discountCents*line.gross/subtotal) : 0);
    remainingDiscount -= share;
    remainingGross -= line.gross;
    const discountedGross = line.gross-share;
    const calc = calculateFiscalLine({grossCents:discountedGross,rateBps:line.rule.rateBps,pricesIncludeVat:settings.pricesIncludeVat});
    return {productId:line.product?.id||line.productId||null, treatment:line.rule.treatment, rateBps:line.rule.rateBps,
      exemptionReason:line.rule.exemptionReason, discountCents:share, ...calc};
  });
  const netCents=result.reduce((s,x)=>s+x.netCents,0);
  const vatCents=result.reduce((s,x)=>s+x.vatCents,0);
  const totalCents=result.reduce((s,x)=>s+x.grossCents,0);
  return {subtotalCents:subtotal,discountCents,netCents,vatCents,totalCents,lines:result};
}
