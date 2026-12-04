import { db, isoHoursAgo } from './db.js';
import { summarize } from './calc.js';

/* ---------------- 用户 ---------------- */
const USERS = [
  { id: 'u-lin', username: 'linxia', name: '林夏', role: 'stylist', title: '资深搭配师', hue: 158 },
  { id: 'u-zhou', username: 'zhouye', name: '周野', role: 'stylist', title: '搭配师', hue: 210 },
  { id: 'u-chen', username: 'chenmo', name: '陈默', role: 'manager', title: '门店店长', hue: 28 },
];

/* ---------------- 装备库（24 件，四大品类） ---------------- */
const GEARS = [
  // 帐篷 tent
  { id: 'g-tent-01', sku: 'TN-MGD-4P01', name: '山穹 4P 双层帐篷', category: 'tent', brand: '牧高笛', weight_g: 3200, price_yuan: 1299, capacity: 4, season: '3', stock: 3, hue: 152, specs: '双门双厅 · 210D 牛津布 · PU3000mm', description: '四人三季双层帐，前厅可放装备，通风与防雨均衡，适合家庭与小队周末露营。' },
  { id: 'g-tent-02', sku: 'TN-NH-2P02', name: '云巢 2P 轻量帐篷', category: 'tent', brand: '挪客', weight_g: 1850, price_yuan: 699, capacity: 2, season: '3', stock: 8, hue: 190, specs: '双人 · 铝合金杆 · 整帐 1.85kg', description: '双人三季轻量帐，搭建快速，收纳体积小，是双人出行的均衡选择。' },
  { id: 'g-tent-03', sku: 'TN-KL-3P03', name: '峰脊 3P 四季帐', category: 'tent', brand: '凯乐石', weight_g: 2680, price_yuan: 1580, capacity: 3, season: '4', stock: 2, hue: 222, specs: '三人四季 · 雪裙 · 抗风 6 级', description: '带雪裙的四季帐，抗风保暖，适合高海拔与初冬营地。' },
  { id: 'g-tent-04', sku: 'TN-MGD-6P04', name: '星野 6P 客厅帐', category: 'tent', brand: '牧高笛', weight_g: 6800, price_yuan: 1899, capacity: 6, season: '3', stock: 1, hue: 168, specs: '六人 · 一室一厅 · 大空间', description: '六人家庭客厅帐，直立空间充足，适合车队式营地与亲子团。' },
  { id: 'g-tent-05', sku: 'TN-3F-1P05', name: '蝉翼 1P 徒步帐', category: 'tent', brand: '三峰出', weight_g: 980, price_yuan: 459, capacity: 1, season: '3', stock: 12, hue: 96, specs: '单人 · 超轻 · 双硅面料', description: '不到 1kg 的单人徒步帐，背负友好，适合轻量化徒步路线。' },
  { id: 'g-tent-06', sku: 'TN-TF-2P06', name: '雾岭 2P 隧道帐', category: 'tent', brand: '自由之魂', weight_g: 2450, price_yuan: 1120, capacity: 2, season: '4', stock: 4, hue: 205, specs: '双人隧道 · 大前厅 · 四季可用', description: '隧道结构带来更大前庭，可在帐内烹煮与整理装备。' },

  // 睡袋 sleep
  { id: 'g-sleep-01', sku: 'SL-BB-D501', name: '暖巢 -5℃ 羽绒睡袋', category: 'sleep', brand: '黑冰', weight_g: 1450, price_yuan: 499, capacity: 1, season: '4', stock: 5, hue: 218, specs: '舒适温标 -5℃ · 700FP 鸭绒 · 木乃伊', description: '700 蓬鸭绒木乃伊睡袋，温标扎实，三季末至初冬适用。' },
  { id: 'g-sleep-02', sku: 'SL-NH-P502', name: '晨曦 +5℃ 棉睡袋', category: 'sleep', brand: '挪客', weight_g: 1180, price_yuan: 229, capacity: 1, season: '3', stock: 15, hue: 200, specs: '舒适温标 +5℃ · 中空棉 · 信封式', description: '信封式棉睡袋，可展开当被子，适合春夏秋温和营地。' },
  { id: 'g-sleep-03', sku: 'SL-BB-D1503', name: '极地 -15℃ 羽绒睡袋', category: 'sleep', brand: '黑冰', weight_g: 1980, price_yuan: 899, capacity: 1, season: 'winter', stock: 3, hue: 240, specs: '极限温标 -15℃ · 800FP 鹅绒', description: '高蓬鹅绒严寒睡袋，适合冬季露营与高海拔线路。' },
  { id: 'g-sleep-04', sku: 'SL-MGD-E004', name: '露营信封睡袋 0℃', category: 'sleep', brand: '牧高笛', weight_g: 1600, price_yuan: 199, capacity: 1, season: '3', stock: 20, hue: 185, specs: '舒适温标 0℃ · 可拼接双人', description: '入门信封睡袋，两条可拼接成双人袋，亲子友好。' },
  { id: 'g-sleep-05', sku: 'SL-HR-D1005', name: '轻羽 -10℃ 木乃伊', category: 'sleep', brand: '天石', weight_g: 1280, price_yuan: 629, capacity: 1, season: '4', stock: 5, hue: 225, specs: '舒适温标 -10℃ · 650FP 羽绒', description: '轻量化羽绒睡袋，压缩后体积小，兼顾保暖与背负。' },
  { id: 'g-sleep-06', sku: 'SL-NH-K106', name: '小童 +10℃ 睡袋', category: 'sleep', brand: '挪客', weight_g: 720, price_yuan: 159, capacity: 1, season: '3', stock: 10, hue: 320, specs: '儿童尺寸 · +10℃ · 可成长拉链', description: '专为儿童设计的轻量睡袋，可爱配色，适合亲子夏秋季。' },

  // 天幕 tarp
  { id: 'g-tarp-01', sku: 'TP-MGD-B601', name: '云庇 6m 黑胶天幕', category: 'tarp', brand: '牧高笛', weight_g: 1900, price_yuan: 599, capacity: 8, season: '3', stock: 4, hue: 38, specs: '6m 六角 · 黑胶防晒 UPF50+ · 含杆', description: '大尺寸黑胶天幕，遮阳防雨面积大，是团队营地的中心。' },
  { id: 'g-tarp-02', sku: 'TP-NH-S452', name: '轻风 4.5m 涂银天幕', category: 'tarp', brand: '挪客', weight_g: 1150, price_yuan: 329, capacity: 4, season: '3', stock: 9, hue: 45, specs: '4.5m 方形 · 涂银隔热 · 含杆', description: '中等尺寸涂银天幕，重量与遮蔽面积平衡，适合 2-4 人。' },
  { id: 'g-tarp-03', sku: 'TP-3F-O503', name: '山脊 5m 八角天幕', category: 'tarp', brand: '三峰出', weight_g: 1480, price_yuan: 469, capacity: 6, season: '3', stock: 6, hue: 30, specs: '5m 八角 · 150D 牛津 · 多挂点', description: '八角多挂点设计，可变换多种搭建形态，风阻表现好。' },
  { id: 'g-tarp-04', sku: 'TP-TF-B334', name: '钛黑胶 3×3 小天幕', category: 'tarp', brand: '自由之魂', weight_g: 860, price_yuan: 289, capacity: 2, season: '3', stock: 7, hue: 55, specs: '3×3m · 钛黑胶 · 超轻', description: '小尺寸钛黑胶天幕，双人轻量化营地的遮阳选择。' },
  { id: 'g-tarp-05', sku: 'TP-MGD-S525', name: '天幕杆套装 5.2m', category: 'tarp', brand: '牧高笛', weight_g: 2300, price_yuan: 729, capacity: 6, season: '3', stock: 3, hue: 25, specs: '5.2m 蝶形 · 黑胶 · 双杆套装', description: '含两根加粗天幕杆的完整套装，搭建稳固，适合大风营地。' },
  { id: 'g-tarp-06', sku: 'TP-JX-U366', name: '飘云 3.6m 超轻天幕', category: 'tarp', brand: '静星', weight_g: 640, price_yuan: 259, capacity: 2, season: '3', stock: 11, hue: 70, specs: '3.6m · 20D 硅布 · 仅 640g', description: '超轻硅布天幕，徒步与骑行露营的遮阳首选。' },

  // 炉具 stove
  { id: 'g-stove-01', sku: 'ST-FM-S2801', name: '焱峰 分体炉头', category: 'stove', brand: '火枫', weight_g: 280, price_yuan: 329, capacity: 1, season: 'all', stock: 8, hue: 12, specs: '分体式 · 3200W · 稳压 · 兼容多气罐', description: '经典分体炉头，火力猛且稳，支架展开后可承大锅。' },
  { id: 'g-stove-02', sku: 'ST-FM-P4202', name: '擎天 大功率炉', category: 'stove', brand: '火枫', weight_g: 420, price_yuan: 459, capacity: 4, season: 'all', stock: 5, hue: 8, specs: '一体式 · 4200W · 预燃管 · 团建蒸煮', description: '大功率一体炉，适合多人团队快速烧水与火锅。' },
  { id: 'g-stove-03', sku: 'ST-IW-C1253', name: '劲风 卡式炉', category: 'stove', brand: '岩谷', weight_g: 1250, price_yuan: 268, capacity: 4, season: 'all', stock: 12, hue: 0, specs: '卡式气 · 3.5kW · 过压保护', description: '家用卡式炉结构，操作简单安全，适合亲子与营地餐。' },
  { id: 'g-stove-04', sku: 'ST-FM-L0954', name: '轻羽 一体轻量化炉头', category: 'stove', brand: '火枫', weight_g: 95, price_yuan: 189, capacity: 1, season: 'all', stock: 14, hue: 18, specs: '一体式 · 2900W · 仅 95g', description: '极致轻量一体炉头，徒步背包客的标准配置。' },
  { id: 'g-stove-05', sku: 'ST-BD-F2605', name: '黑鹿 折叠焚火台', category: 'stove', brand: '黑鹿', weight_g: 2600, price_yuan: 399, capacity: 6, season: 'all', stock: 4, hue: 20, specs: '折叠不锈钢 · 柴炭两用 · 含收纳袋', description: '折叠焚火台，可烧柴可放炭，围炉煮茶与篝火氛围必备。' },
  { id: 'g-stove-06', sku: 'ST-FM-K7606', name: '炉锅套装（炉头+套锅）', category: 'stove', brand: '火枫', weight_g: 760, price_yuan: 569, capacity: 2, season: 'all', stock: 6, hue: 14, specs: '炉头 + 1.2L 锅 + 0.8L 壶', description: '炉具与套锅一体化套装，开箱即可做两餐，收纳紧凑。' },
];

/* ---------------- 单据种子 ----------------
 * items: [gearId, qty, sortOrder]
 * review?: { decision, comment, atHoursAgo, items: [{gearId, decision, reason}] }
 * versionNote 为首个版本说明；submittedHoursAgo 控制提交时间。
 */
const ORDERS = [
  {
    id: 'o-1001', code: 'DP-20261205-001', title: '秋日进山 · 四人周末套装',
    stylist: 'u-lin', status: 'pending',
    capacity_persons: 4, season_level: '3', weight_limit_g: 10000, budget_limit_yuan: 3500,
    createdHoursAgo: 7, submittedHoursAgo: 3,
    note: '四人三季进山：山穹4P + 四件 -5℃ 羽绒袋 + 6m 黑胶天幕 + 分体炉',
    items: [
      ['g-tent-01', 1],
      ['g-sleep-01', 4],
      ['g-tarp-01', 1],
      ['g-stove-01', 1],
    ],
  },
  {
    id: 'o-1002', code: 'DP-20261204-002', title: '湖边亲子 · 双人露营',
    stylist: 'u-lin', status: 'returned',
    capacity_persons: 2, season_level: '3', weight_limit_g: 9000, budget_limit_yuan: 2600,
    createdHoursAgo: 30, submittedHoursAgo: 26,
    note: '亲子湖边两日：云巢2P + 两件 +5℃ 棉睡袋 + 八角天幕 + 卡式炉',
    items: [
      ['g-tent-02', 1],
      ['g-sleep-02', 2],
      ['g-tarp-03', 1],
      ['g-stove-03', 1],
    ],
    review: {
      decision: 'return', atHoursAgo: 20, reviewer: 'u-chen',
      comment: '整体搭配结构合理，但夜间湖边降温明显，两项需按意见调整后改版重提。',
      items: [
        { gearId: 'g-tent-02', decision: 'keep', reason: '' },
        { gearId: 'g-sleep-02', decision: 'return', reason: '季节档位为三季，但湖边夜间接近 0℃，两件 +5℃ 棉睡袋温标不足，请更换为 -5℃ 羽绒睡袋（暖巢），并注意该款当前库存被多张单占用。' },
        { gearId: 'g-tarp-03', decision: 'keep', reason: '' },
        { gearId: 'g-stove-03', decision: 'return', reason: '卡式炉自重 1.25kg 偏重，且气罐接口与门店主推系列不一致，请改为轻量一体炉头（轻羽 95g）或分体炉头（焱峰）。' },
      ],
    },
  },
  {
    id: 'o-1003', code: 'DP-20261203-003', title: '轻装徒步 · 一人两日',
    stylist: 'u-zhou', status: 'approved',
    capacity_persons: 1, season_level: '4', weight_limit_g: 5000, budget_limit_yuan: 2200,
    createdHoursAgo: 56, submittedHoursAgo: 52,
    note: '单人轻量化：蝉翼1P + 两件暖巢（备用/拼用）+ 飘云天幕 + 轻羽炉头',
    items: [
      ['g-tent-05', 1],
      ['g-sleep-01', 2],
      ['g-tarp-06', 1],
      ['g-stove-04', 1],
    ],
    review: {
      decision: 'approve', atHoursAgo: 46, reviewer: 'u-chen',
      comment: '重量与预算均在红线内，品类覆盖完整，同意出库。注意暖巢库存与 DP-20261205-001 叠加后已超备货，建议补货。',
      items: [
        { gearId: 'g-tent-05', decision: 'keep', reason: '' },
        { gearId: 'g-sleep-01', decision: 'keep', reason: '' },
        { gearId: 'g-tarp-06', decision: 'keep', reason: '' },
        { gearId: 'g-stove-04', decision: 'keep', reason: '' },
      ],
    },
  },
  {
    id: 'o-1004', code: 'DP-20261205-004', title: '山脊徒步 · 一人轻装（草稿）',
    stylist: 'u-lin', status: 'draft',
    capacity_persons: 1, season_level: '4', weight_limit_g: 4000, budget_limit_yuan: 1600,
    createdHoursAgo: 5, submittedHoursAgo: 0,
    note: '',
    items: [
      ['g-tent-05', 1],
      ['g-sleep-05', 1],
      ['g-tarp-04', 1],
      ['g-stove-04', 1],
    ],
  },
  {
    id: 'o-1005', code: 'DP-20261205-005', title: '冬令营 · 六人团队装备',
    stylist: 'u-zhou', status: 'pending',
    capacity_persons: 6, season_level: 'winter', weight_limit_g: 18000, budget_limit_yuan: 8000,
    createdHoursAgo: 3, submittedHoursAgo: 0.7,
    note: '六人冬令营：星野6P + 六件极地 -15℃ + 5.2m 杆套装天幕 + 两台擎天炉',
    items: [
      ['g-tent-04', 1],
      ['g-sleep-03', 6],
      ['g-tarp-05', 1],
      ['g-stove-02', 2],
    ],
  },
];

export function seedDatabase(force = false) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0 && !force) {
    console.log('[seed] 数据已存在，跳过播种');
    return;
  }

  const tx = db.exec.bind(db);
  db.exec('BEGIN');
  try {
    if (force) {
      for (const t of ['review_items', 'reviews', 'order_version_items', 'order_versions', 'order_items', 'orders', 'gear', 'users']) {
        db.exec(`DELETE FROM ${t}`);
      }
    }

    const insUser = db.prepare('INSERT INTO users (id, username, name, role, title, hue) VALUES (?,?,?,?,?,?)');
    for (const u of USERS) insUser.run(u.id, u.username, u.name, u.role, u.title, u.hue);

    const insGear = db.prepare(`
      INSERT INTO gear (id, sku, name, category, brand, weight_g, price_yuan, capacity, season, stock, specs, description, hue)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const g of GEARS) {
      insGear.run(g.id, g.sku, g.name, g.category, g.brand, g.weight_g, g.price_yuan,
        g.capacity, g.season, g.stock, g.specs, g.description, g.hue);
    }

    const gearById = new Map(GEARS.map((g) => [g.id, g]));
    const insOrder = db.prepare(`
      INSERT INTO orders (id, code, title, stylist_id, status, capacity_persons, season_level,
        weight_limit_g, budget_limit_yuan, current_version, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insItem = db.prepare(`
      INSERT INTO order_items (order_id, gear_id, qty, sort_order) VALUES (?,?,?,?)`);
    const insVer = db.prepare(`
      INSERT INTO order_versions (id, order_id, version_no, change_note, created_by, created_by_name,
        weight_limit_g, budget_limit_yuan, total_weight_g, total_amount_yuan, weight_over_g, amount_over_yuan, item_count, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const insVItem = db.prepare(`
      INSERT INTO order_version_items (version_id, gear_id, gear_name, category, gear_brand,
        weight_g, price_yuan, qty, sort_order) VALUES (?,?,?,?,?,?,?,?,?)`);
    const insReview = db.prepare(`
      INSERT INTO reviews (id, order_id, version_no, reviewer_id, reviewer_name, decision, comment, created_at)
      VALUES (?,?,?,?,?,?,?,?)`);
    const insRItem = db.prepare(`
      INSERT INTO review_items (review_id, gear_id, gear_name, decision, reason) VALUES (?,?,?,?,?)`);
    const userById = new Map(USERS.map((u) => [u.id, u]));

    for (const o of ORDERS) {
      const created = isoHoursAgo(o.createdHoursAgo);
      const updated = o.review ? isoHoursAgo(o.review.atHoursAgo) : isoHoursAgo(o.submittedHoursAgo || o.createdHoursAgo);
      const versionNo = o.status === 'draft' ? 0 : 1;
      insOrder.run(o.id, o.code, o.title, o.stylist, o.status, o.capacity_persons, o.season_level,
        o.weight_limit_g, o.budget_limit_yuan, versionNo, created, updated);

      o.items.forEach(([gearId, qty], i) => insItem.run(o.id, gearId, qty, i));

      if (versionNo >= 1) {
        const lines = o.items.map(([gearId, qty], i) => {
          const g = gearById.get(gearId);
          return { gear_id: gearId, gear_name: g.name, category: g.category, gear_brand: g.brand,
            weight_g: g.weight_g, price_yuan: g.price_yuan, qty, sort_order: i };
        });
        const sum = summarize(lines, { weight_limit_g: o.weight_limit_g, budget_limit_yuan: o.budget_limit_yuan });
        const verId = `ver-${o.id}-v1`;
        const submittedAt = isoHoursAgo(o.submittedHoursAgo);
        const stylist = userById.get(o.stylist);
        insVer.run(verId, o.id, 1, o.note || '首次提交', o.stylist, stylist.name,
          o.weight_limit_g, o.budget_limit_yuan,
          sum.total_weight_g, sum.total_amount_yuan, sum.weight_over_g, sum.amount_over_yuan,
          sum.item_count, submittedAt);
        lines.forEach((l) => insVItem.run(verId, l.gear_id, l.gear_name, l.category, l.gear_brand,
          l.weight_g, l.price_yuan, l.qty, l.sort_order));

        if (o.review) {
          const r = o.review;
          const reviewId = `rev-${o.id}-1`;
          const reviewer = userById.get(r.reviewer);
          insReview.run(reviewId, o.id, 1, r.reviewer, reviewer.name, r.decision, r.comment, isoHoursAgo(r.atHoursAgo));
          for (const ri of r.items) {
            const g = gearById.get(ri.gearId);
            insRItem.run(reviewId, ri.gearId, g.name, ri.decision, ri.reason);
          }
        }
      }
    }

    db.exec('COMMIT');
    console.log(`[seed] 播种完成：${USERS.length} 用户 / ${GEARS.length} 装备 / ${ORDERS.length} 搭配单`);
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
