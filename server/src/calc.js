/**
 * 搭配单实时计算引擎（前后端共用同一套判定规则）
 *
 * 超限标记规则：
 * 1. 整单重量 / 预算与单据上限比较，给出整单超量；
 * 2. 按条目在搭配单中的顺序累计，累计值首次越过上限的条目及其后条目
 *    标记为「超重项 / 超预算项」（即真正把整单推过红线的条目链）；
 * 3. 单条装备自身重量 / 单价已超过对应上限时，直接标记「单件超限」。
 */

export const CATEGORY_META = {
  tent: { key: 'tent', label: '帐篷', short: '帐', weightUnit: 'g' },
  sleep: { key: 'sleep', label: '睡袋', short: '袋', weightUnit: 'g' },
  tarp: { key: 'tarp', label: '天幕', short: '幕', weightUnit: 'g' },
  stove: { key: 'stove', label: '炉具', short: '炉', weightUnit: 'g' },
};

export const SEASON_OPTIONS = [
  { value: '3', label: '三季（春 · 夏 · 秋）', temp: '0℃ 以上' },
  { value: '4', label: '四季（含初冬）', temp: '-10℃ 左右' },
  { value: 'winter', label: '严寒季（高海拔 / 冬季）', temp: '-15℃ 以下' },
];

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function toKg(g) {
  return (Number(g) || 0) / 1000;
}

/**
 * @param {Array} lines 装备行（需含 weight_g / price_yuan / qty）
 * @param {{weight_limit_g?:number, budget_limit_yuan?:number}} limits
 */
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

  const weightExceeded = wLimit > 0 && totalWeight > wLimit;
  const budgetExceeded = aLimit > 0 && totalAmount > aLimit;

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
    weight_exceeded: weightExceeded,
    budget_exceeded: budgetExceeded,
    violation_count: enriched.filter((l) => l.flags.weight || l.flags.budget).length,
    category_coverage: Object.keys(CATEGORY_META).filter((c) =>
      enriched.some((l) => l.category === c),
    ),
  };
}

/** 对比两个版本的快照行，产出 diff 行（以 gear_id 对齐） */
export function diffVersions(prevItems = [], currItems = []) {
  const prevMap = new Map(prevItems.map((i) => [i.gear_id, i]));
  const currMap = new Map(currItems.map((i) => [i.gear_id, i]));
  const rows = [];

  for (const curr of currItems) {
    const prev = prevMap.get(curr.gear_id);
    let change = 'same';
    let qtyDelta = 0;
    if (!prev) {
      change = 'added';
      qtyDelta = curr.qty;
    } else if (prev.qty !== curr.qty) {
      change = 'qty';
      qtyDelta = curr.qty - prev.qty;
    }
    rows.push({
      gear_id: curr.gear_id,
      gear_name: curr.gear_name,
      category: curr.category,
      gear_brand: curr.gear_brand,
      weight_g: curr.weight_g,
      price_yuan: curr.price_yuan,
      prev_qty: prev ? prev.qty : 0,
      curr_qty: curr.qty,
      qty_delta: qtyDelta,
      change,
      removed: false,
      prev_line_weight: prev ? prev.weight_g * prev.qty : 0,
      curr_line_weight: curr.weight_g * curr.qty,
      prev_line_amount: prev ? round2(prev.price_yuan * prev.qty) : 0,
      curr_line_amount: round2(curr.price_yuan * curr.qty),
    });
  }

  for (const prev of prevItems) {
    if (!currMap.has(prev.gear_id)) {
      rows.push({
        gear_id: prev.gear_id,
        gear_name: prev.gear_name,
        category: prev.category,
        gear_brand: prev.gear_brand,
        weight_g: prev.weight_g,
        price_yuan: prev.price_yuan,
        prev_qty: prev.qty,
        curr_qty: 0,
        qty_delta: -prev.qty,
        change: 'removed',
        removed: true,
        prev_line_weight: prev.weight_g * prev.qty,
        curr_line_weight: 0,
        prev_line_amount: round2(prev.price_yuan * prev.qty),
        curr_line_amount: 0,
      });
    }
  }

  return rows;
}
