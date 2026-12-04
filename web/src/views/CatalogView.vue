<template>
  <div class="cp-page catalog" v-loading="loading">
    <!-- 筛选工具栏 -->
    <div class="cp-card catalog-filter">
      <div class="catalog-tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          type="button"
          class="catalog-tab"
          :class="{ 'is-active': filters.category === t.key }"
          @click="filters.category = t.key"
        >
          <el-icon><component :is="t.icon" /></el-icon>
          {{ t.label }}
          <span class="catalog-tab__count cp-num">{{ counts[t.key] || 0 }}</span>
        </button>
      </div>
      <div class="catalog-filter__tools">
        <el-input
          v-model="filters.q"
          placeholder="搜索装备名 / 品牌 / SKU"
          :prefix-icon="Search"
          clearable
          class="catalog-search"
          @input="onSearch"
        />
        <el-select v-model="filters.season" class="catalog-season" placeholder="季节适配">
          <el-option label="全部季节" value="all" />
          <el-option v-for="s in SEASON_OPTIONS" :key="s.value" :label="s.label" :value="s.value" />
        </el-select>
        <el-select v-model="filters.sort" class="catalog-sort">
          <el-option label="默认排序" value="default" />
          <el-option label="重量从轻到重" value="weight-asc" />
          <el-option label="重量从重到轻" value="weight-desc" />
          <el-option label="价格从低到高" value="price-asc" />
          <el-option label="价格从高到低" value="price-desc" />
        </el-select>
      </div>
    </div>

    <div class="catalog-result-meta">
      <span>共 <b class="cp-num">{{ filtered.length }}</b> 件装备</span>
      <span class="cp-muted">点击卡片查看规格与跨单占用情况</span>
    </div>

    <!-- 装备网格 -->
    <div v-if="filtered.length" class="catalog-grid">
      <article v-for="g in filtered" :key="g.id" class="cp-card gear-card" @click="openDetail(g)">
        <div class="gear-card__art" :style="{ background: artBg(g.category) }">
          <GearArt :category="g.category" :size="76" radius="18px" />
          <span class="cp-cat-chip gear-card__cat" :style="catStyle(g.category)">
            <span class="cp-cat-dot"></span>{{ categoryLabel(g.category) }}
          </span>
          <span class="gear-card__stock" :class="{ 'is-low': g.stock <= 3 }">库存 {{ g.stock }}</span>
        </div>
        <div class="gear-card__body">
          <div class="gear-card__brand">{{ g.brand }} · {{ g.sku }}</div>
          <h3 class="gear-card__name">{{ g.name }}</h3>
          <p class="gear-card__specs">{{ g.specs }}</p>
          <div class="gear-card__meta">
            <span class="gear-card__metric"><el-icon><ScaleToOriginal /></el-icon><b class="cp-num">{{ fmtG(g.weight_g) }}</b></span>
            <span class="gear-card__price cp-num">{{ fmtMoney(g.price_yuan) }}</span>
          </div>
          <div class="gear-card__foot">
            <OccupancyBadge :occupancy="occupancy[g.id]" />
            <el-button
              v-if="session.isStylist"
              type="primary"
              size="small"
              :icon="Plus"
              @click.stop="openAddDialog(g)"
            >加入搭配单</el-button>
            <el-button v-else size="small" @click.stop="openDetail(g)">查看详情</el-button>
          </div>
        </div>
      </article>
    </div>

    <div v-else class="cp-card">
      <div class="cp-empty">
        <div class="cp-empty__icon"><el-icon :size="36"><Search /></el-icon></div>
        <div class="cp-empty__title">没有匹配的装备</div>
        <div class="cp-empty__desc">试试更换分类、关键词或季节筛选条件。</div>
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
    </div>

    <!-- 装备详情弹窗 -->
    <el-dialog v-model="detailVisible" :title="null" width="640px" class="gear-detail-dialog" destroy-on-close>
      <div v-if="current" class="gear-detail">
        <div class="gear-detail__art" :style="{ background: artBg(current.category) }">
          <GearArt :category="current.category" :size="104" radius="22px" />
        </div>
        <div class="gear-detail__main">
          <div class="gear-detail__tags">
            <span class="cp-cat-chip" :style="catStyle(current.category)"><span class="cp-cat-dot"></span>{{ categoryLabel(current.category) }}</span>
            <span class="cp-flag cp-flag--info">{{ seasonLabel(current.season) }}</span>
            <span class="cp-flag cp-flag--ok">适合 {{ current.capacity }} 人</span>
          </div>
          <h2 class="gear-detail__name">{{ current.name }}</h2>
          <div class="gear-detail__brand">{{ current.brand }} · SKU {{ current.sku }} · 库存 {{ current.stock }}</div>
          <p class="gear-detail__desc">{{ current.description }}</p>
          <div class="gear-detail__specs">
            <div><span>单件重量</span><b class="cp-num">{{ fmtGPrecise(current.weight_g) }}</b></div>
            <div><span>单价</span><b class="cp-num gear-detail__price">{{ fmtMoney(current.price_yuan) }}</b></div>
            <div><span>季节适配</span><b>{{ seasonLabel(current.season) }}</b></div>
            <div><span>适用人数</span><b>{{ current.capacity }} 人</b></div>
          </div>
          <p class="gear-detail__spec-line">{{ current.specs }}</p>
          <div class="gear-detail__occ">
            <OccupancyBadge :occupancy="occupancy[current.id]" />
          </div>
          <div class="gear-detail__actions">
            <el-button v-if="session.isStylist" type="primary" size="large" :icon="Plus" @click="openAddDialog(current)">
              加入搭配单
            </el-button>
            <el-button size="large" @click="detailVisible = false">关闭</el-button>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 选择目标搭配单 -->
    <el-dialog v-model="addDialogVisible" title="加入搭配单" width="460px" destroy-on-close>
      <div v-if="pendingGear" class="add-dialog">
        <div class="add-dialog__gear">
          <GearArt :category="pendingGear.category" :size="44" />
          <div>
            <div class="add-dialog__name">{{ pendingGear.name }}</div>
            <div class="cp-muted">{{ fmtG(pendingGear.weight_g) }} · {{ fmtMoney(pendingGear.price_yuan) }}</div>
          </div>
        </div>
        <div class="add-dialog__label">选择要加入的搭配单（仅草稿 / 已退回可编辑）</div>
        <div class="add-dialog__list">
          <button
            v-for="o in editableOrders"
            :key="o.id"
            type="button"
            class="add-dialog__order"
            @click="addToExisting(o)"
          >
            <StatusTag :status="o.status" />
            <div class="add-dialog__order-info">
              <span class="cp-num">{{ o.code }}</span>
              <span>{{ o.title }}</span>
            </div>
            <el-icon><Plus /></el-icon>
          </button>
          <div v-if="editableOrders.length === 0" class="cp-empty" style="padding: 24px">
            <div class="cp-empty__desc">当前没有可编辑的搭配单，将为你新建一张。</div>
          </div>
        </div>
        <el-button type="primary" class="add-dialog__new" :icon="Plus" @click="createNewWithGear">
          新建搭配单并加入
        </el-button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Search, Plus } from '@element-plus/icons-vue';
import GearArt from '../components/GearArt.vue';
import OccupancyBadge from '../components/OccupancyBadge.vue';
import StatusTag from '../components/StatusTag.vue';
import { api } from '../api/client.js';
import { useSessionStore } from '../stores/session.js';
import { CATEGORY_META, SEASON_OPTIONS, categoryLabel, seasonLabel, fmtG, fmtGPrecise, fmtMoney } from '../utils/format.js';

const router = useRouter();
const session = useSessionStore();

const loading = ref(true);
const gears = ref([]);
const occupancy = ref({});
const myOrders = ref([]);

const filters = reactive({ category: 'all', q: '', season: 'all', sort: 'default' });
let searchTimer = null;

const tabs = [
  { key: 'all', label: '全部', icon: 'Grid' },
  { key: 'tent', label: '帐篷', icon: 'HomeFilled' },
  { key: 'sleep', label: '睡袋', icon: 'Moon' },
  { key: 'tarp', label: '天幕', icon: 'Sunny' },
  { key: 'stove', label: '炉具', icon: 'Coffee' },
];

const counts = computed(() => {
  const c = { all: gears.value.length };
  for (const g of gears.value) c[g.category] = (c[g.category] || 0) + 1;
  return c;
});

const filtered = computed(() => {
  let list = gears.value.filter((g) => {
    if (filters.category !== 'all' && g.category !== filters.category) return false;
    if (filters.season !== 'all' && g.season !== filters.season && g.season !== 'all') return false;
    if (filters.q) {
      const kw = filters.q.toLowerCase();
      return [g.name, g.brand, g.sku, g.specs].some((s) => String(s).toLowerCase().includes(kw));
    }
    return true;
  });
  const sorters = {
    'weight-asc': (a, b) => a.weight_g - b.weight_g,
    'weight-desc': (a, b) => b.weight_g - a.weight_g,
    'price-asc': (a, b) => a.price_yuan - b.price_yuan,
    'price-desc': (a, b) => b.price_yuan - a.price_yuan,
  };
  if (sorters[filters.sort]) list = [...list].sort(sorters[filters.sort]);
  return list;
});

function onSearch() {
  clearTimeout(searchTimer);
  // 本地过滤已足够即时；保留钩子用于未来服务端搜索
}
function resetFilters() {
  filters.category = 'all'; filters.q = ''; filters.season = 'all'; filters.sort = 'default';
}

function catStyle(cat) {
  const meta = CATEGORY_META[cat];
  return { color: `var(${meta.colorVar})`, background: `var(${meta.softVar})` };
}
function artBg(cat) {
  return `linear-gradient(135deg, color-mix(in srgb, var(${CATEGORY_META[cat].colorVar}) 78%, #ffffff), var(${CATEGORY_META[cat].colorVar}) 60%, color-mix(in srgb, var(${CATEGORY_META[cat].colorVar}) 72%, #000))`;
}

/* 详情 */
const detailVisible = ref(false);
const current = ref(null);
function openDetail(g) { current.value = g; detailVisible.value = true; }

/* 加入搭配单 */
const addDialogVisible = ref(false);
const pendingGear = ref(null);
const editableOrders = computed(() => myOrders.value.filter((o) => o.status === 'draft' || o.status === 'returned'));

async function openAddDialog(g) {
  pendingGear.value = g;
  addDialogVisible.value = true;
  try {
    const d = await api.get(`/orders?stylist_id=${session.user.id}`);
    myOrders.value = d.orders;
  } catch (e) { ElMessage.error(e.message); }
}

async function addToExisting(order) {
  const g = pendingGear.value;
  try {
    const detail = await api.get(`/orders/${order.id}`);
    const existing = detail.items.find((i) => i.gear_id === g.id);
    const items = detail.items.map((i) => ({ gear_id: i.gear_id, qty: i.qty }));
    if (existing) {
      const line = items.find((i) => i.gear_id === g.id);
      line.qty = Math.min(99, line.qty + 1);
    } else {
      items.push({ gear_id: g.id, qty: 1 });
    }
    await api.put(`/orders/${order.id}`, {
      title: detail.order.title,
      capacity_persons: detail.order.capacity_persons,
      season_level: detail.order.season_level,
      weight_limit_g: detail.order.weight_limit_g,
      budget_limit_yuan: detail.order.budget_limit_yuan,
      items,
    });
    ElMessage.success(`已加入「${order.title}」`);
    addDialogVisible.value = false;
    router.push(`/builder/${order.id}`);
  } catch (e) {
    ElMessage.error(e.message);
  }
}

function createNewWithGear() {
  addDialogVisible.value = false;
  router.push({ path: '/builder/new', query: { add: pendingGear.value.id } });
}

onMounted(async () => {
  try {
    const [g, o] = await Promise.all([api.get('/gear'), api.get('/gear/occupancy-summary')]);
    gears.value = g.gear;
    occupancy.value = o.occupancy;
  } catch (e) {
    ElMessage.error(e.message || '装备库加载失败');
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.catalog-filter { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
.catalog-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.catalog-tab {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 8px 16px; border-radius: var(--r-pill);
  border: 1px solid var(--c-border); background: var(--c-surface-2);
  color: var(--c-text-2); font-size: 13.5px; font-weight: 700; cursor: pointer;
  transition: all 0.2s var(--ease);
}
.catalog-tab:hover { border-color: var(--brand-primary); color: var(--brand-primary); }
.catalog-tab.is-active { background: var(--brand-primary); border-color: var(--brand-primary); color: var(--brand-on-primary); box-shadow: 0 6px 16px color-mix(in srgb, var(--brand-primary) 35%, transparent); }
.catalog-tab__count { font-size: 11.5px; background: rgba(128, 128, 128, .18); border-radius: var(--r-pill); padding: 0 7px; line-height: 1.7; }
.catalog-tab.is-active .catalog-tab__count { background: rgba(255, 255, 255, .25); }
.catalog-filter__tools { display: flex; gap: 10px; flex-wrap: wrap; }
.catalog-search { flex: 1; min-width: 200px; }
.catalog-season, .catalog-sort { width: 170px; flex: none; }

.catalog-result-meta { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 4px 4px 14px; font-size: 13px; color: var(--c-text-2); flex-wrap: wrap; }
.catalog-result-meta b { color: var(--c-text); font-size: 15px; }

.catalog-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 16px; }
.gear-card { overflow: hidden; cursor: pointer; display: flex; flex-direction: column; transition: transform 0.24s var(--ease), box-shadow 0.24s var(--ease), border-color 0.24s; }
.gear-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-2); border-color: var(--brand-primary); }
.gear-card__art { position: relative; height: 132px; display: grid; place-items: center; }
.gear-card__cat { position: absolute; top: 10px; left: 10px; }
.gear-card__stock { position: absolute; top: 10px; right: 10px; font-size: 11.5px; font-weight: 700; padding: 2px 9px; border-radius: var(--r-pill); background: rgba(255,255,255,.9); color: var(--c-text-2); }
.gear-card__stock.is-low { background: var(--c-danger); color: #fff; }
:root[data-theme='dark'] .gear-card__stock { background: rgba(20,26,22,.85); color: var(--c-text-2); }
.gear-card__body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 7px; flex: 1; min-width: 0; }
.gear-card__brand { font-size: 11.5px; color: var(--c-text-3); font-weight: 600; letter-spacing: 0.02em; }
.gear-card__name { font-size: 15.5px; font-weight: 800; line-height: 1.4; min-height: 42px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gear-card__specs { font-size: 12px; color: var(--c-text-3); line-height: 1.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gear-card__meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.gear-card__metric { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--c-text-2); }
.gear-card__metric .el-icon { color: var(--brand-primary); }
.gear-card__price { font-size: 17px; font-weight: 800; color: var(--c-danger); }
.gear-card__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px dashed var(--c-border); flex-wrap: wrap; }

.gear-detail__art { float: left; margin: 0 18px 12px 0; border-radius: var(--r-lg); }
.gear-detail__tags { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.gear-detail__name { font-size: 21px; font-weight: 900; line-height: 1.4; }
.gear-detail__brand { font-size: 12.5px; color: var(--c-text-3); margin-top: 4px; }
.gear-detail__desc { font-size: 13.5px; line-height: 1.8; color: var(--c-text-2); margin: 12px 0; }
.gear-detail__specs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 12px; }
.gear-detail__specs > div { background: var(--c-surface-2); border-radius: var(--r-sm); padding: 9px 12px; display: flex; flex-direction: column; gap: 3px; }
.gear-detail__specs span { font-size: 11.5px; color: var(--c-text-3); }
.gear-detail__specs b { font-size: 14px; }
.gear-detail__price { color: var(--c-danger); font-size: 16px; }
.gear-detail__spec-line { font-size: 12.5px; color: var(--c-text-3); margin-bottom: 12px; }
.gear-detail__occ { margin-bottom: 16px; }
.gear-detail__actions { display: flex; gap: 10px; clear: both; }

.add-dialog__gear { display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--c-surface-2); border-radius: var(--r-md); margin-bottom: 16px; }
.add-dialog__name { font-weight: 800; font-size: 14.5px; margin-bottom: 3px; }
.add-dialog__label { font-size: 13px; font-weight: 700; color: var(--c-text-2); margin-bottom: 10px; }
.add-dialog__list { display: grid; gap: 8px; max-height: 300px; overflow-y: auto; }
.add-dialog__order { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border: 1px solid var(--c-border); border-radius: var(--r-md); background: var(--c-surface); cursor: pointer; text-align: left; transition: all 0.18s; }
.add-dialog__order:hover { border-color: var(--brand-primary); background: var(--brand-primary-soft); }
.add-dialog__order-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 13px; font-weight: 600; }
.add-dialog__order-info .cp-num { font-size: 11.5px; color: var(--brand-primary); }
.add-dialog__new { width: 100%; margin-top: 14px; }

@media (max-width: 767px) {
  .catalog-filter__tools .el-select, .catalog-search { width: 100% !important; flex: 1 1 100%; }
  .catalog-grid { grid-template-columns: minmax(0, 1fr); }
  .gear-card__name { min-height: 0; }
  .gear-detail__art { float: none; margin: 0 auto 14px; width: 104px; }
  .gear-detail__specs { grid-template-columns: 1fr 1fr; }
}
</style>
