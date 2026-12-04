<template>
  <div class="cp-page detail-page" v-loading="loading">
    <template v-if="detail">
      <!-- 头部 -->
      <section class="cp-card detail-head">
        <div class="detail-head__main">
          <el-button text @click="router.back()"><el-icon><ArrowLeft /></el-icon>返回</el-button>
          <div class="detail-head__title-row">
            <h2>{{ detail.order.title }}</h2>
            <StatusTag :status="detail.order.status" size="large" />
          </div>
          <div class="detail-head__code cp-num">{{ detail.order.code }} · 搭配师 {{ detail.order.stylist_name }}（{{ detail.order.stylist_title }}）</div>
          <div class="detail-meta">
            <span class="detail-meta__item"><el-icon><User /></el-icon>{{ detail.order.capacity_persons }} 人适用</span>
            <span class="detail-meta__item"><el-icon><Calendar /></el-icon>{{ seasonLabel(detail.order.season_level) }}</span>
            <span class="detail-meta__item" :class="{ 'is-over': detail.totals.weight_exceeded }">
              <el-icon><ScaleToOriginal /></el-icon>重量上限 {{ fmtG(detail.order.weight_limit_g) }}
            </span>
            <span class="detail-meta__item" :class="{ 'is-over': detail.totals.budget_exceeded }">
              <el-icon><Wallet /></el-icon>预算上限 {{ fmtMoney(detail.order.budget_limit_yuan) }}
            </span>
            <span class="detail-meta__item cp-muted"><el-icon><Clock /></el-icon>更新于 {{ fmtDateTime(detail.order.updated_at) }}</span>
          </div>
        </div>
        <div class="detail-head__actions">
          <el-button v-if="session.isStylist && (detail.order.status === 'draft' || detail.order.status === 'returned')" type="primary" size="large" @click="router.push(`/builder/${detail.order.id}`)">
            <el-icon style="margin-right:4px"><EditPen /></el-icon>{{ detail.order.status === 'returned' ? '按意见改版' : '继续编辑' }}
          </el-button>
          <el-button v-if="session.isManager && detail.order.status === 'pending'" type="danger" size="large" @click="router.push(`/review/${detail.order.id}`)">
            <el-icon style="margin-right:4px"><Checked /></el-icon>前往审核
          </el-button>
          <el-button size="large" @click="router.push('/orders')">单据列表</el-button>
        </div>
      </section>

      <div class="detail-cols">
        <!-- 快照表 -->
        <section class="cp-card detail-snapshot">
          <header class="detail-panel-head">
            <div class="cp-section-head__title">
              <el-icon color="var(--brand-primary)"><Document /></el-icon>
              搭配快照
              <el-select v-model="selectedVersionId" size="small" class="detail-version-select" :disabled="!detail.versions.length">
                <el-option v-for="v in detail.versions" :key="v.id" :value="v.id" :label="`v${v.version_no} · ${v.change_note.slice(0, 18)}`" />
              </el-select>
              <span v-if="viewVersion" class="cp-flag cp-flag--info">v{{ viewVersion.version_no }} 快照 · {{ viewVersion.created_by_name }} · {{ fmtDateTime(viewVersion.created_at) }}</span>
              <span v-else class="cp-flag cp-flag--info">工作稿（未提交）</span>
            </div>
            <ZoomControls />
          </header>

          <!-- 快照核算条 -->
          <div class="detail-snapshot__summary" :class="{ 'is-over': viewSummary.weight_exceeded || viewSummary.budget_exceeded }">
            <div class="ds-summary-item">
              <span>整单重量</span>
              <b class="cp-num" :class="{ 'is-over': viewSummary.weight_exceeded }">{{ fmtG(viewSummary.total_weight_g) }}</b>
              <small class="cp-muted">/ {{ fmtG(viewSummary.weight_limit_g) }}</small>
              <FlagTag v-if="viewSummary.weight_exceeded" :flags="{ weight: true }" />
            </div>
            <div class="ds-summary-item">
              <span>整单预算</span>
              <b class="cp-num" :class="{ 'is-over': viewSummary.budget_exceeded }">{{ fmtMoney(viewSummary.total_amount_yuan) }}</b>
              <small class="cp-muted">/ {{ fmtMoney(viewSummary.budget_limit_yuan) }}</small>
              <FlagTag v-if="viewSummary.budget_exceeded" :flags="{ budget: true }" />
            </div>
            <div class="ds-summary-item">
              <span>条目 / 件数</span>
              <b class="cp-num">{{ viewSummary.line_count }} 种 / {{ viewSummary.item_count }} 件</b>
            </div>
          </div>

          <div class="cp-table-scroll cp-table-scroll--wide">
            <el-table :data="viewLines" row-key="gear_id" class="zoom-scope" :row-class-name="snapshotRowClass">
              <el-table-column label="装备" min-width="240">
                <template #default="{ row }">
                  <div class="snap-gear">
                    <GearArt :category="row.category" :size="42" />
                    <div>
                      <div class="snap-gear__name">{{ row.gear_name || row.name }}</div>
                      <div class="snap-gear__sub">{{ row.gear_brand || row.brand }} · {{ row.sku || '' }}</div>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="分类" width="86">
                <template #default="{ row }">
                  <span class="cp-cat-chip" :style="catStyle(row.category)"><span class="cp-cat-dot"></span>{{ categoryLabel(row.category) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="数量" width="76" align="center">
                <template #default="{ row }"><b class="cp-num">×{{ row.qty }}</b></template>
              </el-table-column>
              <el-table-column label="单件重量" width="96" align="right">
                <template #default="{ row }"><span class="cp-num">{{ fmtG(row.weight_g) }}</span></template>
              </el-table-column>
              <el-table-column label="小计重量" width="110" align="right">
                <template #default="{ row }">
                  <span class="cp-num" :class="{ 'is-over': row.flags?.weight }">{{ fmtG(row.line_weight_g ?? row.weight_g * row.qty) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="小计金额" width="118" align="right">
                <template #default="{ row }">
                  <span class="cp-num" :class="{ 'is-over': row.flags?.budget }">{{ fmtMoney(row.line_amount_yuan ?? row.price_yuan * row.qty) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="标记" width="130">
                <template #default="{ row }"><FlagTag :flags="row.flags || {}" show-ok /></template>
              </el-table-column>
            </el-table>
          </div>
        </section>

        <!-- 侧栏：版本历史 + 审核记录 -->
        <aside class="detail-side">
          <section class="cp-card detail-timeline">
            <header class="detail-panel-head"><div class="cp-section-head__title"><el-icon><Historic /></el-icon>版本留痕</div></header>
            <div class="timeline">
              <div v-for="v in detail.versions" :key="v.id" class="timeline-item" :class="{ 'is-current': v.id === selectedVersionId }" @click="selectedVersionId = v.id">
                <div class="timeline-item__dot"></div>
                <div class="timeline-item__body">
                  <div class="timeline-item__top">
                    <b class="cp-num">v{{ v.version_no }}</b>
                    <span class="cp-muted">{{ fmtDateTime(v.created_at) }}</span>
                  </div>
                  <p class="timeline-item__note">{{ v.change_note }}</p>
                  <div class="timeline-item__meta">{{ v.created_by_name }} 提交 · {{ fmtG(v.total_weight_g) }} · {{ fmtMoney(v.total_amount_yuan) }}</div>
                  <div v-if="v.weight_over_g || v.amount_over_yuan" class="timeline-item__flags">
                    <FlagTag v-if="v.weight_over_g" :flags="{ weight: true }" />
                    <FlagTag v-if="v.amount_over_yuan" :flags="{ budget: true }" />
                  </div>
                </div>
              </div>
              <div v-if="!detail.versions.length" class="cp-empty" style="padding: 24px">
                <div class="cp-empty__desc">草稿尚未提交，提交后会生成 v1 快照。</div>
              </div>
            </div>
          </section>

          <section class="cp-card detail-reviews">
            <header class="detail-panel-head"><div class="cp-section-head__title"><el-icon><ChatDotRound /></el-icon>审核记录</div></header>
            <div class="reviews-list">
              <div v-for="r in detail.reviews" :key="r.id" class="review-card" :class="`review-card--${r.decision}`">
                <div class="review-card__head">
                  <el-tag :type="r.decision === 'approve' ? 'success' : 'danger'" size="small" effect="dark">
                    {{ r.decision === 'approve' ? '整单通过' : '逐项退回' }}
                  </el-tag>
                  <span class="cp-muted">{{ r.reviewer_name }} · v{{ r.version_no }} · {{ fmtDateTime(r.created_at) }}</span>
                </div>
                <p v-if="r.comment" class="review-card__comment">{{ r.comment }}</p>
                <div v-for="ri in r.items.filter(i => i.decision === 'return')" :key="ri.id" class="review-item">
                  <div class="review-item__name"><el-icon><WarningFilled /></el-icon>{{ ri.gear_name }}</div>
                  <p>{{ ri.reason }}</p>
                </div>
                <div v-if="r.decision === 'approve'" class="review-card__ok">
                  <el-icon><CircleCheckFilled /></el-icon>该版本全部条目审核通过
                </div>
              </div>
              <div v-if="!detail.reviews.length" class="cp-empty" style="padding: 24px">
                <div class="cp-empty__desc">暂无审核记录，提交后由店长审核。</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import GearArt from '../components/GearArt.vue';
import ZoomControls from '../components/ZoomControls.vue';
import { api } from '../api/client.js';
import { summarize } from '../utils/calc.js';
import { useSessionStore } from '../stores/session.js';
import { CATEGORY_META, categoryLabel, seasonLabel, fmtG, fmtMoney, fmtDateTime } from '../utils/format.js';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const loading = ref(true);
const detail = ref(null);
const selectedVersionId = ref(null);

const viewVersion = computed(() => detail.value?.versions.find((v) => v.id === selectedVersionId.value) || null);

const viewLines = computed(() => {
  const d = detail.value;
  if (!d) return [];
  if (viewVersion.value) {
    return summarize(viewVersion.value.items, {
      weight_limit_g: viewVersion.value.weight_limit_g,
      budget_limit_yuan: viewVersion.value.budget_limit_yuan,
    }).lines;
  }
  // 草稿工作稿：服务端已带 flags
  return d.items;
});

const viewSummary = computed(() => {
  const d = detail.value;
  if (!d) return {};
  if (viewVersion.value) {
    return summarize(viewVersion.value.items, {
      weight_limit_g: viewVersion.value.weight_limit_g,
      budget_limit_yuan: viewVersion.value.budget_limit_yuan,
    });
  }
  return d.totals;
});

function catStyle(cat) {
  const meta = CATEGORY_META[cat];
  return { color: `var(${meta.colorVar})`, background: `var(${meta.softVar})` };
}
function snapshotRowClass({ row }) {
  return row.flags?.weight || row.flags?.budget ? 'cp-row-danger' : '';
}

onMounted(async () => {
  try {
    detail.value = await api.get(`/orders/${route.params.id}`);
    selectedVersionId.value = detail.value.current_version?.id || detail.value.versions[0]?.id || null;
  } catch (e) {
    // 404 等
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.detail-page { display: flex; flex-direction: column; gap: var(--sp-4); }
.detail-head { padding: var(--sp-5); display: flex; justify-content: space-between; gap: 20px; flex-wrap: wrap; }
.detail-head__main { min-width: 0; flex: 1; }
.detail-head__title-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 6px 0 4px; }
.detail-head__title-row h2 { font-size: 22px; font-weight: 900; }
.detail-head__code { font-size: 12.5px; color: var(--brand-primary); font-weight: 700; }
.detail-meta { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px; }
.detail-meta__item { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 600; color: var(--c-text-2); padding: 5px 12px; border-radius: var(--r-pill); background: var(--c-surface-2); border: 1px solid var(--c-border); }
.detail-meta__item.is-over { color: var(--c-danger); background: var(--c-danger-soft); border-color: color-mix(in srgb, var(--c-danger) 35%, transparent); }
.detail-head__actions { display: flex; gap: 10px; align-items: flex-start; flex-wrap: wrap; }

.detail-cols { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: var(--sp-4); align-items: start; }
.detail-snapshot { overflow: hidden; }
.detail-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 14px 16px; border-bottom: 1px solid var(--c-border); }
.detail-version-select { width: 230px; }
.detail-snapshot__summary { display: flex; gap: 24px; flex-wrap: wrap; padding: 12px 16px; background: var(--c-surface-2); border-bottom: 1px solid var(--c-border); }
.ds-summary-item { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--c-text-2); flex-wrap: wrap; }
.ds-summary-item b { font-size: 16px; color: var(--c-text); }
.is-over { color: var(--c-danger) !important; font-weight: 800; }
.snap-gear { display: flex; align-items: center; gap: 10px; min-width: 0; }
.snap-gear__name { font-size: 13.5px; font-weight: 800; }
.snap-gear__sub { font-size: 11.5px; color: var(--c-text-3); margin-top: 2px; }

.detail-side { display: grid; gap: var(--sp-4); position: sticky; top: calc(var(--topbar-h) + 16px); }
.timeline { padding: 16px 16px 8px; max-height: 420px; overflow-y: auto; }
.timeline-item { position: relative; display: flex; gap: 12px; padding-bottom: 18px; cursor: pointer; }
.timeline-item:not(:last-child)::before { content: ''; position: absolute; left: 5px; top: 14px; bottom: 0; width: 2px; background: var(--c-border); }
.timeline-item__dot { width: 12px; height: 12px; border-radius: 50%; background: var(--c-border-strong); margin-top: 4px; flex: none; box-shadow: 0 0 0 3px var(--c-surface); }
.timeline-item.is-current .timeline-item__dot { background: var(--brand-primary); box-shadow: 0 0 0 3px var(--brand-primary-soft); }
.timeline-item__body { min-width: 0; flex: 1; }
.timeline-item__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.timeline-item__top b { color: var(--brand-primary); font-size: 14px; }
.timeline-item__top span { font-size: 11px; }
.timeline-item__note { font-size: 12.5px; line-height: 1.6; margin: 4px 0; color: var(--c-text); }
.timeline-item__meta { font-size: 11.5px; color: var(--c-text-3); }
.timeline-item__flags { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
.timeline-item.is-current .timeline-item__body { background: var(--brand-primary-soft); border-radius: var(--r-sm); padding: 8px 10px; margin: -4px -10px 0; }

.reviews-list { padding: 12px; display: grid; gap: 10px; max-height: 520px; overflow-y: auto; }
.review-card { border: 1px solid var(--c-border); border-radius: var(--r-md); padding: 12px; display: grid; gap: 8px; }
.review-card--return { border-color: color-mix(in srgb, var(--c-danger) 35%, var(--c-border)); background: color-mix(in srgb, var(--c-danger) 4%, var(--c-surface)); }
.review-card--approve { border-color: color-mix(in srgb, var(--c-success) 35%, var(--c-border)); }
.review-card__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.review-card__head .cp-muted { font-size: 11px; }
.review-card__comment { font-size: 12.5px; line-height: 1.7; color: var(--c-text-2); }
.review-item { background: var(--c-surface); border-radius: var(--r-sm); padding: 8px 10px; border-left: 3px solid var(--c-danger); }
.review-item__name { display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 800; color: var(--c-danger); }
.review-item p { font-size: 12px; line-height: 1.7; color: var(--c-text-2); margin-top: 3px; }
.review-card__ok { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--c-success); }

@media (max-width: 1199px) {
  .detail-cols { grid-template-columns: minmax(0, 1fr); }
  .detail-side { position: static; }
}
@media (max-width: 767px) {
  .detail-head { padding: 16px; }
  .detail-head__actions { width: 100%; }
  .detail-head__actions .el-button { flex: 1; }
  .detail-head__title-row h2 { font-size: 18px; }
  .detail-panel-head { padding: 12px; }
  .detail-version-select { width: 100%; order: 3; }
  .detail-snapshot__summary { gap: 12px; }
}
</style>
