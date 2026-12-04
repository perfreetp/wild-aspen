// API 全流程冒烟：登录 -> 装备/占用 -> 种子单超限标记 -> 建单 -> 提交 -> 退回校验 -> 改版 v2 -> 通过
const BASE = process.env.API_BASE || 'http://127.0.0.1:3001/api';
let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  ✓ ${msg}`); }
  else { fail++; console.error(`  ✗ ${msg}`); }
}
async function call(method, url, body) {
  const r = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, data };
}

console.log('1) 健康检查 / 登录');
{
  const h = await call('GET', '/health');
  ok(h.status === 200 && h.data.ok, 'health 200');
  const login = await call('POST', '/auth/login', { username: 'linxia' });
  ok(login.status === 200 && login.data.user.role === 'stylist', '搭配师登录');
  const bad = await call('POST', '/auth/login', { username: 'nobody' });
  ok(bad.status === 401, '未知账号 401');
}

console.log('2) 装备库与占用');
{
  const tents = await call('GET', '/gear?category=tent');
  ok(tents.data.gear.length === 6, '帐篷分类 6 件');
  const all = await call('GET', '/gear');
  ok(all.data.gear.length === 24, '装备总数 24');
  const occ = await call('GET', '/gear/occupancy-summary');
  const s1 = occ.data.occupancy['g-sleep-01'];
  ok(s1.used_qty === 6 && s1.stock === 5 && s1.overbooked === true, `暖巢睡袋占用 ${s1.used_qty}/库存${s1.stock} 且超占`);
  ok(s1.ref_count === 2, '暖巢被 2 张单引用');
}

console.log('3) 种子待审核单的超限标记（o-1001）');
{
  const d = await call('GET', '/orders/o-1001');
  const t = d.data.totals;
  ok(t.total_weight_g === 11180 && t.weight_exceeded && t.weight_over_g === 1180, `整单重量 ${t.total_weight_g}g 超重 ${t.weight_over_g}g`);
  ok(t.total_amount_yuan === 4223 && t.budget_exceeded && t.amount_over_yuan === 723, `整单预算 ¥${t.total_amount_yuan} 超 ¥${t.amount_over_yuan}`);
  const flags = Object.fromEntries(d.data.items.map((i) => [i.gear_id, i.flags]));
  ok(flags['g-tarp-01'].weight && flags['g-tarp-01'].budget, '天幕行被标记超重+超预算');
  ok(flags['g-stove-01'].weight && flags['g-stove-01'].budget, '炉具行被标记超重+超预算');
  ok(!flags['g-tent-01'].weight, '帐篷行未被误标');
  ok(d.data.current_version.version_no === 1 && d.data.current_version.items.length === 4, '当前快照 v1 含 4 行');
}

console.log('4) 退回单的审核原因可读（o-1002）');
{
  const d = await call('GET', '/orders/o-1002');
  ok(d.data.order.status === 'returned', 'o-1002 状态 returned');
  const ret = d.data.reviews[0];
  ok(ret.decision === 'return' && ret.reviewer_name === '陈默', '审核记录为陈默逐项退回');
  const sleepReason = ret.items.find((i) => i.gear_id === 'g-sleep-02');
  ok(sleepReason.decision === 'return' && sleepReason.reason.length > 10, '睡袋退回原因已落库');
}

console.log('5) 建单 → 提交 → 退回校验 → 改版 v2 → 通过');
let orderId;
{
  const created = await call('POST', '/orders', {
    title: '冒烟测试单', stylist_id: 'u-lin',
    capacity_persons: 2, season_level: '3', weight_limit_g: 5000, budget_limit_yuan: 1500,
    items: [{ gear_id: 'g-tent-02', qty: 1 }, { gear_id: 'g-sleep-02', qty: 2 }],
  });
  ok(created.status === 201 && created.data.order.status === 'draft', '创建草稿单');
  orderId = created.data.order.id;

  const empty = await call('POST', `/orders/${orderId}/submit`, {});
  // 草稿有 items，应成功
  ok(empty.status === 201 && empty.data.order.status === 'pending', '首次提交进入待审核 v1');
  ok(empty.data.order.current_version === 1, '版本号 = 1');

  const noReason = await call('POST', `/orders/${orderId}/review`, {
    reviewer_id: 'u-chen', decision: 'return',
    item_decisions: [{ gear_id: 'g-sleep-02', decision: 'return', reason: '' }],
  });
  ok(noReason.status === 400, '退回未填原因被拒 400');

  const ret = await call('POST', `/orders/${orderId}/review`, {
    reviewer_id: 'u-chen', decision: 'return', comment: '请调整睡袋温标',
    item_decisions: [
      { gear_id: 'g-tent-02', decision: 'keep', reason: '' },
      { gear_id: 'g-sleep-02', decision: 'return', reason: '温标不足，请换 -5℃ 羽绒睡袋' },
    ],
  });
  ok(ret.status === 201 && ret.data.order.status === 'returned', '逐项退回成功，单据 returned');

  // 审核中锁定校验：returned 可编辑；pending/approved 不可
  const edited = await call('PUT', `/orders/${orderId}`, {
    title: '冒烟测试单（改版）', capacity_persons: 2, season_level: '4',
    weight_limit_g: 6000, budget_limit_yuan: 1800,
    items: [{ gear_id: 'g-tent-02', qty: 1 }, { gear_id: 'g-sleep-01', qty: 2 }],
  });
  ok(edited.status === 200, '退回后可改版编辑');

  const resub = await call('POST', `/orders/${orderId}/submit`, { change_note: '更换羽绒睡袋并上调上限' });
  ok(resub.status === 201 && resub.data.order.current_version === 2 && resub.data.order.status === 'pending', '改版重提生成 v2');
  ok(resub.data.previous_version?.version_no === 1, '可读取上一版本 v1 用于对比');
  ok(resub.data.current_version.change_note === '更换羽绒睡袋并上调上限', '版本改动说明原样保留');

  const approve = await call('POST', `/orders/${orderId}/review`, {
    reviewer_id: 'u-chen', decision: 'approve', comment: '改版合理，通过',
  });
  ok(approve.status === 201 && approve.data.order.status === 'approved', '整单通过');
  const locked = await call('PUT', `/orders/${orderId}`, { title: 'x', items: [{ gear_id: 'g-tent-02', qty: 1 }] });
  ok(locked.status === 409, '已通过单据锁定 409');

  const detail = await call('GET', `/orders/${orderId}`);
  ok(detail.data.versions.length === 2 && detail.data.reviews.length === 2, '版本历史 2 条 + 审核记录 2 条');
}

console.log(`\n冒烟结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
