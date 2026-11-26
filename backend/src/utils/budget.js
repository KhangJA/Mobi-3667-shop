// Input is normalized Vietnamese text. Currency is expressed in millions of VND.
export function parseBudget(text) {
  const amount = '(\\d+(?:[.,]\\d+)?)';
  const unit = '(?:trieu|tr)(?![a-z])';
  const range = text.match(new RegExp(`${amount}\\s*(?:${unit})?\\s*(?:den|-|toi)\\s*${amount}\\s*${unit}`));
  const below = text.match(new RegExp(`(?:duoi|nho hon)\\s*${amount}\\s*${unit}`));
  const atMost = text.match(new RegExp(`(?:khong qua|toi da)\\s*${amount}\\s*${unit}`));
  const above = text.match(new RegExp(`(?:tren|lon hon)\\s*${amount}\\s*${unit}`));
  const atLeast = text.match(new RegExp(`(?:it nhat|toi thieu|tu)\\s*${amount}\\s*${unit}`));
  const vnd = value => Number(value.replace(',', '.')) * 1000000;
  const budget = { min: 0, max: Infinity, minExclusive: false, maxExclusive: false };
  if (range) {
    budget.min = vnd(range[1]);
    budget.max = vnd(range[2]);
  } else {
    if (below) { budget.max = vnd(below[1]); budget.maxExclusive = true; }
    else if (atMost) budget.max = vnd(atMost[1]);
    if (above) { budget.min = vnd(above[1]); budget.minExclusive = true; }
    else if (atLeast) budget.min = vnd(atLeast[1]);
    if (!below && !atMost && !above && !atLeast) return null;
  }
  return budget;
}

export function matchesBudget(price, budget) {
  if (!budget) return true;
  if (price === null || price === undefined || price === '') return false;
  const value = Number(price);
  return Number.isFinite(value) && value > 0
    && (budget.minExclusive ? value > budget.min : value >= budget.min)
    && (budget.maxExclusive ? value < budget.max : value <= budget.max);
}
