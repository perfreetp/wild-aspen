<template>
  <div class="cp-page orders-page" v-loading="loading">
    <div class="orders-head">
      <div>
        <h2 class="orders-title">搭配单</h2>
        <p class="cp-muted orders-sub">{{ session.isManager ? '全店搭配单据与审核状态总览' : '我创建的搭配单、版本与审核进度' }}</p>
      </div>
      <el-button v-if="session.isStylist" type="primary" size="large" :icon="Plus" @click="router.push('/builder/new')">新建搭配单</el-button>
    </div>

    <div class="cp-card orders-filter">
      <el-radio-group v-model="statusFilter" class="orders-tabs" @change="reload">
        <el-radio-button v-for="t in statusTabs" :key="t.key" :value="t.key">
          {{ t.label }}<span class="orders-tab-count cp-num">{{ counts[t.key] || 0 }}</span>
        </el-radio-button>
      </el-radio-group>
      <el-input
        v-model="q"
        placeholder="搜索单号 / 标题"
        :prefix-icon="Search"
        clearable
        class="orders-search"
        @input="onSearch"
        @clear="reload"
      />
    </div>

    <div class="cp-card orders-table-card">
      <div class="cp-table-scroll cp-table-scroll--wide">
        <el-table :data="orders" style="width: 100%" class="orders-table" :row-class-name="rowClassName" @row-click="openDetail">
          <el-table-column label="单号 / 标题" min-width="240">
            <template #default="{ row }">
              <div class="orders-code cp-num">{{ row.code }}</div>
              <div class="orders-name">{{ row.title }}</div>
              <div class="orders-meta cp-muted">{{ row.capacity_persons }} 人 · {{ seasonLabel(row.season_level) }}</div>
            </template>
          </el-table-column>
          <el-table-column v-if="session.isManager" label="搭配师" width="96" prop="stylist_name" />
          <el-table-column label="状态" width="130">
            <template #default="{ row }"><StatusTag :status="row.status" /></template>
          </el-table-column>
          <el-table-column label="版本" width="76" align="center">
            <template #default="{ row }">
              <span class="orders-ver cp-num">v{{ row.current_version }}</span>
            </template>
          </el-table-column>
          <el-table-column label="整单重量 / 上限" width="170" align="right">
            <template #default="{ row }">
              <div class="cp-num" :class="{ 'is-over': row.totals.weight_exceeded }">{{ fmtG(row.totals.total_weight_g) }}</div>
              <div class="cp-muted orders-limit cp-num">上限 {{ fmtG(row.totals.weight_limit_g) }}</div>
              <FlagTag v-if="row.totals.weight_exceeded" :flags="{ weight: true }" />
            </template>
          </el-table-column>
          <el-table-column label="整单预算 / 上限" width="180" align="right">
            <template #default="{ row }">
              <div class="cp-num" :class="{ 'is-over': row.totals.budget_exceeded }">{{ fmtMoney(row.totals.total_amount_yuan) }}</div>
              <div class="cp-muted orders-limit cp-num">上限 {{ fmtMoney(row.totals.budget_limit_yuan) }}</div>
              <FlagTag v-if="row.totals.budget_exceeded" :flags="{ budget: true }" />
            </template>
          </el-table-column>
          <el-table-column label="更新时间" width="130">
            <template #default="{ row }">
              <div>{{ fmtDate(row.updated_at) }}</div>
              <div class="cp-muted">{{ fmtTime(row.updated_at) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="150" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="session.isStylist && (row.status === 'draft' || row.status === 'returned')" type="primary" size="small" @click.stop="router.push(`/builder/${row.id}`)">
                {{ row.status === 'returned' ? '改版' : '编辑' }}
              </el-button>
              <el-button v-else-if="session.isManager && row.status === 'pending'" type="danger" size="small" @click.stop="router.push(`/review/${row.id}`)">审核</el-button>
              <el-button v-else size="small" @click.stop="openDetail(row)">详情</el-button>
            </template>
          </el-table-column>
          <template #empty>
            <div class="cp-empty">
              <div class="cp-empty__icon"><el-icon :size="36"><Tickets /></el-icon></div>
              <div class="cp-empty__title">没有符合条件的搭配单</div>
              <div class="cp-empty__desc">调整筛选条件，或创建一张新的搭配单。</div>
            </div>
          </template>
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Plus, Search } from '@element-plus/icons-vue';
import StatusTag from '../components/StatusTag.vue';
import FlagTag from '../components/FlagTag.vue';
import { api } from '../api/client.js';
import { useSessionStore } from '../stores/session.js';
import { fmtG, fmtMoney, fmtDate, fmtTime, seasonLabel } from '../utils/format.js';

const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const loading = ref(true);
const orders = ref([]);
const q = ref('');
const statusFilter = ref(String(route.query.status || 'all'));
let searchTimer = null;

const statusTabs = [
  { key: 'all', label: '全部' },
  { key: 'draft', label: '草稿' },
  { key: 'pending', label: '待审核' },
  { key: 'returned', label: '已退回' },
  { key: 'approved', label: '已通过' },
];

const counts = reactive({ all: 0, draft: 0, pending: 0, returned: 0, approved: 0 });

function rowClassName({ row }) {
  return row.totals?.weight_exceeded || row.totals?.budget_exceeded ? 'cp-row-danger' : '';
}

async function reload() {
  loading.value = true;
  try {
    const params = new URLSearchParams();
    if (statusFilter.value !== 'all') params.set('status', statusFilter.value);
    if (session.isStylist) params.set('stylist_id', session.user.id);
    if (q.value.trim()) params.set('q', q.value.trim());
    const d = await api.get(`/orders?${params.toString()}`);
    orders.value = d.orders;
    // 计数（不带状态过滤，仅按角色/关键词外的维度）
    const allParams = new URLSearchParams();
    if (session.isStylist) allParams.set('stylist_id', session.user.id);
    const all = await api.get(`/orders?${allParams.toString()}`);
    counts.all = all.orders.length;
    for (const o of all.orders) counts[o.status] = (counts[o.status] || 0) + 1;
  } catch (e) {
    // 提示由拦截层处理
    console.error(e);
  } finally {
    loading.value = false;
  }
}

function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(reload, 300);
}

function openDetail(row) {
  if (session.isManager && row.status === 'pending') router.push(`/review/${row.id}`);
  else router.push(`/orders/${row.id}`);
}

onMounted(reload);
</script>

<style scoped>
.orders-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
.orders-title { font-size: 22px; font-weight: 900; }
.orders-sub { margin-top: 5px; font-size: 13px; }
.orders-filter { padding: 12px 14px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.orders-tabs { flex-wrap: wrap; }
.orders-tab-count { font-size: 11px; margin-left: 5px; opacity: 0.75; }
.orders-search { width: 260px; margin-left: auto; }
.orders-table-card { overflow: hidden; }
.orders-table { cursor: pointer; }
.orders-code { font-size: 12px; font-weight: 700; color: var(--brand-primary); }
.orders-name { font-size: 14px; font-weight: 800; margin: 2px 0; }
.orders-meta { font-size: 11.5px; }
.orders-ver { font-weight: 800; }
.orders-limit { font-size: 11px; margin: 1px 0 3px; }
.is-over { color: var(--c-danger) !important; font-weight: 800; }

@media (max-width: 767px) {
  .orders-head .el-button { width: 100%; }
  .orders-search { width: 100%; margin-left: 0; }
  .orders-filter :deep(.el-radio-group) { display: flex; flex-wrap: wrap; }
  .orders-filter :deep(.el-radio-button) { flex: 1; }
  .orders-filter :deep(.el-radio-button__inner) { width: 100%; padding: 8px 6px; }
}
</style>
