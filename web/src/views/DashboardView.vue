<template>
  <div class="cp-page dashboard" v-loading="loading">
    <!-- 欢迎行 -->
    <div class="dash-hello">
      <div>
        <h2 class="dash-hello__title">{{ greeting }}，{{ session.user?.name }}</h2>
        <p class="dash-hello__sub">
          {{ session.isManager ? '今日待审核单据与占用预警一览，点击卡片进入审核。' : '从装备库挑选装备组单，实时核算重量预算，提交后由店长审核。' }}
        </p>
      </div>
      <div class="dash-hello__actions">
        <el-button v-if="session.isStylist" type="primary" size="large" :icon="Plus" @click="router.push('/builder/new')">
          新建搭配单
        </el-button>
        <el-button v-if="session.isManager" type="primary" size="large" :icon="Checked" @click="router.push('/review')">
          进入审核台
        </el-button>
        <el-button size="large" :icon="Goods" @click="router.push('/catalog')">浏览装备库</el-button>
      </div>
    </div>

    <!-- 统计卡片 -->
    <div class="cp-grid cp-grid-4 dash-stats">
      <div v-for="c in statCards" :key="c.key" class="cp-card dash-stat" :class="`dash-stat--${c.tone}`" @click="c.to && router.push(c.to)">
        <div class="dash-stat__icon"><el-icon :size="22"><component :is="c.icon" /></el-icon></div>
        <div class="dash-stat__body">
          <div class="dash-stat__value cp-num">{{ c.value }}</div>
          <div class="dash-stat__label">{{ c.label }}</div>
        </div>
        <el-icon v-if="c.to" class="dash-stat__arrow"><ArrowRight /></el-icon>
      </div>
    </div>

    <div class="dash-cols">
      <!-- 最近单据 -->
      <section class="cp-card dash-orders">
        <div class="cp-section-head cp-card__pad" style="padding-bottom: 0">
          <div>
            <div class="cp-section-head__title">
              <el-icon><Tickets /></el-icon>
              {{ session.isManager ? '全部搭配单' : '我的搭配单' }}
            </div>
            <div class="cp-section-head__sub">最近更新的单据与核算结果</div>
          </div>
          <div class="cp-section-head__spacer"></div>
          <el-button text type="primary" @click="router.push('/orders')">查看全部<el-icon class="el-icon--right"><ArrowRight /></el-icon></el-button>
        </div>
        <div class="cp-table-scroll">
          <el-table :data="recentOrders" style="width: 100%" @row-click="openOrder" class="dash-table">
            <el-table-column label="单号 / 标题" min-width="230">
              <template #default="{ row }">
                <div class="dash-order-code cp-num">{{ row.code }}</div>
                <div class="dash-order-title">{{ row.title }}</div>
                <div class="dash-order-time cp-muted">{{ timeAgo(row.updated_at) }}更新</div>
              </template>
            </el-table-column>
            <el-table-column v-if="session.isManager" label="搭配师" width="92" prop="stylist_name" />
            <el-table-column label="状态" width="112">
              <template #default="{ row }"><StatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="整单重量" width="118" align="right">
              <template #default="{ row }">
                <span class="cp-num" :class="{ 'is-over': row.totals.weight_exceeded }">{{ fmtG(row.totals.total_weight_g) }}</span>
                <div v-if="row.totals.weight_exceeded" class="dash-flag-line"><FlagTag :flags="{ weight: true }" /></div>
              </template>
            </el-table-column>
            <el-table-column label="整单预算" width="118" align="right">
              <template #default="{ row }">
                <span class="cp-num" :class="{ 'is-over': row.totals.budget_exceeded }">{{ fmtMoney(row.totals.total_amount_yuan) }}</span>
                <div v-if="row.totals.budget_exceeded" class="dash-flag-line"><FlagTag :flags="{ budget: true }" /></div>
              </template>
            </el-table-column>
            <el-table-column label="版本" width="64" align="center">
              <template #default="{ row }"><span class="cp-num">v{{ row.current_version }}</span></template>
            </el-table-column>
            <el-table-column label="操作" width="104" fixed="right">
              <template #default="{ row }">
                <el-button v-if="session.isStylist && (row.status === 'draft' || row.status === 'returned')" type="primary" size="small" @click.stop="router.push(`/builder/${row.id}`)">
                  {{ row.status === 'returned' ? '去改版' : '编辑' }}
                </el-button>
                <el-button v-else-if="session.isManager && row.status === 'pending'" type="danger" size="small" @click.stop="router.push(`/review/${row.id}`)">
                  审核
                </el-button>
                <el-button v-else size="small" @click.stop="router.push(`/orders/${row.id}`)">查看</el-button>
              </template>
            </el-table-column>
            <template #empty>
              <div class="cp-empty">
                <div class="cp-empty__icon"><el-icon :size="34"><Tickets /></el-icon></div>
                <div class="cp-empty__title">还没有搭配单</div>
                <div class="cp-empty__desc">从装备库挑选帐篷、睡袋、天幕、炉具，创建第一张搭配单。</div>
                <el-button type="primary" @click="router.push('/builder/new')">新建搭配单</el-button>
              </div>
            </template>
          </el-table>
        </div>
      </section>

      <!-- 占用预警 -->
      <aside class="cp-card dash-alerts">
        <div class="cp-card__pad" style="padding-bottom: 0">
          <div class="cp-section-head__title">
            <el-icon color="var(--c-danger)"><WarningFilled /></el-icon>
            跨单占用预警
          </div>
          <div class="cp-section-head__sub">同一装备被多张单引用时的库存冲突</div>
        </div>
        <div class="dash-alerts__list">
          <div v-for="a in alerts" :key="a.gear_id" class="dash-alert" @click="openGear(a.gear_id)">
            <GearArt :category="gearCategory[a.gear_id] || 'tent'" :size="42" />
            <div class="dash-alert__body">
              <div class="dash-alert__name">{{ gearName[a.gear_id] }}</div>
              <div class="dash-alert__meta">
                <span>{{ a.ref_count }} 张单引用 · 已用 <b class="cp-num">{{ a.used_qty }}</b> / 库存 {{ a.stock }}</span>
              </div>
              <div class="dash-alert__refs">
                <span v-for="r in a.refs.slice(0, 3)" :key="r.order_id" class="dash-alert__ref cp-num">{{ r.code.slice(-3) }}</span>
                <span v-if="a.refs.length > 3" class="cp-muted">+{{ a.refs.length - 3 }}</span>
              </div>
            </div>
            <el-icon v-if="a.overbooked" class="dash-alert__bad"><WarningFilled /></el-icon>
          </div>
          <div v-if="alerts.length === 0" class="cp-empty" style="padding: 32px 16px">
            <div class="cp-empty__icon"><el-icon :size="30"><CircleCheck /></el-icon></div>
            <div class="cp-empty__title">暂无占用冲突</div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { Plus, Checked, Goods } from '@element-plus/icons-vue';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import GearArt from '../components/GearArt.vue';
import { api } from '../api/client.js';
import { useSessionStore } from '../stores/session.js';
import { fmtG, fmtMoney, timeAgo } from '../utils/format.js';

const router = useRouter();
const session = useSessionStore();

const loading = ref(true);
const stats = ref({ counts: {}, occupancy_alerts: [], pending_orders: [] });
const orders = ref([]);
const gearMap = ref({});

const greeting = computed(() => {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 12) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
});

const statCards = computed(() => {
  const c = stats.value.counts || {};
  if (session.isManager) {
    return [
      { key: 'pending', label: '待审核单据', value: c.pending || 0, icon: 'Bell', tone: 'warning', to: '/review' },
      { key: 'approved', label: '已通过', value: c.approved || 0, icon: 'CircleCheck', tone: 'success', to: '/orders?status=approved' },
      { key: 'returned', label: '已退回', value: c.returned || 0, icon: 'RefreshLeft', tone: 'danger', to: '/orders?status=returned' },
      { key: 'total', label: '单据总数', value: c.total || 0, icon: 'Files', tone: 'brand', to: '/orders' },
    ];
  }
  return [
    { key: 'draft', label: '草稿箱', value: c.draft || 0, icon: 'EditPen', tone: 'info', to: '/orders?status=draft' },
    { key: 'pending', label: '待审核', value: c.pending || 0, icon: 'Bell', tone: 'warning', to: '/orders?status=pending' },
    { key: 'returned', label: '退回待改版', value: c.returned || 0, icon: 'RefreshLeft', tone: 'danger', to: '/orders?status=returned' },
    { key: 'approved', label: '已通过', value: c.approved || 0, icon: 'CircleCheck', tone: 'success', to: '/orders?status=approved' },
  ];
});

const recentOrders = computed(() => orders.value.slice(0, 7));
const alerts = computed(() => stats.value.occupancy_alerts || []);
const gearName = computed(() => Object.fromEntries(Object.entries(gearMap.value).map(([id, g]) => [id, g.name])));
const gearCategory = computed(() => Object.fromEntries(Object.entries(gearMap.value).map(([id, g]) => [id, g.category])));

function openOrder(row) {
  if (session.isManager && row.status === 'pending') router.push(`/review/${row.id}`);
  else router.push(`/orders/${row.id}`);
}
function openGear(id) { router.push('/catalog'); }

onMounted(async () => {
  try {
    const [st, ol, gear] = await Promise.all([
      api.get(`/stats?user_id=${session.user.id}`),
      api.get(`/orders${session.isStylist ? `?stylist_id=${session.user.id}` : ''}`),
      api.get('/gear'),
    ]);
    stats.value = st;
    orders.value = ol.orders;
    gearMap.value = Object.fromEntries(gear.gear.map((g) => [g.id, g]));
  } catch (e) {
    // 错误由全局/调用处提示
    console.error(e);
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.dash-hello { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: var(--sp-5); }
.dash-hello__title { font-size: 24px; font-weight: 900; letter-spacing: 0.01em; }
.dash-hello__sub { margin-top: 6px; color: var(--c-text-3); font-size: 13.5px; line-height: 1.7; }
.dash-hello__actions { display: flex; gap: 10px; flex-wrap: wrap; }

.dash-stats { margin-bottom: var(--sp-4); }
.dash-stat {
  display: flex; align-items: center; gap: 14px; padding: 20px;
  cursor: pointer; position: relative; overflow: hidden;
  transition: transform 0.22s var(--ease), box-shadow 0.22s var(--ease);
}
.dash-stat:hover { transform: translateY(-3px); box-shadow: var(--shadow-2); }
.dash-stat__icon { width: 48px; height: 48px; border-radius: var(--r-md); display: grid; place-items: center; flex: none; }
.dash-stat--brand .dash-stat__icon { background: var(--brand-primary-soft); color: var(--brand-primary); }
.dash-stat--warning .dash-stat__icon { background: var(--c-warning-soft); color: var(--c-warning); }
.dash-stat--success .dash-stat__icon { background: var(--c-success-soft); color: var(--c-success); }
.dash-stat--danger .dash-stat__icon { background: var(--c-danger-soft); color: var(--c-danger); }
.dash-stat--info .dash-stat__icon { background: var(--c-info-soft); color: var(--c-info); }
.dash-stat__value { font-size: 28px; font-weight: 800; line-height: 1.1; }
.dash-stat__label { font-size: 13px; color: var(--c-text-3); margin-top: 3px; font-weight: 600; }
.dash-stat__arrow { position: absolute; right: 14px; top: 16px; color: var(--c-text-3); opacity: 0; transform: translateX(-4px); transition: all 0.2s; }
.dash-stat:hover .dash-stat__arrow { opacity: 1; transform: translateX(0); }

.dash-cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: var(--sp-4); align-items: start; }
.dash-orders { overflow: hidden; }
.dash-table { cursor: pointer; }
.dash-order-code { font-size: 12px; font-weight: 700; color: var(--brand-primary); }
.dash-order-title { font-size: 13.5px; font-weight: 700; margin-top: 2px; color: var(--c-text); }
.dash-order-time { font-size: 11.5px; margin-top: 2px; }
.is-over { color: var(--c-danger) !important; font-weight: 800; }
.dash-flag-line { margin-top: 2px; }

.dash-alerts { position: sticky; top: calc(var(--topbar-h) + 16px); }
.dash-alerts__list { padding: 10px; display: grid; gap: 4px; max-height: 560px; overflow-y: auto; }
.dash-alert { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: var(--r-md); cursor: pointer; transition: background 0.18s; position: relative; }
.dash-alert:hover { background: var(--c-surface-2); }
.dash-alert__body { min-width: 0; flex: 1; }
.dash-alert__name { font-size: 13.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dash-alert__meta { font-size: 12px; color: var(--c-text-3); margin-top: 2px; }
.dash-alert__refs { display: flex; gap: 4px; margin-top: 5px; flex-wrap: wrap; }
.dash-alert__ref { font-size: 10.5px; padding: 0 6px; border-radius: var(--r-xs); background: var(--c-surface-3); color: var(--c-text-2); font-weight: 700; }
.dash-alert__bad { color: var(--c-danger); font-size: 18px; flex: none; }

@media (max-width: 1199px) {
  .dash-cols { grid-template-columns: minmax(0, 1fr); }
  .dash-alerts { position: static; }
}
@media (max-width: 767px) {
  .dash-hello__title { font-size: 20px; }
  .dash-hello__actions { width: 100%; }
  .dash-hello__actions .el-button { flex: 1; }
  .dash-stat { padding: 16px; gap: 12px; }
  .dash-stat__value { font-size: 24px; }
}
</style>
