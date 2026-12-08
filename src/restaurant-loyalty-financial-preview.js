// Pure preview arithmetic only. Never authorize or settle a reward here.
// Monetary amounts are integer centavos; percentages are integer basis points.
export function previewFinancialReward({kind,eligibleCents,fixedCents,basisPoints,productCents}={}){
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 if(!valid(eligibleCents)||eligibleCents===0)throw Error('reward_invalid_base');
 let discount;
 switch(kind){
 case 'fixed_discount':
  if(!valid(fixedCents)||fixedCents===0)throw Error('reward_invalid_fixed');
  discount=BigInt(fixedCents);break;
 case 'percent_discount':
  if(!valid(basisPoints)||basisPoints<1||basisPoints>10000)throw Error('reward_invalid_percent');
  discount=(BigInt(eligibleCents)*BigInt(basisPoints)+5000n)/10000n;break;
 case 'free_product':
  if(!valid(productCents)||productCents===0||productCents>eligibleCents)throw Error('reward_invalid_product');
  discount=BigInt(productCents);break;
 default:throw Error('reward_invalid_kind');
 }
 if(discount>BigInt(eligibleCents))discount=BigInt(eligibleCents);
 if(discount===0n)throw Error('reward_zero_discount');
 return {discountCents:Number(discount),remainingCents:eligibleCents-Number(discount)};
}
