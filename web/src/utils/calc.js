/**
 * 前端实时计算（与 server/src/calc.js 同一套规则），
 * 搭配师在搭配区增减数量/修改上限时即时刷新整单重量、预算与超限标记。
 */
export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function enrichLines(lines, limits = {}) {
  const wLimit = Number(limits.weight_limit_g) || 0;
  const aLimit = Number(limits.budget_limit_yuan) || 0;
  let cumW = 0;
  let cumA = 0;

  return (lines || []).map((l, idx) => {
    const qty = Math.max(1, Number(l.qty) || 1);
    const unitWeight = Number(l.weight_g) || 0;
    const unitPrice = Number(l.price_yuan) || 0;
    const lineWeight = unitWeight * qty;
    const lineAmount = round2(unitPrice * qty);
    cumW += lineWeight;
    cumA = round2(cumA + lineAmount);

    const singleWeightOver = wLimit > 0 && unitWeight > wLimit;
    const singleBudgetOver = aLimit > 0 && unitPrice > aLimit;
    const cumWeightBreach = wLimit > 0 && cumW > wLimit;
    const cumBudgetBreach = aLimit > 0 && cumA > aLimit;

    return {
      ...l,
      qty,
      sort_order: l.sort_order ?? idx,
      line_weight_g: lineWeight,
      line_amount_yuan: lineAmount,
      cum_weight_g: cumW,
      cum_amount_yuan: cumA,
      flags: {
        weight: singleWeightOver || cumWeightBreach,
        budget: singleBudgetOver || cumBudgetBreach,
        single_weight: singleWeightOver,
        single_budget: singleBudgetOver,
      },
    };
  });
}

export function summarize(lines, limits = {}) {
  const enriched = enrichLines(lines, limits);
  const totalWeight = enriched.reduce((s, l) => s + l.line_weight_g, 0);
  const totalAmount = round2(enriched.reduce((s, l) => s + l.line_amount_yuan, 0));
  const wLimit = Number(limits.weight_limit_g) || 0;
  const aLimit = Number(limits.budget_limit_yuan) || 0;

  return {
    lines: enriched,
    item_count: enriched.reduce((s, l) => s + l.qty, 0),
    line_count: enriched.length,
    total_weight_g: totalWeight,
    total_amount_yuan: totalAmount,
    weight_limit_g: wLimit,
    budget_limit_yuan: aLimit,
    weight_over_g: Math.max(0, totalWeight - wLimit),
    amount_over_yuan: round2(Math.max(0, totalAmount - aLimit)),
    weight_ratio: wLimit ? totalWeight / wLimit : 0,
    amount_ratio: aLimit ? totalAmount / aLimit : 0,
    weight_exceeded: wLimit > 0 && totalWeight > wLimit,
    budget_exceeded: aLimit > 0 && totalAmount > aLimit,
    violation_count: enriched.filter((l) => l.flags.weight || l.flags.budget).length,
    category_coverage: ['tent', 'sleep', 'tarp', 'stove'].filter((c) => enriched.some((l) => l.category === c)),
  };
}

export function diffVersions(prevItems = [], currItems = []) {
  const prevMap = new Map(prevItems.map((i) => [i.gear_id, i]));
  const rows = [];
  for (const curr of currItems) {
    const prev = prevMap.get(curr.gear_id);
    let change = 'same';
    let qtyDelta = 0;
    if (!prev) { change = 'added'; qtyDelta = curr.qty; }
    else if (prev.qty !== curr.qty) { change = 'qty'; qtyDelta = curr.qty - prev.qty; }
    rows.push({
      gear_id: curr.gear_id, gear_name: curr.gear_name, category: curr.category, gear_brand: curr.gear_brand,
      weight_g: curr.weight_g, price_yuan: curr.price_yuan,
      prev_qty: prev ? prev.qty : 0, curr_qty: curr.qty, qty_delta: qtyDelta,
      change, removed: false,
      prev_line_weight: prev ? prev.weight_g * prev.qty : 0,
      curr_line_weight: curr.weight_g * curr.qty,
      prev_line_amount: prev ? round2(prev.price_yuan * prev.qty) : 0,
      curr_line_amount: round2(curr.price_yuan * curr.qty),
    });
  }
  for (const prev of prevItems) {
    if (!currItems.some((c) => c.gear_id === prev.gear_id)) {
      rows.push({
        gear_id: prev.gear_id, gear_name: prev.gear_name, category: prev.category, gear_brand: prev.gear_brand,
        weight_g: prev.weight_g, price_yuan: prev.price_yuan,
        prev_qty: prev.qty, curr_qty: 0, qty_delta: -prev.qty,
        change: 'removed', removed: true,
        prev_line_weight: prev.weight_g * prev.qty, curr_line_weight: 0,
        prev_line_amount: round2(prev.price_yuan * prev.qty), curr_line_amount: 0,
      });
    }
  }
  return rows;
}
