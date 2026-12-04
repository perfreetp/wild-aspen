<template>
  <div class="cp-page review-queue" v-loading="loading">
    <div class="rq-head">
      <div>
        <h2 class="rq-title">店长审核台</h2>
        <p class="cp-muted rq-sub">查看搭配师提交的版本快照，可整单通过，或勾选问题条目逐项退回并写明原因</p>
      </div>
      <div class="rq-head__stats">
        <div class="rq-pill rq-pill--warning"><b class="cp-num">{{ pending.length }}</b><span>待审核</span></div>
        <div class="rq-pill rq-pill--danger"><b class="cp-num">{{ violationOrders }}</b><span>含超限项</span></div>
      </div>
    </div>

    <div v-if="pending.length" class="rq-list">
      <article v-for="o in pending" :key="o.id" class="cp-card rq-card" :class="{ 'is-violation': o.totals.weight_exceeded || o.totals.budget_exceeded }" @click="open(o)">
        <div class="rq-card__main">
          <div class="rq-card__top">
            <span class="rq-code cp-num">{{ o.code }}</span>
            <StatusTag status="pending" />
            <span class="rq-ver cp-flag cp-flag--info">v{{ o.current_version }}</span>
            <span class="rq-time cp-muted"><el-icon><Clock /></el-icon>{{ timeAgo(o.updated_at) }}提交</span>
          </div>
          <h3 class="rq-card__title">{{ o.title }}</h3>
          <div class="rq-card__meta">
            <span><el-icon><User /></el-icon>{{ o.stylist_name }}</span>
            <span><el-icon><Users /></el-icon>{{ o.capacity_persons }} 人</span>
            <span><el-icon><Calendar /></el-icon>{{ seasonLabel(o.season_level) }}</span>
            <span>{{ o.totals.line_count }} 种装备 / {{ o.totals.item_count }} 件</span>
          </div>
          <div class="rq-card__metrics">
            <div class="rq-metric" :class="{ 'is-over': o.totals.weight_exceeded }">
              <span class="rq-metric__label">整单重量</span>
              <b class="cp-num">{{ fmtG(o.totals.total_weight_g) }}</b>
              <small class="cp-muted">上限 {{ fmtG(o.totals.weight_limit_g) }}</small>
              <FlagTag v-if="o.totals.weight_exceeded" :flags="{ weight: true }" :weight-text="`超重 ${fmtG(o.totals.weight_over_g)}`" />
            </div>
            <div class="rq-metric" :class="{ 'is-over': o.totals.budget_exceeded }">
              <span class="rq-metric__label">整单预算</span>
              <b class="cp-num">{{ fmtMoney(o.totals.total_amount_yuan) }}</b>
              <small class="cp-muted">上限 {{ fmtMoney(o.totals.budget_limit_yuan) }}</small>
              <FlagTag v-if="o.totals.budget_exceeded" :flags="{ budget: true }" :budget-text="`超预算 ${fmtMoney(o.totals.amount_over_yuan)}`" />
            </div>
            <div class="rq-metric rq-metric--flags">
              <span class="rq-metric__label">条目判定</span>
              <div class="rq-flags">
                <FlagTag v-if="o.totals.violation_count" :flags="flagBundle(o.totals)" />
                <span v-if="!o.totals.violation_count" class="cp-flag cp-flag--ok"><el-icon><CircleCheck /></el-icon>无超限</span>
                <span v-else class="cp-muted">共 {{ o.totals.violation_count }} 个条目需关注</span>
              </div>
            </div>
          </div>
        </div>
        <div class="rq-card__action">
          <el-button type="danger" size="large" :icon="View" @click.stop="open(o)">查看对比快照并审核</el-button>
        </div>
      </article>
    </div>

    <div v-else-if="!loading" class="cp-card">
      <div class="cp-empty">
        <div class="cp-empty__icon"><el-icon :size="40"><CircleCheckFilled /></el-icon></div>
        <div class="cp-empty__title">审核队列已清空</div>
        <div class="cp-empty__desc">所有搭配单都已处理，搭配师提交新单据后会出现在这里。</div>
        <el-button @click="router.push('/orders')">查看单据总览</el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { View } from '@element-plus/icons-vue';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import { api } from '../api/client.js';
import { fmtG, fmtMoney, seasonLabel, timeAgo } from '../utils/format.js';

const router = useRouter();
const loading = ref(true);
const pending = ref([]);

const violationOrders = computed(() => pending.value.filter((o) => o.totals.weight_exceeded || o.totals.budget_exceeded).length);

function flagBundle(t) {
  return { weight: t.weight_exceeded, budget: t.budget_exceeded };
}
function open(o) { router.push(`/review/${o.id}`); }

onMounted(async () => {
  try {
    const d = await api.get('/orders?status=pending');
    pending.value = d.orders;
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.rq-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
.rq-title { font-size: 22px; font-weight: 900; }
.rq-sub { margin-top: 5px; font-size: 13px; max-width: 620px; line-height: 1.7; }
.rq-head__stats { display: flex; gap: 10px; }
.rq-pill { display: flex; align-items: baseline; gap: 7px; padding: 10px 16px; border-radius: var(--r-md); border: 1px solid var(--c-border); background: var(--c-surface); box-shadow: var(--shadow-1); }
.rq-pill b { font-size: 22px; font-weight: 800; }
.rq-pill span { font-size: 12.5px; color: var(--c-text-3); font-weight: 600; }
.rq-pill--warning b { color: var(--c-warning); }
.rq-pill--danger b { color: var(--c-danger); }

.rq-list { display: grid; gap: 14px; }
.rq-card { display: flex; gap: 20px; padding: 20px; cursor: pointer; transition: transform 0.22s var(--ease), box-shadow 0.22s, border-color 0.22s; }
.rq-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-2); border-color: var(--brand-primary); }
.rq-card.is-violation { border-left: 4px solid var(--c-danger); }
.rq-card__main { flex: 1; min-width: 0; }
.rq-card__top { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rq-code { font-size: 12.5px; font-weight: 800; color: var(--brand-primary); }
.rq-time { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; margin-left: auto; }
.rq-card__title { font-size: 18px; font-weight: 900; margin: 8px 0 6px; }
.rq-card__meta { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12.5px; color: var(--c-text-2); margin-bottom: 14px; }
.rq-card__meta span { display: inline-flex; align-items: center; gap: 5px; }
.rq-card__metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.rq-metric { background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--r-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.rq-metric.is-over { background: var(--c-danger-soft); border-color: color-mix(in srgb, var(--c-danger) 40%, var(--c-border)); }
.rq-metric__label { font-size: 12px; color: var(--c-text-3); font-weight: 700; }
.rq-metric b { font-size: 19px; font-weight: 800; }
.rq-metric.is-over b { color: var(--c-danger); }
.rq-flags { display: flex; flex-direction: column; gap: 5px; align-items: flex-start; }
.rq-card__action { display: flex; align-items: center; flex: none; }

@media (max-width: 1199px) {
  .rq-card { flex-direction: column; }
  .rq-card__action { justify-content: flex-end; }
  .rq-card__action .el-button { width: 100%; }
}
@media (max-width: 767px) {
  .rq-head__stats { width: 100%; }
  .rq-pill { flex: 1; justify-content: center; }
  .rq-card { padding: 16px; }
  .rq-card__metrics { grid-template-columns: minmax(0, 1fr); }
  .rq-time { margin-left: 0; width: 100%; }
}
</style>
