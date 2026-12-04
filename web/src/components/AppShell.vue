<template>
  <div class="shell" :class="{ 'shell--rail': bp.isTablet() }">
    <!-- 桌面 / 平板：固定侧栏（平板收缩为图标轨） -->
    <aside v-if="!bp.isPhone()" class="shell-sidebar">
      <SideNav :rail="bp.isTablet()" />
    </aside>

    <!-- 手机：抽屉导航 -->
    <el-drawer
      v-model="ui.drawerOpen"
      direction="ltr"
      size="272px"
      :with-header="false"
      :body-style="{ padding: '0', background: 'var(--c-sidebar-bg)' }"
      class="shell-drawer"
    >
      <SideNav :rail="false" @navigate="ui.closeDrawer()" />
    </el-drawer>

    <div class="shell-main">
      <header class="shell-topbar">
        <button v-if="bp.isPhone()" type="button" class="shell-burger" aria-label="打开导航" @click="ui.openDrawer()">
          <el-icon :size="22"><Menu /></el-icon>
        </button>
        <div class="shell-heading">
          <h1 class="shell-title">{{ pageTitle }}</h1>
          <span class="shell-role">
            <el-icon><User /></el-icon>
            {{ session.user?.name }} · {{ session.isManager ? '店长' : '搭配师' }}
          </span>
        </div>
        <div class="shell-topbar__right">
          <ThemeSwitcher />
        </div>
      </header>

      <main class="shell-content">
        <router-view :key="route.path" />
      </main>

      <footer class="shell-footer">
        野径搭配协作台 · Vue3 + Element Plus + Node + SQLite 本地模拟服务 · 数据仅存于本机
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import SideNav from './SideNav.vue';
import ThemeSwitcher from './ThemeSwitcher.vue';
import { useUiStore } from '../stores/ui.js';
import { useSessionStore } from '../stores/session.js';
import { useBreakpoint } from '../composables/useBreakpoint.js';

const route = useRoute();
const ui = useUiStore();
const session = useSessionStore();
const bp = useBreakpoint();

const titleMap = {
  '/dashboard': '工作台',
  '/catalog': '装备库',
  '/orders': '搭配单列表',
  '/review': '店长审核台',
};
const pageTitle = computed(() => {
  if (route.path.startsWith('/builder')) return '搭配编辑器';
  if (route.path.startsWith('/review/')) return '审核详情 · 对比快照';
  if (route.path.startsWith('/orders/')) return '搭配单详情';
  return titleMap[route.path] || '搭配协作';
});
</script>

<style scoped>
.shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: var(--shell-sidebar-w) minmax(0, 1fr);
  background: var(--c-bg);
}
.shell--rail { grid-template-columns: var(--shell-rail-w) minmax(0, 1fr); }

.shell-sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  overflow-y: auto;
  background: var(--c-sidebar-bg);
  z-index: 40;
}

.shell-main { min-width: 0; display: flex; flex-direction: column; }

.shell-topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  height: var(--topbar-h);
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: 0 var(--sp-6);
  background: var(--c-header-bg);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--c-border);
}
.shell-burger {
  width: 40px; height: 40px; border-radius: var(--r-sm);
  border: 1px solid var(--c-border); background: var(--c-surface);
  color: var(--c-text); cursor: pointer; display: grid; place-items: center;
  flex: none;
}
.shell-heading { min-width: 0; display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.shell-title { font-size: 18px; font-weight: 800; letter-spacing: 0.01em; white-space: nowrap; }
.shell-role {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12.5px; color: var(--c-text-3); font-weight: 600;
}
.shell-topbar__right { margin-left: auto; display: flex; align-items: center; gap: var(--sp-2); flex: none; }

.shell-content { flex: 1; min-width: 0; }
.shell-footer {
  padding: var(--sp-5) var(--sp-6) var(--sp-6);
  text-align: center;
  font-size: 12px;
  color: var(--c-text-3);
}

@media (max-width: 1199px) {
  .shell-topbar { padding: 0 var(--sp-4); }
  .shell-footer { padding: var(--sp-4); }
}
@media (max-width: 767px) {
  .shell { grid-template-columns: minmax(0, 1fr); }
  .shell-topbar { padding: 0 var(--sp-3); gap: var(--sp-2); }
  .shell-title { font-size: 16px; }
  .shell-role { display: none; }
  .shell-footer { padding: var(--sp-4) var(--sp-3) var(--sp-6); font-size: 11px; }
}
</style>
