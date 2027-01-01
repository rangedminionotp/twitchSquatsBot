import {bonusPreview} from '../../../../static/cloud/rewardMath.mjs';
import {catalog} from '../../shared/overlay/catalog.js';

// Estimate a fresh event without consuming batches or changing the viewer's balance.
export function previewReward(signal,{rules,donations},registry=catalog) {
  const {rewardKey,tipProvider}=registry.triggers[signal.type]??{};
  const tip=tipProvider && donations?.[tipProvider];
  const key=tip ? tipProvider : rewardKey;
  const result=tip ? {currency:tip.currency,added:0} : {added:0};
  if (!key || rules.trigger_mode==='points') return result;
  const tips=tip ? {[tipProvider]:tip} : {};
  result.added=bonusPreview(key,signal.quantity,{bonuses:[],...rules},tips).total;
  return result;
}
