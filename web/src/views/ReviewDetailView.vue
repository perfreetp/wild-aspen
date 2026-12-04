<template>
  <div class="cp-page review-detail" v-loading="loading">
    <template v-if="detail && current">
      <!-- 头部 -->
      <section class="cp-card rd-head">
        <div class="rd-head__main">
          <el-button text @click="router.push('/review')"><el-icon><ArrowLeft /></el-icon>审核队列</el-button>
          <div class="rd-head__title-row">
            <h2>{{ detail.order.title }}</h2>
            <StatusTag :status="detail.order.status" />
            <span class="cp-flag cp-flag--info">审核对象 v{{ current.version_no }}</span>
          </div>
          <div class="rd-head__code cp-num">{{ detail.order.code }} · 搭配师 {{ detail.order.stylist_name }} · {{ fmtDateTime(current.created_at) }} 提交</div>
          <p class="rd-head__note"><el-icon><EditPen /></el-icon>版本说明：{{ current.change_note }}</p>
          <div class="rd-meta">
            <span class="rd-meta__item"><el-icon><User /></el-icon>{{ detail.order.capacity_persons }} 人适用</span>
            <span class="rd-meta__item"><el-icon><Calendar /></el-icon>{{ seasonLabel(detail.order.season_level) }}</span>
            <span class="rd-meta__item"><el-icon><ScaleToOriginal /></el-icon>重量上限 {{ fmtG(current.weight_limit_g) }}</span>
            <span class="rd-meta__item"><el-icon><Wallet /></el-icon>预算上限 {{ fmtMoney(current.budget_limit_yuan) }}</span>
            <span v-if="previous" class="rd-meta__item"><el-icon><Historic /></el-icon>对比基线 v{{ previous.version_no }}（{{ fmtDateTime(previous.created_at) }}）</span>
            <span v-else class="rd-meta__item"><el-icon><Historic /></el-icon>首版提交，无更早版本</span>
          </div>
        </div>
        <div class="rd-head__actions">
          <el-button size="large" @click="router.push(`/orders/${detail.order.id}`)">查看单据详情</el-button>
        </div>
      </section>

      <!-- 核算结论 -->
      <div class="cp-grid cp-grid-2 rd-meters">
        <LimitMeter label="快照整单重量" icon="ScaleToOriginal" kind="weight" :current="currSummary.total_weight_g" :limit="current.weight_limit_g" />
        <LimitMeter label="快照整单预算" icon="Wallet" kind="money" :current="currSummary.total_amount_yuan" :limit="current.budget_limit_yuan" />
      </div>

      <!-- 对比快照 -->
      <section class="cp-card rd-compare">
        <header class="rd-compare__head">
          <div class="cp-section-head__title">
            <el-icon color="var(--brand-primary)"><DocumentCopy /></el-icon>
            对比快照
            <span class="rd-diff-stats">
              <span class="rd-diff-pill rd-diff-pill--add">新增 {{ diffStat.added }}</span>
              <span class="rd-diff-pill rd-diff-pill--rm">移除 {{ diffStat.removed }}</span>
              <span class="rd-diff-pill rd-diff-pill--qty">改量 {{ diffStat.qty }}</span>
              <span class="rd-diff-pill rd-diff-pill--same">不变 {{ diffStat.same }}</span>
            </span>
          </div>
          <div class="cp-toolbar">
            <el-radio-group v-model="mode" size="small">
              <el-radio-button value="diff">版本对比</el-radio-button>
              <el-radio-button value="current">当前快照</el-radio-button>
            </el-radio-group>
            <el-switch v-if="mode === 'diff'" v-model="onlyDiff" active-text="仅看差异" inline-prompt />
            <ZoomControls />
          </div>
        </header>

        <!-- 快捷原因 -->
        <div v-if="canReview" class="rd-quick-reasons">
          <span class="rd-quick-reasons__label"><el-icon><MagicStick /></el-icon>快捷填写退回原因（应用到已勾选条目）：</span>
          <button v-for="r in QUICK_REASONS" :key="r" type="button" class="rd-quick-chip" @click="applyQuickReason(r)">{{ r }}</button>
        </div>

        <div class="cp-table-scroll cp-table-scroll--wide rd-table-scroll">
          <el-table
            :data="tableRows"
            row-key="gear_id"
            class="zoom-scope rd-table"
            :row-class-name="rowClassName"
            size="default"
          >
            <el-table-column label="装备" min-width="230" fixed="left">
              <template #default="{ row }">
                <div class="rd-gear">
                  <GearArt :category="row.category" :size="42" />
                  <div class="rd-gear__text">
                    <div class="rd-gear__name">{{ row.gear_name }}</div>
                    <div class="rd-gear__sub">{{ row.gear_brand }}</div>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="分类" width="82">
              <template #default="{ row }">
                <span class="cp-cat-chip" :style="catStyle(row.category)"><span class="cp-cat-dot"></span>{{ categoryLabel(row.category) }}</span>
              </template>
            </el-table-column>
            <el-table-column v-if="mode === 'diff'" :label="`上版 v${previous?.version_no ?? '—'}`" width="96" align="center">
              <template #default="{ row }">
                <span v-if="row.prev_qty !== null && row.prev_qty > 0" class="cp-num rd-qty-prev">×{{ row.prev_qty }}</span>
                <span v-else class="cp-muted">—</span>
              </template>
            </el-table-column>
            <el-table-column :label="`本版 v${current.version_no}`" width="96" align="center">
              <template #default="{ row }">
                <b v-if="row.curr_qty > 0" class="cp-num rd-qty-curr">×{{ row.curr_qty }}</b>
                <span v-else class="cp-muted">已移除</span>
              </template>
            </el-table-column>
            <el-table-column v-if="mode === 'diff'" label="变化" width="104" align="center">
              <template #default="{ row }">
                <span v-if="row.change === 'added'" class="cp-flag cp-flag--ok">新增 +{{ row.curr_qty }}</span>
                <span v-else-if="row.change === 'removed'" class="cp-flag cp-flag--danger">移除</span>
                <span v-else-if="row.change === 'qty'" class="cp-flag cp-flag--warning">{{ row.qty_delta > 0 ? '+' : '' }}{{ row.qty_delta }} 件</span>
                <span v-else class="cp-flag cp-flag--info">不变</span>
              </template>
            </el-table-column>
            <el-table-column label="单件重量" width="96" align="right">
              <template #default="{ row }"><span class="cp-num">{{ fmtG(row.weight_g) }}</span></template>
            </el-table-column>
            <el-table-column label="小计重量" width="112" align="right">
              <template #default="{ row }">
                <span class="cp-num" :class="{ 'is-over': row.flags?.weight }">{{ fmtG(row.curr_line_weight) }}</span>
                <FlagTag v-if="row.flags?.weight" :flags="{ weight: true }" />
              </template>
            </el-table-column>
            <el-table-column label="小计金额" width="120" align="right">
              <template #default="{ row }">
                <span class="cp-num" :class="{ 'is-over': row.flags?.budget }">{{ fmtMoney(row.curr_line_amount) }}</span>
                <FlagTag v-if="row.flags?.budget" :flags="{ budget: true }" />
              </template>
            </el-table-column>
            <el-table-column label="超限标记" width="132">
              <template #default="{ row }"><FlagTag :flags="row.flags || {}" show-ok /></template>
            </el-table-column>
            <el-table-column v-if="canReview" label="审核判定" width="92" align="center">
              <template #default="{ row }">
                <el-checkbox
                  v-if="!row.removed"
                  :model-value="isChecked(row.gear_id)"
                  @change="(v) => toggleCheck(row.gear_id, v)"
                  class="rd-check"
                >退回</el-checkbox>
                <span v-else class="cp-muted">—</span>
              </template>
            </el-table-column>
            <el-table-column v-if="canReview" label="退回原因（勾选后必填）" min-width="260">
              <template #default="{ row }">
                <el-input
                  v-if="!row.removed && isChecked(row.gear_id)"
                  v-model="draft.reasons[row.gear_id]"
                  type="textarea"
                  :rows="2"
                  size="small"
                  maxlength="200"
                  show-word-limit
                  placeholder="写明退回原因，搭配师改版时可见，如：温标不足 / 重量超限 / 接口不匹配"
                  class="rd-reason-input"
                />
                <span v-else-if="!row.removed" class="cp-muted rd-reason-placeholder">勾选「退回」后填写原因</span>
                <span v-else class="cp-muted">该条目已在本版移除</span>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <div v-if="!canReview" class="rd-locked">
          <el-icon><Lock /></el-icon>
          该单据当前状态为「{{ statusText }}」，审核已完成，以下为提交时的快照对比（可在单据详情查看审核记录）。
          <el-button type="primary" plain size="small" @click="router.push(`/orders/${detail.order.id}`)">查看审核记录</el-button>
        </div>

        <!-- 底部审核操作条 -->
        <div v-if="canReview" class="rd-action-bar">
          <el-input
            v-model="draft.comment"
            placeholder="审核总评（可选，会随审核记录保存）"
            class="rd-comment"
            clearable
          />
          <div class="rd-action-bar__right">
            <span class="rd-selected">已勾选退回 <b class="cp-num">{{ checkedCount }}</b> 项</span>
            <el-button type="success" size="large" :loading="submitting" @click="approveAll">
              <el-icon style="margin-right:4px"><CircleCheck /></el-icon>整单通过
            </el-button>
            <el-button type="danger" size="large" :disabled="checkedCount === 0" :loading="submitting" @click="returnItems">
              <el-icon style="margin-right:4px"><RefreshLeft /></el-icon>提交逐项退回
            </el-button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import GearArt from '../components/GearArt.vue';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import ZoomControls from '../components/ZoomControls.vue';
import LimitMeter from '../components/LimitMeter.vue';
import { api } from '../api/client.js';
import { summarize, diffVersions } from '../utils/calc.js';
import { CATEGORY_META, categoryLabel, seasonLabel, fmtG, fmtMoney, fmtDateTime, STATUS_META } from '../utils/format.js';

const QUICK_REASONS = ['重量超限，请换更轻量款或减量', '预算超限，请缩减数量或换高性价比款', '季节/人数档位与装备温标不符', '该装备被多单占用且超库存，请协调替换'];

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const submitting = ref(false);
const detail = ref(null);
const mode = ref('diff');
const onlyDiff = ref(false);

const orderId = String(route.params.id);

const current = computed(() => detail.value?.current_version || null);
const previous = computed(() => detail.value?.previous_version || null);
const canReview = computed(() => detail.value?.order?.status === 'pending' && !!current.value);
const statusText = computed(() => STATUS_META[detail.value?.order?.status]?.label || '—');

const currSummary = computed(() => {
  if (!current.value) return { lines: [], total_weight_g: 0, total_amount_yuan: 0, weight_limit_g: 0, budget_limit_yuan: 0, weight_exceeded: false, budget_exceeded: false, line_count: 0, item_count: 0 };
  return summarize(current.value.items, {
    weight_limit_g: current.value.weight_limit_g,
    budget_limit_yuan: current.value.budget_limit_yuan,
  });
});
const flagMap = computed(() => Object.fromEntries(currSummary.value.lines.map((l) => [l.gear_id, l.flags])));

/* 勾选 + 原因持久化（按单据+版本隔离，刷新/切主题/往返不丢） */
const draft = ref({ checked: [], reasons: {}, comment: '' });
let draftKey = `cp:review-draft:${orderId}`;
watch(draft, (v) => {
  try { localStorage.setItem(draftKey, JSON.stringify(v)); } catch {}
}, { deep: true });

const checkedCount = computed(() => draft.value.checked.filter((id) => current.value?.items.some((i) => i.gear_id === id)).length);
function isChecked(id) { return draft.value.checked.includes(id); }
function toggleCheck(id, v) {
  const arr = draft.value.checked;
  const i = arr.indexOf(id);
  if (v && i === -1) arr.push(id);
  if (!v && i !== -1) arr.splice(i, 1);
  if (!v) delete draft.value.reasons[id];
}
function applyQuickReason(text) {
  if (!checkedCount.value) { ElMessage.info('请先勾选要退回的条目'); return; }
  for (const id of draft.value.checked) {
    if (!current.value.items.some((i) => i.gear_id === id)) continue;
    const old = draft.value.reasons[id] || '';
    if (!old) draft.value.reasons[id] = text;
    else if (!old.includes(text)) draft.value.reasons[id] = `${old}；${text}`;
  }
  ElMessage.success('已填入快捷原因，可继续编辑');
}

/* 表格行（统一两种模式） */
const diffRows = computed(() => diffVersions(previous.value?.items || [], current.value?.items || []));
const diffStat = computed(() => {
  const s = { added: 0, removed: 0, qty: 0, same: 0 };
  for (const r of diffRows.value) s[r.change] = (s[r.change] || 0) + 1;
  return s;
});

const tableRows = computed(() => {
  if (!current.value) return [];
  if (mode.value === 'current') {
    return currSummary.value.lines.map((l) => ({
      gear_id: l.gear_id, gear_name: l.name, category: l.category, gear_brand: l.brand,
      weight_g: l.weight_g, price_yuan: l.price_yuan,
      prev_qty: null, curr_qty: l.qty, qty_delta: 0, change: 'current', removed: false,
      curr_line_weight: l.line_weight_g, curr_line_amount: l.line_amount_yuan, flags: l.flags,
    }));
  }
  let rows = diffRows.value.map((r) => ({ ...r, flags: r.removed ? {} : (flagMap.value[r.gear_id] || {}) }));
  if (onlyDiff.value) rows = rows.filter((r) => r.change !== 'same');
  return rows;
});

function catStyle(cat) {
  const meta = CATEGORY_META[cat];
  return { color: `var(${meta.colorVar})`, background: `var(${meta.softVar})` };
}
function rowClassName({ row }) {
  const cls = [];
  if (row.flags?.weight || row.flags?.budget) cls.push('cp-row-danger');
  if (row.removed) cls.push('cp-row-returned');
  return cls.join(' ');
}

/* ---------- 提交审核决策 ---------- */
function buildItemDecisions() {
  return current.value.items.map((vi) => {
    const checked = draft.value.checked.includes(vi.gear_id);
    return {
      gear_id: vi.gear_id,
      decision: checked ? 'return' : 'keep',
      reason: checked ? (draft.value.reasons[vi.gear_id] || '').trim() : '',
    };
  });
}

async function approveAll() {
  const warns = [];
  if (currSummary.value.weight_exceeded) warns.push(`重量超重 ${fmtG(currSummary.value.weight_over_g)}`);
  if (currSummary.value.budget_exceeded) warns.push(`预算超 ${fmtMoney(currSummary.value.amount_over_yuan)}`);
  try {
    await ElMessageBox.confirm(
      warns.length
        ? `该快照存在：${warns.join('、')}。这些条目已在表中明确标红，确认整单通过吗？`
        : '确认整单通过该版本搭配吗？通过后单据进入「已通过」，装备占用正式生效。',
      '整单通过确认',
      { confirmButtonText: '确认通过', cancelButtonText: '再看看', type: warns.length ? 'warning' : 'success' },
    );
  } catch { return; }
  submitting.value = true;
  try {
    await api.post(`/orders/${orderId}/review`, {
      reviewer_id: sessionUserId(),
      decision: 'approve',
      comment: draft.value.comment,
      item_decisions: [],
    });
    localStorage.removeItem(draftKey);
    ElMessage.success('已整单通过');
    router.push('/review');
  } catch (e) {
    ElMessage.error(e.message);
  } finally {
    submitting.value = false;
  }
}

async function returnItems() {
  if (checkedCount.value === 0) { ElMessage.warning('请先勾选需要退回的条目'); return; }
  const missing = draft.value.checked
    .filter((id) => current.value.items.some((i) => i.gear_id === id))
    .find((id) => !(draft.value.reasons[id] || '').trim());
  if (missing) {
    const name = current.value.items.find((i) => i.gear_id === missing)?.gear_name || missing;
    ElMessage.error(`请为退回条目「${name}」填写原因`);
    return;
  }
  try {
    await ElMessageBox.confirm(
      `将把 ${checkedCount.value} 个条目逐项退回并附上原因，搭配师改版后会生成新版本。确认提交退回？`,
      '逐项退回确认',
      { confirmButtonText: '提交退回', cancelButtonText: '取消', type: 'warning' },
    );
  } catch { return; }
  submitting.value = true;
  try {
    await api.post(`/orders/${orderId}/review`, {
      reviewer_id: sessionUserId(),
      decision: 'return',
      comment: draft.value.comment,
      item_decisions: buildItemDecisions(),
    });
    localStorage.removeItem(draftKey);
    ElMessage.success('已逐项退回，搭配师可在工作台看到修改意见');
    router.push('/review');
  } catch (e) {
    ElMessage.error(e.message);
  } finally {
    submitting.value = false;
  }
}

function sessionUserId() {
  try {
    const s = JSON.parse(localStorage.getItem('cp-session') || 'null');
    return s?.id || 'u-chen';
  } catch { return 'u-chen'; }
}

onMounted(async () => {
  try {
    detail.value = await api.get(`/orders/${orderId}`);
    if (detail.value.current_version) {
      draftKey = `cp:review-draft:${orderId}:v${detail.value.current_version.version_no}`;
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) draft.value = { ...draft.value, ...JSON.parse(raw) };
      } catch {}
    }
  } catch (e) {
    ElMessage.error(e.message || '审核单加载失败');
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.review-detail { display: flex; flex-direction: column; gap: var(--sp-4); }
.rd-head { padding: var(--sp-5); }
.rd-head__main { min-width: 0; }
.rd-head__title-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 6px 0; }
.rd-head__title-row h2 { font-size: 22px; font-weight: 900; }
.rd-head__code { font-size: 12.5px; color: var(--brand-primary); font-weight: 700; }
.rd-head__note { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--c-text-2); margin-top: 8px; line-height: 1.7; }
.rd-meta { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px; }
.rd-meta__item { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--c-text-2); padding: 5px 12px; border-radius: var(--r-pill); background: var(--c-surface-2); border: 1px solid var(--c-border); }
.rd-head__actions { margin-top: 14px; }

.rd-meters { grid-template-columns: repeat(2, minmax(0, 1fr)); }

.rd-compare { overflow: hidden; }
.rd-compare__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 14px 16px; border-bottom: 1px solid var(--c-border); }
.rd-diff-stats { display: inline-flex; gap: 6px; flex-wrap: wrap; }
.rd-diff-pill { font-size: 11.5px; font-weight: 700; padding: 2px 9px; border-radius: var(--r-pill); border: 1px solid var(--c-border); color: var(--c-text-2); background: var(--c-surface-2); }
.rd-diff-pill--add { color: var(--c-success); background: var(--c-success-soft); border-color: color-mix(in srgb, var(--c-success) 30%, transparent); }
.rd-diff-pill--rm { color: var(--c-danger); background: var(--c-danger-soft); border-color: color-mix(in srgb, var(--c-danger) 30%, transparent); }
.rd-diff-pill--qty { color: var(--c-warning); background: var(--c-warning-soft); border-color: color-mix(in srgb, var(--c-warning) 30%, transparent); }

.rd-quick-reasons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid var(--c-border); background: var(--c-surface-2); }
.rd-quick-reasons__label { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 700; color: var(--c-text-2); }
.rd-quick-chip {
  font-size: 12px; font-weight: 600; padding: 4px 11px; border-radius: var(--r-pill);
  border: 1px dashed var(--c-border-strong); background: var(--c-surface); color: var(--c-text-2);
  cursor: pointer; transition: all 0.18s;
}
.rd-quick-chip:hover { border-style: solid; border-color: var(--brand-primary); color: var(--brand-primary); background: var(--brand-primary-soft); }

.rd-table-scroll { border-radius: 0; }
.rd-table { min-width: 1180px; }
.rd-gear { display: flex; align-items: center; gap: 10px; min-width: 0; }
.rd-gear__text { min-width: 0; }
.rd-gear__name { font-size: 13.5px; font-weight: 800; line-height: 1.4; }
.rd-gear__sub { font-size: 11.5px; color: var(--c-text-3); margin-top: 2px; }
.rd-qty-prev { color: var(--c-text-3); text-decoration: line-through; }
.rd-qty-curr { color: var(--c-text); font-size: 14px; }
.is-over { color: var(--c-danger) !important; font-weight: 800; }
.rd-check { margin-right: 0; height: auto; }
.rd-reason-input { min-width: 220px; }
.rd-reason-placeholder { font-size: 12px; }

.rd-locked { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 14px 16px; background: var(--c-surface-2); border-top: 1px solid var(--c-border); font-size: 13px; color: var(--c-text-2); }

.rd-action-bar {
  position: sticky;
  bottom: 12px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 12px 16px;
  margin: 0 12px 12px;
  border: 1px solid var(--c-border);
  border-radius: var(--r-lg);
  background: var(--c-header-bg);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: var(--shadow-3);
}
.rd-comment { flex: 1; min-width: 220px; }
.rd-action-bar__right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-left: auto; }
.rd-selected { font-size: 13px; color: var(--c-text-2); font-weight: 600; }
.rd-selected b { color: var(--c-danger); font-size: 16px; }

@media (max-width: 1199px) {
  .rd-meters { grid-template-columns: minmax(0, 1fr); }
  /* 平板档：对比快照表保持横向滑动（容器原生 overflow-x） */
  .rd-table { min-width: 1080px; }
  .rd-action-bar { position: static; margin: 0; border-radius: 0 0 var(--r-lg) var(--r-lg); border-left: none; border-right: none; border-bottom: none; }
}
@media (max-width: 767px) {
  .rd-head { padding: 16px; }
  .rd-head__title-row h2 { font-size: 18px; }
  .rd-compare__head { padding: 12px; }
  .rd-quick-reasons { padding: 10px 12px; }
  .rd-action-bar { padding: 12px; }
  .rd-comment { flex-basis: 100%; }
  .rd-action-bar__right { width: 100%; }
  .rd-action-bar__right .el-button { flex: 1; }
  .rd-table { min-width: 1040px; }
}
</style>
