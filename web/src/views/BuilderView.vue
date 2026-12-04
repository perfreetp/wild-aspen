<template>
  <div class="cp-page builder" v-loading="loading">
    <!-- 单据头：标题 + 约束条件 + 操作 -->
    <section class="cp-card builder-head">
      <div class="builder-head__top">
        <div class="builder-head__main">
          <el-button text class="builder-back" @click="goBack">
            <el-icon><ArrowLeft /></el-icon>返回
          </el-button>
          <el-input
            v-model="form.title"
            class="builder-title-input"
            size="large"
            placeholder="填写搭配单标题，如：秋日进山 · 四人周末套装"
            maxlength="40"
          />
          <div class="builder-meta-line">
            <StatusTag v-if="!isNew && order" :status="order.status" />
            <span v-if="!isNew && order" class="cp-muted cp-num">{{ order.code }} · 当前 v{{ order.current_version || '—' }}</span>
            <span v-else-if="isNew" class="cp-flag cp-flag--info">新单据 · 保存后生成单号</span>
            <span v-if="returnedReasons.length" class="builder-return-hint">
              <el-icon><RefreshLeft /></el-icon>
              上一版被店长退回，{{ returnedReasons.length }} 个条目需按原因改版
            </span>
          </div>
        </div>
        <div class="builder-head__actions">
          <el-button size="large" :loading="saving" @click="saveDraft">保存草稿</el-button>
          <el-button type="primary" size="large" :loading="submitting" @click="submitOrder">
            <el-icon style="margin-right:4px"><Promotion /></el-icon>提交审核
          </el-button>
        </div>
      </div>

      <div class="builder-form-grid">
        <div class="bf-field">
          <label><el-icon><User /></el-icon>适用人数</label>
          <el-input-number v-model="form.capacity_persons" :min="1" :max="20" :step="1" controls-position="right" class="bf-control" />
        </div>
        <div class="bf-field">
          <label><el-icon><Calendar /></el-icon>季节档位</label>
          <el-select v-model="form.season_level" class="bf-control">
            <el-option v-for="s in SEASON_OPTIONS" :key="s.value" :label="s.label" :value="s.value">
              <span>{{ s.label }}</span>
              <span class="cp-muted" style="float:right;font-size:11px">{{ s.temp }}</span>
            </el-option>
          </el-select>
        </div>
        <div class="bf-field">
          <label><el-icon><ScaleToOriginal /></el-icon>总重量上限</label>
          <el-input-number v-model="form.weight_limit_g" :min="500" :max="200000" :step="500" controls-position="right" class="bf-control">
            <template #append>g</template>
          </el-input-number>
          <small class="bf-hint">≈ {{ (form.weight_limit_g / 1000).toFixed(1) }} kg</small>
        </div>
        <div class="bf-field">
          <label><el-icon><Wallet /></el-icon>预算上限</label>
          <el-input-number v-model="form.budget_limit_yuan" :min="500" :max="1000000" :step="500" :precision="0" controls-position="right" class="bf-control">
            <template #prefix>¥</template>
          </el-input-number>
          <small class="bf-hint">整单金额不得超过该预算</small>
        </div>
      </div>

      <!-- 退回原因汇总 -->
      <div v-if="returnedReasons.length" class="builder-reasons">
        <div class="builder-reasons__title"><el-icon><WarningFilled /></el-icon>审核退回意见（改版时请逐条处理）</div>
        <div v-for="r in returnedReasons" :key="r.gear_id" class="builder-reason-item">
          <GearArt :category="gearCategoryOf(r.gear_id)" :size="34" />
          <div class="builder-reason-item__body">
            <b>{{ r.gear_name }}</b>
            <p>{{ r.reason }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 实时核算仪表 -->
    <div class="cp-grid cp-grid-2 builder-meters">
      <LimitMeter label="整单重量（实时）" icon="ScaleToOriginal" kind="weight" :current="calc.total_weight_g" :limit="form.weight_limit_g" />
      <LimitMeter label="整单预算（实时）" icon="Wallet" kind="money" :current="calc.total_amount_yuan" :limit="form.budget_limit_yuan" />
    </div>

    <div class="builder-grid">
      <!-- 左：装备库挑选 -->
      <section class="cp-card builder-lib">
        <header class="builder-panel-head">
          <div class="cp-section-head__title">
            <el-icon color="var(--brand-primary)"><Goods /></el-icon>装备库
            <span class="cp-muted builder-panel-sub">点击 + 加入搭配单</span>
          </div>
          <div class="cp-toolbar">
            <el-input v-model="libQuery" :prefix-icon="Search" placeholder="搜索装备 / 品牌" clearable size="small" class="builder-lib-search" />
            <el-select v-model="libCat" size="small" class="builder-lib-cat">
              <el-option label="全部分类" value="all" />
              <el-option v-for="c in Object.values(CATEGORY_META)" :key="c.key" :label="c.label" :value="c.key" />
            </el-select>
          </div>
        </header>
        <div class="builder-lib__list">
          <div v-for="g in libFiltered" :key="g.id" class="lib-row">
            <GearArt :category="g.category" :size="46" />
            <div class="lib-row__body">
              <div class="lib-row__name">{{ g.name }}</div>
              <div class="lib-row__meta">
                <span class="cp-cat-chip" :style="catStyle(g.category)"><span class="cp-cat-dot"></span>{{ categoryLabel(g.category) }}</span>
                <span class="cp-num">{{ fmtG(g.weight_g) }}</span>
                <b class="cp-num lib-row__price">{{ fmtMoney(g.price_yuan) }}</b>
                <span :class="['lib-row__stock', g.stock <= 3 ? 'is-low' : '']">库存 {{ g.stock }}</span>
              </div>
              <div class="lib-row__occ"><OccupancyBadge :occupancy="occGlobal[g.id]" /></div>
            </div>
            <el-tooltip content="加入搭配单" placement="left" :show-after="200">
              <el-button type="primary" circle :icon="Plus" @click="addGear(g)" class="lib-row__add" />
            </el-tooltip>
          </div>
          <div v-if="libFiltered.length === 0" class="cp-empty">
            <div class="cp-empty__icon"><el-icon :size="30"><Search /></el-icon></div>
            <div class="cp-empty__title">没有匹配的装备</div>
          </div>
        </div>
      </section>

      <!-- 右：搭配区 -->
      <section class="cp-card builder-cart">
        <header class="builder-panel-head builder-cart__head">
          <div class="cp-section-head__title">
            <el-icon color="var(--brand-primary)"><ShoppingCart /></el-icon>搭配区
            <span class="cp-flag cp-flag--info">{{ calc.line_count }} 种 · {{ calc.item_count }} 件</span>
          </div>
          <div class="cp-toolbar">
            <span v-if="selectedIds.size" class="cp-muted">已勾选 {{ selectedIds.size }} 项</span>
            <el-button v-if="selectedIds.size" type="danger" plain size="small" :icon="Delete" @click="removeSelected">移除所选</el-button>
            <ZoomControls />
          </div>
        </header>

        <div class="cp-table-scroll">
          <el-table
            ref="cartTableRef"
            :data="lines"
            row-key="gear_id"
            size="default"
            class="zoom-scope cart-table"
            :row-class-name="rowClassName"
            @selection-change="onSelectionChange"
          >
            <el-table-column type="selection" width="40" />
            <el-table-column label="装备" min-width="210">
              <template #default="{ row }">
                <div class="cart-gear">
                  <GearArt :category="row.category" :size="42" />
                  <div class="cart-gear__text">
                    <div class="cart-gear__name">{{ row.name }}</div>
                    <div class="cart-gear__sub">{{ row.brand }} · {{ row.sku || '' }}</div>
                    <div v-if="rejectReason(row.gear_id)" class="cart-reject">
                      <el-icon><WarningFilled /></el-icon>
                      <span>退回原因：{{ rejectReason(row.gear_id) }}</span>
                    </div>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="分类" width="74">
              <template #default="{ row }">
                <span class="cp-cat-chip" :style="catStyle(row.category)"><span class="cp-cat-dot"></span>{{ categoryLabel(row.category) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="数量" width="92" align="center">
              <template #default="{ row }">
                <el-input-number v-model="row.qty" :min="1" :max="99" size="small" controls-position="right" class="cart-qty" />
              </template>
            </el-table-column>
            <el-table-column label="重量 / 单件" min-width="108" align="right">
              <template #default="{ row }">
                <div class="cart-cell-num">
                  <b class="cp-num" :class="{ 'is-over': enriched(row.gear_id)?.flags.weight }">{{ fmtG(enriched(row.gear_id)?.line_weight_g || 0) }}</b>
                  <small class="cp-muted cp-num">单件 {{ fmtG(row.weight_g) }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="金额 / 单价" min-width="112" align="right">
              <template #default="{ row }">
                <div class="cart-cell-num">
                  <b class="cp-num" :class="{ 'is-over': enriched(row.gear_id)?.flags.budget }">{{ fmtMoney(enriched(row.gear_id)?.line_amount_yuan || 0) }}</b>
                  <small class="cp-muted cp-num">单价 {{ fmtMoney(row.price_yuan) }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="占用" width="76" align="center">
              <template #default="{ row }">
                <OccupancyBadge compact :occupancy="occCart[row.gear_id] || occGlobal[row.gear_id]" />
              </template>
            </el-table-column>
            <el-table-column label="超限标记" min-width="104">
              <template #default="{ row }"><FlagTag :flags="enriched(row.gear_id)?.flags || {}" /></template>
            </el-table-column>
            <el-table-column label="操作" width="52" align="center" fixed="right">
              <template #default="{ row }">
                <el-button link type="danger" :icon="Delete" @click="removeLine(row.gear_id)" aria-label="移除" />
              </template>
            </el-table-column>
            <template #empty>
              <div class="cp-empty" style="padding: 40px 16px">
                <div class="cp-empty__icon"><el-icon :size="34"><ShoppingCart /></el-icon></div>
                <div class="cp-empty__title">搭配区还是空的</div>
                <div class="cp-empty__desc">从左侧装备库点击 + 加入帐篷、睡袋、天幕或炉具，重量与预算会实时核算。</div>
              </div>
            </template>
          </el-table>
        </div>

        <div class="builder-totals">
          <div class="bt-row">
            <span>整单重量</span>
            <b class="cp-num" :class="{ 'is-over': calc.weight_exceeded }">
              {{ fmtG(calc.total_weight_g) }} <small>/ 上限 {{ fmtG(form.weight_limit_g) }}</small>
            </b>
          </div>
          <div class="bt-row">
            <span>整单预算</span>
            <b class="cp-num" :class="{ 'is-over': calc.budget_exceeded }">
              {{ fmtMoney(calc.total_amount_yuan) }} <small>/ 上限 {{ fmtMoney(form.budget_limit_yuan) }}</small>
            </b>
          </div>
          <div class="bt-row bt-row--flags">
            <span>条目判定</span>
            <span class="bt-flags">
              <template v-if="calc.violation_count > 0">
                <FlagTag v-if="calc.weight_exceeded" :flags="{ weight: true }" />
                <FlagTag v-if="calc.budget_exceeded" :flags="{ budget: true }" />
                <span class="cp-muted bt-flags__hint">共 {{ calc.violation_count }} 个条目被标红，提交后店长仍会在快照中看到</span>
              </template>
              <span v-else class="cp-flag cp-flag--ok"><el-icon><CircleCheck /></el-icon>重量与预算均在限额内</span>
            </span>
          </div>
        </div>

        <div class="cp-action-bar builder-action-bar">
          <el-button :loading="saving" @click="saveDraft">保存草稿</el-button>
          <el-button type="primary" :loading="submitting" @click="submitOrder">提交审核</el-button>
          <span class="builder-autosave cp-muted">{{ saveHint }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Search, Plus, Delete } from '@element-plus/icons-vue';
import GearArt from '../components/GearArt.vue';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import ZoomControls from '../components/ZoomControls.vue';
import LimitMeter from '../components/LimitMeter.vue';
import OccupancyBadge from '../components/OccupancyBadge.vue';
import { api } from '../api/client.js';
import { summarize } from '../utils/calc.js';
import { CATEGORY_META, SEASON_OPTIONS, categoryLabel, fmtG, fmtMoney } from '../utils/format.js';

const route = useRoute();
const router = useRouter();

const routeId = String(route.params.id || 'new');
const isNew = routeId === 'new';
const selectionKey = `cp:sel:builder:${routeId}`;
const newDraftKey = 'cp:builder-new-draft';

const loading = ref(true);
const saving = ref(false);
const submitting = ref(false);
const saveHint = ref('');

const gearList = ref([]);
const occGlobal = ref({});
const occCart = ref({});
const order = ref(null);
const reviews = ref([]);

const form = reactive({
  title: '',
  capacity_persons: 2,
  season_level: '3',
  weight_limit_g: 12000,
  budget_limit_yuan: 3000,
});
const lines = ref([]);

const libQuery = ref('');
const libCat = ref('all');

const cartTableRef = ref(null);
const selectedIds = ref(new Set());

/* ---------- 实时计算 ---------- */
const calc = computed(() => summarize(lines.value, form));
const enrichedMap = computed(() => Object.fromEntries(calc.value.lines.map((l) => [l.gear_id, l])));
function enriched(gearId) { return enrichedMap.value[gearId]; }

const libFiltered = computed(() => {
  const kw = libQuery.value.trim().toLowerCase();
  return gearList.value.filter((g) => {
    if (libCat.value !== 'all' && g.category !== libCat.value) return false;
    if (kw && ![g.name, g.brand, g.sku, g.specs].some((s) => String(s).toLowerCase().includes(kw))) return false;
    return true;
  });
});

function catStyle(cat) {
  const meta = CATEGORY_META[cat];
  return { color: `var(${meta.colorVar})`, background: `var(${meta.softVar})` };
}

/* ---------- 退回原因 ---------- */
const returnedReasons = computed(() => {
  const review = reviews.value.find((r) => r.decision === 'return');
  if (!review) return [];
  return review.items.filter((i) => i.decision === 'return').map((i) => ({ gear_id: i.gear_id, gear_name: i.gear_name, reason: i.reason }));
});
function rejectReason(gearId) {
  return returnedReasons.value.find((r) => r.gear_id === gearId)?.reason || '';
}
function gearCategoryOf(gearId) {
  return gearList.value.find((g) => g.id === gearId)?.category || 'tent';
}

/* ---------- 勾选持久化（localStorage + 表格回显） ---------- */
function loadPersistedSelection() {
  try { return new Set(JSON.parse(localStorage.getItem(selectionKey) || '[]')); } catch { return new Set(); }
}
function persistSelection() {
  try { localStorage.setItem(selectionKey, JSON.stringify([...selectedIds.value])); } catch {}
}
function onSelectionChange(rows) {
  selectedIds.value = new Set(rows.map((r) => r.gear_id));
  persistSelection();
}
async function restoreSelection() {
  await nextTick();
  const saved = loadPersistedSelection();
  if (!saved.size || !cartTableRef.value) return;
  for (const row of lines.value) {
    if (saved.has(row.gear_id)) cartTableRef.value.toggleRowSelection(row, true);
  }
}

function rowClassName({ row }) {
  const e = enriched(row.gear_id);
  const cls = [];
  if (e?.flags?.weight || e?.flags?.budget) cls.push('cp-row-danger');
  if (rejectReason(row.gear_id)) cls.push('cp-row-returned');
  return cls.join(' ');
}

/* ---------- 行操作 ---------- */
function addGear(g) {
  const existing = lines.value.find((l) => l.gear_id === g.id);
  if (existing) {
    existing.qty = Math.min(99, existing.qty + 1);
  } else {
    lines.value.push({
      gear_id: g.id, gear_name: undefined, name: g.name, sku: g.sku,
      category: g.category, brand: g.brand, weight_g: g.weight_g, price_yuan: g.price_yuan,
      stock: g.stock, qty: 1,
    });
  }
  ElMessage.success({ message: `已加入「${g.name}」`, duration: 1200 });
}
function removeLine(gearId) {
  lines.value = lines.value.filter((l) => l.gear_id !== gearId);
  const next = new Set(selectedIds.value); next.delete(gearId); selectedIds.value = next; persistSelection();
}
async function removeSelected() {
  if (!selectedIds.value.size) return;
  try {
    await ElMessageBox.confirm(`确定移除勾选的 ${selectedIds.value.size} 个装备吗？`, '批量移除', { type: 'warning', confirmButtonText: '移除', cancelButtonText: '取消' });
  } catch { return; }
  const ids = selectedIds.value;
  lines.value = lines.value.filter((l) => !ids.has(l.gear_id));
  selectedIds.value = new Set();
  persistSelection();
}

/* ---------- 新单本地草稿备份（防刷新丢失） ---------- */
function saveLocalDraft() {
  if (!isNew) return;
  try {
    localStorage.setItem(newDraftKey, JSON.stringify({ form: { ...form }, lines: lines.value }));
  } catch {}
}
watch([form, lines], saveLocalDraft, { deep: true });

/* ---------- 数据加载 ---------- */
async function loadBase() {
  const [g, occ] = await Promise.all([api.get('/gear'), api.get('/gear/occupancy-summary')]);
  gearList.value = g.gear;
  occGlobal.value = occ.occupancy;
}

async function loadExisting() {
  const d = await api.get(`/orders/${routeId}`);
  order.value = d.order;
  reviews.value = d.reviews || [];
  occCart.value = d.occupancy || {};
  Object.assign(form, {
    title: d.order.title,
    capacity_persons: d.order.capacity_persons,
    season_level: d.order.season_level,
    weight_limit_g: d.order.weight_limit_g,
    budget_limit_yuan: d.order.budget_limit_yuan,
  });
  lines.value = d.items.map((i) => ({
    gear_id: i.gear_id, name: i.name, sku: i.sku, category: i.category, brand: i.brand,
    weight_g: i.weight_g, price_yuan: i.price_yuan, stock: i.stock, qty: i.qty,
  }));
  await restoreSelection();
}

async function init() {
  loading.value = true;
  try {
    await loadBase();
    if (isNew) {
      // 恢复未提交的新单草稿
      try {
        const raw = localStorage.getItem(newDraftKey);
        if (raw) {
          const draft = JSON.parse(raw);
          if (draft.form) Object.assign(form, draft.form);
          if (Array.isArray(draft.lines) && draft.lines.length) lines.value = draft.lines;
        }
      } catch {}
      // 从装备库「加入搭配单」跳转携带的 add 参数
      const addId = route.query.add;
      if (addId) {
        const g = gearList.value.find((x) => x.id === addId);
        if (g) addGear(g);
        router.replace({ path: route.path });
      }
      await restoreSelection();
    } else {
      await loadExisting();
    }
  } catch (e) {
    ElMessage.error(e.message || '搭配单加载失败');
  } finally {
    loading.value = false;
  }
}

function payload() {
  return {
    title: form.title.trim(),
    capacity_persons: form.capacity_persons,
    season_level: form.season_level,
    weight_limit_g: form.weight_limit_g,
    budget_limit_yuan: form.budget_limit_yuan,
    items: lines.value.map((l) => ({ gear_id: l.gear_id, qty: l.qty })),
  };
}

function validate() {
  if (!form.title.trim()) { ElMessage.warning('请先填写搭配单标题'); return false; }
  if (!lines.value.length) { ElMessage.warning('搭配区为空，请至少加入一件装备'); return false; }
  return true;
}

async function saveDraft() {
  if (!validate()) return;
  saving.value = true;
  try {
    if (isNew) {
      const d = await api.post('/orders', payload());
      localStorage.removeItem(newDraftKey);
      ElMessage.success('草稿已保存');
      router.replace(`/builder/${d.order.id}`); // 路径变化 → 组件按 path key 重挂载为既有单
      return;
    }
    const d = await api.put(`/orders/${routeId}`, payload());
    order.value = d.order;
    saveHint.value = `已自动保存 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
    ElMessage.success('草稿已保存');
  } catch (e) {
    ElMessage.error(e.message);
  } finally {
    saving.value = false;
  }
}

async function submitOrder() {
  if (!validate()) return;
  const warns = [];
  if (calc.value.weight_exceeded) warns.push(`整单重量超出上限 ${fmtG(calc.value.weight_over_g)}`);
  if (calc.value.budget_exceeded) warns.push(`整单预算超出上限 ${fmtMoney(calc.value.amount_over_yuan)}`);
  const overOcc = lines.value
    .map((l) => occCart.value[l.gear_id] || occGlobal.value[l.gear_id])
    .filter((o) => o?.overbooked);
  if (overOcc.length) warns.push(`${overOcc.length} 件装备存在跨单超占`);

  try {
    if (warns.length) {
      await ElMessageBox.confirm(
        `当前搭配存在 ${warns.length} 项风险：\n· ${warns.join('\n· ')}\n\n超限条目已在表中明确标红，仍可提交，店长会在对比快照中看到并决定通过或退回。是否继续提交？`,
        '提交前风险确认',
        { confirmButtonText: '仍要提交', cancelButtonText: '返回调整', type: 'warning', customClass: 'builder-confirm' },
      );
    }
  } catch { return; }

  submitting.value = true;
  try {
    let id = routeId;
    if (isNew) {
      const created = await api.post('/orders', payload());
      id = created.order.id;
      localStorage.removeItem(newDraftKey);
    } else {
      await api.put(`/orders/${id}`, payload());
    }
    const d = await api.post(`/orders/${id}/submit`, { change_note: isNew ? '首次提交审核' : undefined });
    ElMessage.success(`已提交，当前为 v${d.order.current_version}，等待店长审核`);
    router.push(`/orders/${id}`);
  } catch (e) {
    ElMessage.error(e.message);
  } finally {
    submitting.value = false;
  }
}

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/orders');
}

onMounted(init);
</script>

<style scoped>
.builder { display: flex; flex-direction: column; gap: var(--sp-4); }

.builder-head { padding: var(--sp-5); }
.builder-head__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.builder-head__main { flex: 1; min-width: 280px; }
.builder-back { margin-left: -8px; margin-bottom: 2px; }
.builder-title-input :deep(.el-input__wrapper) {
  box-shadow: none !important;
  background: transparent !important;
  padding: 0 !important;
  font-size: 21px;
  font-weight: 900;
}
.builder-title-input :deep(.el-input__inner) { font-size: 21px; font-weight: 900; }
.builder-meta-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 8px; font-size: 12.5px; }
.builder-return-hint { display: inline-flex; align-items: center; gap: 4px; color: var(--c-warning); font-weight: 700; font-size: 12.5px; }
.builder-head__actions { display: flex; gap: 10px; flex: none; }

.builder-form-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 18px; }
.bf-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.bf-field label { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--c-text-2); }
.bf-control { width: 100%; }
.bf-hint { font-size: 11.5px; color: var(--c-text-3); }

.builder-reasons { margin-top: 16px; border: 1px solid color-mix(in srgb, var(--c-warning) 40%, var(--c-border)); background: var(--c-warning-soft); border-radius: var(--r-md); padding: 12px 14px; display: grid; gap: 10px; }
.builder-reasons__title { display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 800; color: var(--c-warning); }
.builder-reason-item { display: flex; gap: 10px; align-items: flex-start; background: var(--c-surface); border-radius: var(--r-sm); padding: 10px 12px; }
.builder-reason-item__body b { font-size: 13px; }
.builder-reason-item__body p { font-size: 12.5px; line-height: 1.7; color: var(--c-text-2); margin-top: 2px; }

.builder-meters { grid-template-columns: repeat(2, minmax(0, 1fr)); }

.builder-grid { display: grid; grid-template-columns: 430px minmax(0, 1fr); gap: var(--sp-4); align-items: start; }
.builder-lib, .builder-cart { display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
.builder-cart .cart-table { min-width: 880px; }
.cart-cell-num { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; line-height: 1.35; }
.cart-cell-num b { font-size: 13.5px; font-weight: 800; }
.cart-cell-num small { font-size: 11px; }
.builder-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 14px 16px; border-bottom: 1px solid var(--c-border); }
.builder-panel-sub { font-size: 12px; font-weight: 500; }
.builder-lib-search { width: 190px; }
.builder-lib-cat { width: 108px; }

.builder-lib__list { padding: 10px; display: grid; gap: 6px; max-height: 640px; overflow-y: auto; }
.lib-row { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: var(--r-md); border: 1px solid transparent; transition: all 0.18s; }
.lib-row:hover { background: var(--c-surface-2); border-color: var(--c-border); }
.lib-row__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.lib-row__name { font-size: 14px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lib-row__meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--c-text-3); flex-wrap: wrap; }
.lib-row__price { color: var(--c-danger); font-size: 13.5px; }
.lib-row__stock.is-low { color: var(--c-danger); font-weight: 700; }
.lib-row__occ { margin-top: 1px; }
.lib-row__add { flex: none; }

.builder-cart__head { align-items: flex-start; }
.cart-qty { width: 90px; }
.cart-gear { display: flex; align-items: center; gap: 10px; min-width: 0; }
.cart-gear__text { min-width: 0; }
.cart-gear__name { font-size: 13.5px; font-weight: 800; line-height: 1.4; }
.cart-gear__sub { font-size: 11.5px; color: var(--c-text-3); margin-top: 2px; }
.cart-reject { display: flex; gap: 4px; align-items: flex-start; margin-top: 5px; font-size: 11.5px; color: var(--c-warning); font-weight: 600; line-height: 1.5; }
.cart-reject .el-icon { flex: none; margin-top: 1px; }
.is-over { color: var(--c-danger) !important; font-weight: 800; }

.builder-totals { padding: 14px 16px; border-top: 1px solid var(--c-border); display: grid; gap: 8px; background: var(--c-surface-2); }
.bt-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13.5px; color: var(--c-text-2); }
.bt-row b { font-size: 16px; color: var(--c-text); text-align: right; }
.bt-row b small { font-size: 12px; color: var(--c-text-3); font-weight: 600; }
.bt-row--flags { align-items: flex-start; }
.bt-flags { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.bt-flags__hint { font-size: 11.5px; }

.builder-action-bar { border-radius: 0; border-top: 1px solid var(--c-border); }
.builder-autosave { font-size: 12px; margin-left: auto; }

@media (max-width: 1199px) {
  .builder-grid { grid-template-columns: minmax(0, 1fr); }
  .builder-cart { order: 1; }
  .builder-lib { order: 2; }
  .builder-lib__list { max-height: 460px; }
  .builder-form-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 767px) {
  .builder-head { padding: 16px; }
  .builder-head__actions { width: 100%; }
  .builder-head__actions .el-button { flex: 1; }
  .builder-form-grid { grid-template-columns: minmax(0, 1fr); }
  .builder-meters { grid-template-columns: minmax(0, 1fr); }
  .builder-panel-head { padding: 12px; }
  .builder-lib-search, .builder-lib-cat { width: 100%; }
  .builder-lib .cp-toolbar { width: 100%; }
  .builder-autosave { width: 100%; margin-left: 0; order: 5; }
  .cart-qty { width: 88px; }
}
</style>
