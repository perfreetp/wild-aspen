import { Router } from 'express';
import { db, nowIso, genId } from './db.js';
import { summarize } from './calc.js';

export const api = Router();

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const PUBLIC_USER = (u) => (u ? { id: u.id, username: u.username, name: u.name, role: u.role, title: u.title, hue: u.hue } : null);

/* ---------------- 健康检查 / 认证 ---------------- */
api.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'camp-collab-api', time: nowIso() });
});

api.get('/users', (_req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY role, id').all();
  res.json({ users: users.map(PUBLIC_USER) });
});

api.post('/auth/login', wrap((req, res) => {
  const { username, user_id } = req.body || {};
  let user = null;
  if (user_id) user = db.prepare('SELECT * FROM users WHERE id=?').get(user_id);
  else if (username) user = db.prepare('SELECT * FROM users WHERE username=?').get(String(username).trim());
  if (!user) return res.status(401).json({ error: '账号不存在，请使用演示账号登录' });
  res.json({ user: PUBLIC_USER(user) });
}));

/* ---------------- 装备库 ---------------- */
api.get('/gear', wrap((req, res) => {
  const { category, q, season } = req.query;
  const where = [];
  const params = [];
  if (category && category !== 'all') { where.push('category = ?'); params.push(category); }
  if (season && season !== 'all') { where.push("(season = ? OR season = 'all')"); params.push(season); }
  if (q) {
    where.push('(name LIKE ? OR brand LIKE ? OR sku LIKE ? OR specs LIKE ?)');
    const kw = `%${String(q).trim()}%`;
    params.push(kw, kw, kw, kw);
  }
  const sql = `SELECT * FROM gear ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY category, id`;
  res.json({ gear: db.prepare(sql).all(...params) });
}));

function occupancyForGear(gearId, excludeOrderId = null) {
  const rows = db.prepare(`
    SELECT oi.order_id, oi.qty, o.code, o.title, o.status, o.current_version, o.updated_at,
           u.name AS stylist_name
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN users u ON u.id = o.stylist_id
    WHERE oi.gear_id = ?
      AND (? IS NULL OR oi.order_id <> ?)
    ORDER BY o.updated_at DESC`).all(gearId, excludeOrderId, excludeOrderId);
  const gear = db.prepare('SELECT stock, name FROM gear WHERE id=?').get(gearId);
  const usedQty = rows.reduce((s, r) => s + r.qty, 0);
  const activeStatuses = ['pending', 'approved', 'returned'];
  const activeQty = rows.filter((r) => activeStatuses.includes(r.status)).reduce((s, r) => s + r.qty, 0);
  return {
    gear_id: gearId,
    stock: gear?.stock ?? 0,
    used_qty: usedQty,
    active_qty: activeQty,
    ref_count: rows.length,
    overbooked: usedQty > (gear?.stock ?? 0),
    refs: rows,
  };
}

api.get('/gear/occupancy-summary', wrap((_req, res) => {
  const gears = db.prepare('SELECT id FROM gear').all();
  const map = {};
  for (const g of gears) map[g.id] = occupancyForGear(g.id);
  res.json({ occupancy: map });
}));

api.get('/gear/:id/occupancy', wrap((req, res) => {
  const gear = db.prepare('SELECT * FROM gear WHERE id=?').get(req.params.id);
  if (!gear) return res.status(404).json({ error: '装备不存在' });
  res.json({ gear, occupancy: occupancyForGear(req.params.id, req.query.excludeOrderId || null) });
}));

/* ---------------- 统计 ---------------- */
api.get('/stats', wrap((req, res) => {
  const { user_id } = req.query;
  const user = user_id ? db.prepare('SELECT * FROM users WHERE id=?').get(user_id) : null;
  const scope = user?.role === 'stylist'
    ? { where: 'stylist_id = ?', params: [user.id] }
    : { where: '1=1', params: [] };

  const statusRows = db.prepare(
    `SELECT status, COUNT(*) AS c FROM orders WHERE ${scope.where} GROUP BY status`,
  ).all(...scope.params);
  const counts = { draft: 0, pending: 0, approved: 0, returned: 0, total: 0 };
  for (const r of statusRows) counts[r.status] = r.c;
  counts.total = counts.draft + counts.pending + counts.approved + counts.returned;

  const alerts = db.prepare('SELECT id FROM gear').all()
    .map((g) => occupancyForGear(g.id))
    .filter((o) => o.ref_count >= 2 || o.overbooked)
    .sort((a, b) => (b.overbooked ? 1 : 0) - (a.overbooked ? 1 : 0) || b.ref_count - a.ref_count);

  const pendingOrders = db.prepare(
    `SELECT o.id, o.code, o.title, o.updated_at, u.name AS stylist_name,
       o.capacity_persons, o.season_level, o.weight_limit_g, o.budget_limit_yuan, o.current_version
     FROM orders o JOIN users u ON u.id = o.stylist_id
     WHERE o.status = 'pending' ORDER BY o.updated_at DESC`,
  ).all();

  res.json({ counts, occupancy_alerts: alerts, pending_orders: pendingOrders, user: PUBLIC_USER(user) });
}));

/* ---------------- 单据序列化 ---------------- */
function compactSummary(s) {
  return {
    total_weight_g: s.total_weight_g,
    total_amount_yuan: s.total_amount_yuan,
    item_count: s.item_count,
    line_count: s.line_count,
    weight_limit_g: s.weight_limit_g,
    budget_limit_yuan: s.budget_limit_yuan,
    weight_over_g: s.weight_over_g,
    amount_over_yuan: s.amount_over_yuan,
    weight_ratio: s.weight_ratio,
    amount_ratio: s.amount_ratio,
    weight_exceeded: s.weight_exceeded,
    budget_exceeded: s.budget_exceeded,
    violation_count: s.violation_count,
    category_coverage: s.category_coverage,
  };
}

function listOrder(row) {
  const itemRows = db.prepare(`
    SELECT oi.gear_id, oi.qty, oi.sort_order, g.name, g.category, g.weight_g, g.price_yuan
    FROM order_items oi JOIN gear g ON g.id = oi.gear_id
    WHERE oi.order_id = ? ORDER BY oi.sort_order, oi.id`).all(row.id);
  const sum = summarize(itemRows, row);
  const stylist = db.prepare('SELECT name FROM users WHERE id=?').get(row.stylist_id);
  return { ...row, stylist_name: stylist?.name ?? '', totals: compactSummary(sum) };
}

function versionWithItems(v) {
  if (!v) return null;
  const items = db.prepare('SELECT * FROM order_version_items WHERE version_id=? ORDER BY sort_order, id').all(v.id);
  const limits = { weight_limit_g: v.weight_limit_g, budget_limit_yuan: v.budget_limit_yuan };
  const summary = compactSummary(summarize(items, limits));
  return { ...v, items, summary };
}

function orderDetail(id) {
  const order = db.prepare(`
    SELECT o.*, u.name AS stylist_name, u.role AS stylist_role, u.title AS stylist_title
    FROM orders o JOIN users u ON u.id = o.stylist_id WHERE o.id=?`).get(id);
  if (!order) return null;

  const itemRows = db.prepare(`
    SELECT oi.id AS line_id, oi.gear_id, oi.qty, oi.sort_order,
      g.sku, g.name, g.category, g.brand, g.weight_g, g.price_yuan,
      g.capacity, g.season, g.stock, g.specs, g.description, g.hue
    FROM order_items oi JOIN gear g ON g.id = oi.gear_id
    WHERE oi.order_id = ? ORDER BY oi.sort_order, oi.id`).all(id);

  const totals = summarize(itemRows, order);
  const versions = db.prepare('SELECT * FROM order_versions WHERE order_id=? ORDER BY version_no DESC').all(id);
  // 每个版本都附带不可变快照行，供详情页版本时间线切换查看任意历史版本
  for (const v of versions) {
    v.items = db.prepare('SELECT * FROM order_version_items WHERE version_id=? ORDER BY sort_order, id').all(v.id);
  }
  const currentVersion = versions.find((v) => v.version_no === order.current_version) || null;
  const previousVersion = versions.find((v) => v.version_no === order.current_version - 1) || null;

  const reviews = db.prepare('SELECT * FROM reviews WHERE order_id=? ORDER BY created_at DESC').all(id);
  for (const r of reviews) {
    r.items = db.prepare('SELECT * FROM review_items WHERE review_id=?').all(r.id);
  }

  const occupancy = {};
  for (const it of itemRows) occupancy[it.gear_id] = occupancyForGear(it.gear_id, id);

  const latestReturnReview = reviews.find((r) => r.decision === 'return') || null;

  return {
    order,
    items: totals.lines,
    totals: compactSummary(totals),
    versions,
    current_version: versionWithItems(currentVersion),
    previous_version: versionWithItems(previousVersion),
    reviews,
    latest_return_review: latestReturnReview,
    occupancy,
  };
}

/* ---------------- 单据列表 / 详情 ---------------- */
api.get('/orders', wrap((req, res) => {
  const { status, stylist_id, q } = req.query;
  const where = [];
  const params = [];
  if (status && status !== 'all') { where.push('o.status = ?'); params.push(status); }
  if (stylist_id) { where.push('o.stylist_id = ?'); params.push(stylist_id); }
  if (q) { where.push('(o.code LIKE ? OR o.title LIKE ?)'); const kw = `%${q}%`; params.push(kw, kw); }
  const rows = db.prepare(`
    SELECT o.* FROM orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.updated_at DESC`).all(...params);
  res.json({ orders: rows.map(listOrder) });
}));

api.get('/orders/:id', wrap((req, res) => {
  const detail = orderDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: '搭配单不存在' });
  res.json(detail);
}));

/* ---------------- 创建 / 编辑搭配单 ---------------- */
function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const merged = new Map();
  for (const it of rawItems) {
    const gearId = String(it.gear_id || '');
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    if (!gearId) continue;
    merged.set(gearId, (merged.get(gearId) || 0) + qty);
  }
  const valid = [];
  let sort = 0;
  for (const [gearId, qty] of merged) {
    const gear = db.prepare('SELECT id FROM gear WHERE id=?').get(gearId);
    if (gear) valid.push({ gear_id: gearId, qty: Math.min(99, qty), sort_order: sort++ });
  }
  return valid;
}

function readOrderBody(body) {
  const title = String(body.title || '').trim();
  const capacity = Math.max(1, Math.min(20, parseInt(body.capacity_persons, 10) || 2));
  const season = ['3', '4', 'winter'].includes(String(body.season_level)) ? String(body.season_level) : '3';
  const weightLimit = Math.max(500, Math.min(200000, parseInt(body.weight_limit_g, 10) || 12000));
  const budgetLimit = Math.max(100, Math.min(1000000, Number(body.budget_limit_yuan) || 3000));
  return { title, capacity, season, weightLimit, budgetLimit };
}

function dateStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

api.post('/orders', wrap((req, res) => {
  const b = readOrderBody(req.body || {});
  if (!b.title) return res.status(400).json({ error: '请填写搭配单标题' });
  const stylist = db.prepare("SELECT * FROM users WHERE id=? AND role='stylist'").get(req.body.stylist_id);
  if (!stylist) return res.status(400).json({ error: '搭配师账号无效' });
  const items = normalizeItems(req.body.items);
  if (items.length === 0) return res.status(400).json({ error: '请至少加入一件装备' });

  const seq = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c + 1;
  const id = genId('o');
  const code = `DP-${dateStamp()}-${String(seq).padStart(3, '0')}`;
  const ts = nowIso();

  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO orders (id, code, title, stylist_id, status, capacity_persons, season_level,
      weight_limit_g, budget_limit_yuan, current_version, created_at, updated_at)
      VALUES (?,?,?,?, 'draft', ?,?,?,?, 0, ?, ?)`)
      .run(id, code, b.title, stylist.id, b.capacity, b.season, b.weightLimit, b.budgetLimit, ts, ts);
    const ins = db.prepare('INSERT INTO order_items (order_id, gear_id, qty, sort_order) VALUES (?,?,?,?)');
    for (const it of items) ins.run(id, it.gear_id, it.qty, it.sort_order);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  res.status(201).json(orderDetail(id));
}));

api.put('/orders/:id', wrap((req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '搭配单不存在' });
  if (['pending', 'approved'].includes(order.status)) {
    return res.status(409).json({ error: '单据已提交/通过，内容已锁定；退回后才可改版' });
  }
  const b = readOrderBody(req.body || {});
  if (!b.title) return res.status(400).json({ error: '请填写搭配单标题' });
  const items = normalizeItems(req.body.items);
  if (items.length === 0) return res.status(400).json({ error: '请至少保留一件装备' });

  const ts = nowIso();
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE orders SET title=?, capacity_persons=?, season_level=?, weight_limit_g=?,
      budget_limit_yuan=?, updated_at=? WHERE id=?`)
      .run(b.title, b.capacity, b.season, b.weightLimit, b.budgetLimit, ts, order.id);
    db.prepare('DELETE FROM order_items WHERE order_id=?').run(order.id);
    const ins = db.prepare('INSERT INTO order_items (order_id, gear_id, qty, sort_order) VALUES (?,?,?,?)');
    for (const it of items) ins.run(order.id, it.gear_id, it.qty, it.sort_order);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  res.json(orderDetail(order.id));
}));

/* ---------------- 提交审核：生成不可变版本快照 ---------------- */
api.post('/orders/:id/submit', wrap((req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '搭配单不存在' });
  if (order.status === 'pending') return res.status(409).json({ error: '该单据已在待审核队列，请勿重复提交' });
  if (order.status === 'approved') return res.status(409).json({ error: '单据已审核通过' });

  const itemRows = db.prepare(`
    SELECT oi.gear_id, oi.qty, oi.sort_order, g.name, g.category, g.brand, g.weight_g, g.price_yuan
    FROM order_items oi JOIN gear g ON g.id = oi.gear_id
    WHERE oi.order_id=? ORDER BY oi.sort_order, oi.id`).all(order.id);
  if (itemRows.length === 0) return res.status(400).json({ error: '搭配单为空，无法提交' });

  const sum = summarize(itemRows, order);
  const versionNo = order.current_version + 1;
  const versionId = genId('ver');
  const ts = nowIso();
  const changeNote = String(req.body?.change_note || '').trim() ||
    (versionNo === 1 ? '首次提交审核' : `第 ${versionNo} 版改版重提`);

  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO order_versions (id, order_id, version_no, change_note, created_by, created_by_name,
      weight_limit_g, budget_limit_yuan, total_weight_g, total_amount_yuan, weight_over_g, amount_over_yuan,
      item_count, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(versionId, order.id, versionNo, changeNote, order.stylist_id,
        db.prepare('SELECT name FROM users WHERE id=?').get(order.stylist_id).name,
        order.weight_limit_g, order.budget_limit_yuan,
        sum.total_weight_g, sum.total_amount_yuan, sum.weight_over_g, sum.amount_over_yuan,
        sum.item_count, ts);
    const insV = db.prepare(`INSERT INTO order_version_items (version_id, gear_id, gear_name, category,
      gear_brand, weight_g, price_yuan, qty, sort_order) VALUES (?,?,?,?,?,?,?,?,?)`);
    itemRows.forEach((l) => insV.run(versionId, l.gear_id, l.name, l.category, l.brand,
      l.weight_g, l.price_yuan, l.qty, l.sort_order));
    db.prepare("UPDATE orders SET status='pending', current_version=?, updated_at=? WHERE id=?")
      .run(versionNo, ts, order.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  res.status(201).json(orderDetail(order.id));
}));

/* ---------------- 店长审核：整单通过 / 逐项退回 ---------------- */
api.post('/orders/:id/review', wrap((req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '搭配单不存在' });
  if (order.status !== 'pending') return res.status(409).json({ error: '该单据当前不在待审核状态' });

  const reviewer = db.prepare("SELECT * FROM users WHERE id=? AND role='manager'").get(req.body?.reviewer_id);
  if (!reviewer) return res.status(400).json({ error: '店长账号无效' });

  const decision = req.body?.decision === 'approve' ? 'approve' : 'return';
  const comment = String(req.body?.comment || '').trim();
  const rawDecisions = Array.isArray(req.body?.item_decisions) ? req.body.item_decisions : [];
  const decisionMap = new Map(rawDecisions.map((d) => [String(d.gear_id), d]));

  const versionItems = db.prepare('SELECT * FROM order_version_items WHERE version_id=(SELECT id FROM order_versions WHERE order_id=? AND version_no=?) ORDER BY sort_order, id')
    .all(order.id, order.current_version);
  if (versionItems.length === 0) return res.status(409).json({ error: '缺少提交快照，无法审核' });

  const itemVerdicts = versionItems.map((vi) => {
    const d = decisionMap.get(vi.gear_id);
    const verdict = d?.decision === 'return' ? 'return' : 'keep';
    const reason = String(d?.reason || '').trim();
    return { gear_id: vi.gear_id, gear_name: vi.gear_name, decision: verdict, reason };
  });
  const returned = itemVerdicts.filter((v) => v.decision === 'return');

  if (decision === 'return') {
    if (returned.length === 0) return res.status(400).json({ error: '逐项退回请至少勾选一个条目' });
    const missing = returned.find((v) => !v.reason);
    if (missing) return res.status(400).json({ error: `请为退回条目「${missing.gear_name}」填写退回原因` });
  }

  const reviewId = genId('rev');
  const ts = nowIso();
  const nextStatus = decision === 'approve' ? 'approved' : 'returned';

  db.exec('BEGIN');
  try {
    db.prepare(`INSERT INTO reviews (id, order_id, version_no, reviewer_id, reviewer_name, decision, comment, created_at)
      VALUES (?,?,?,?,?,?,?,?)`)
      .run(reviewId, order.id, order.current_version, reviewer.id, reviewer.name, decision, comment, ts);
    const insRI = db.prepare('INSERT INTO review_items (review_id, gear_id, gear_name, decision, reason) VALUES (?,?,?,?,?)');
    for (const v of itemVerdicts) insRI.run(reviewId, v.gear_id, v.gear_name, v.decision, v.reason);
    db.prepare('UPDATE orders SET status=?, updated_at=? WHERE id=?').run(nextStatus, ts, order.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  res.status(201).json(orderDetail(order.id));
}));
