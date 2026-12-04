<template>
  <el-popover
    v-if="occupancy && occupancy.ref_count > 0"
    placement="top-start"
    :width="320"
    trigger="click"
    popper-class="cp-occ-pop"
  >
    <template #reference>
      <button type="button" class="cp-occ" :class="{ 'cp-occ--over': occupancy.overbooked, 'cp-occ--compact': compact }">
        <el-icon><Connection /></el-icon>
        <template v-if="compact">
          <span class="cp-occ__count">{{ occupancy.ref_count }}单</span>
          <el-icon v-if="occupancy.overbooked" class="cp-occ__bang"><WarningFilled /></el-icon>
        </template>
        <template v-else>
          <span>{{ occupancy.ref_count }} 单引用</span>
          <span v-if="occupancy.overbooked" class="cp-occ__warn">
            <el-icon><WarningFilled /></el-icon>占用 {{ occupancy.used_qty }}/库存{{ occupancy.stock }}
          </span>
        </template>
      </button>
    </template>
    <div class="cp-occ-pop__body">
      <div class="cp-occ-pop__head">
        <span>跨单占用明细</span>
        <el-tag size="small" :type="occupancy.overbooked ? 'danger' : 'info'" effect="light">
          已用 {{ occupancy.used_qty }} · 库存 {{ occupancy.stock }}
        </el-tag>
      </div>
      <div v-if="occupancy.overbooked" class="cp-occ-pop__alert">
        <el-icon><WarningFilled /></el-icon>
        该装备总引用数量已超过门店备货，存在超卖/无法同时履约风险
      </div>
      <div class="cp-occ-pop__list">
        <div v-for="r in occupancy.refs" :key="r.order_id" class="cp-occ-pop__row" @click="goOrder(r.order_id)">
          <div class="cp-occ-pop__row-main">
            <span class="cp-num cp-occ-pop__code">{{ r.code }}</span>
            <StatusTag :status="r.status" />
          </div>
          <div class="cp-occ-pop__title">{{ r.title }}</div>
          <div class="cp-occ-pop__meta">{{ r.stylist_name }} · 数量 ×{{ r.qty }}</div>
        </div>
      </div>
      <div class="cp-occ-pop__foot">点击单据可查看详情</div>
    </div>
  </el-popover>
  <span v-else-if="occupancy" class="cp-occ cp-occ--free" :class="{ 'cp-occ--compact': compact }">
    <el-icon><Box /></el-icon><template v-if="!compact">暂无其他单据引用</template>
  </span>
</template>

<script setup>
import { useRouter } from 'vue-router';
import StatusTag from './StatusTag.vue';

defineProps({
  occupancy: { type: Object, default: null },
  compact: { type: Boolean, default: false },
});
const router = useRouter();
function goOrder(id) { router.push(`/orders/${id}`); }
</script>

<style scoped>
.cp-occ {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: var(--r-pill);
  font-size: 11.5px;
  font-weight: 700;
  border: 1px solid var(--c-border);
  background: var(--c-surface-2);
  color: var(--c-text-2);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s var(--ease);
}
.cp-occ:hover { border-color: var(--brand-primary); color: var(--brand-primary); }
.cp-occ--over {
  color: var(--c-danger);
  border-color: color-mix(in srgb, var(--c-danger) 45%, transparent);
  background: var(--c-danger-soft);
}
.cp-occ--over:hover { color: var(--c-danger); border-color: var(--c-danger); }
.cp-occ__warn { display: inline-flex; align-items: center; gap: 2px; }
.cp-occ--free { cursor: default; color: var(--c-text-3); }
.cp-occ--free:hover { border-color: var(--c-border); color: var(--c-text-3); }
.cp-occ--compact { padding: 2px 8px; gap: 3px; }
.cp-occ__count { font-weight: 800; }
.cp-occ__bang { color: var(--c-danger); font-size: 13px; }
</style>

<style>
.cp-occ-pop .cp-occ-pop__body { margin: -12px; }
.cp-occ-pop__head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 14px; font-weight: 800; font-size: 13.5px;
  border-bottom: 1px solid var(--c-border);
}
.cp-occ-pop__alert {
  display: flex; gap: 6px; align-items: flex-start;
  margin: 10px 14px 0; padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--c-danger-soft); color: var(--c-danger);
  font-size: 12px; line-height: 1.6; font-weight: 600;
}
.cp-occ-pop__list { max-height: 280px; overflow-y: auto; padding: 6px; }
.cp-occ-pop__row {
  padding: 8px 10px; border-radius: var(--r-sm); cursor: pointer;
  transition: background 0.15s;
}
.cp-occ-pop__row:hover { background: var(--c-surface-2); }
.cp-occ-pop__row-main { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cp-occ-pop__code { font-size: 12px; font-weight: 700; color: var(--brand-primary); }
.cp-occ-pop__title { font-size: 13px; font-weight: 600; margin: 3px 0 1px; color: var(--c-text); }
.cp-occ-pop__meta { font-size: 11.5px; color: var(--c-text-3); }
.cp-occ-pop__foot { padding: 8px 14px 12px; font-size: 11.5px; color: var(--c-text-3); text-align: right; }
</style>
