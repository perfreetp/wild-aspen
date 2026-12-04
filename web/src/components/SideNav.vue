<template>
  <div class="sidenav" :class="{ 'sidenav--rail': rail }">
    <div class="sidenav__brand">
      <div class="sidenav__mark" :style="{ background: 'var(--brand-gradient)' }">
        <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
          <path d="M4 26 L13 10 L19 20 L22 15 L28 26 Z" fill="var(--brand-logo-ink)" opacity="0.95" />
          <circle cx="23" cy="8" r="3" fill="var(--brand-accent)" />
        </svg>
      </div>
      <div v-if="!rail" class="sidenav__brand-text">
        <div class="sidenav__name">{{ ui.brandName }}</div>
        <div class="sidenav__en">{{ ui.brandEn }}</div>
      </div>
    </div>

    <nav class="sidenav__nav">
      <router-link
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="cp-nav-item sidenav__item"
        :class="{ 'is-active': isActive(item), 'sidenav__item--cta': item.cta }"
        :title="rail ? item.label : ''"
        @click="$emit('navigate')"
      >
        <el-icon :size="19" class="sidenav__icon"><component :is="item.icon" /></el-icon>
        <span v-if="!rail" class="sidenav__label">{{ item.label }}</span>
        <span v-if="!rail && item.badge" class="sidenav__badge">{{ item.badge }}</span>
      </router-link>
    </nav>

    <div class="sidenav__foot">
      <div class="sidenav__user">
        <div class="sidenav__avatar" :style="{ background: userHue }">{{ user?.name?.slice(0, 1) }}</div>
        <div v-if="!rail" class="sidenav__user-text">
          <div class="sidenav__user-name">{{ user?.name }}</div>
          <div class="sidenav__user-role">{{ user?.title }} · {{ roleLabel }}</div>
        </div>
        <button v-if="!rail" type="button" class="sidenav__logout" title="退出登录" @click="onLogout">
          <el-icon :size="17"><SwitchButton /></el-icon>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import { useSessionStore } from '../stores/session.js';
import { useUiStore } from '../stores/ui.js';

defineProps({ rail: { type: Boolean, default: false } });
defineEmits(['navigate']);

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const ui = useUiStore();
const user = computed(() => session.user);
const roleLabel = computed(() => (session.isManager ? '店长' : '搭配师'));
const userHue = computed(() => `hsl(${session.user?.hue ?? 160} 42% 46%)`);

const items = computed(() => {
  if (session.isManager) {
    return [
      { to: '/review', label: '审核台', icon: 'Checked', match: '/review' },
      { to: '/orders', label: '单据总览', icon: 'Document', match: '/orders' },
      { to: '/catalog', label: '装备库', icon: 'Goods', match: '/catalog' },
      { to: '/dashboard', label: '数据工作台', icon: 'Odometer', match: '/dashboard' },
    ];
  }
  return [
    { to: '/dashboard', label: '工作台', icon: 'Odometer', match: '/dashboard' },
    { to: '/catalog', label: '装备库', icon: 'Goods', match: '/catalog' },
    { to: '/builder/new', label: '新建搭配单', icon: 'Plus', match: '/builder', cta: true },
    { to: '/orders', label: '我的搭配单', icon: 'Tickets', match: '/orders' },
  ];
});

function isActive(item) {
  if (item.to === '/builder/new') return route.path.startsWith('/builder');
  return route.path.startsWith(item.match || item.to);
}

async function onLogout() {
  try {
    await ElMessageBox.confirm('确定退出当前账号吗？本地偏好与勾选状态会保留。', '退出登录', {
      confirmButtonText: '退出', cancelButtonText: '取消', type: 'warning',
    });
    session.logout();
    router.push('/login');
  } catch { /* 取消 */ }
}
</script>

<style scoped>
.sidenav {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--c-sidebar-bg);
  color: var(--c-sidebar-text);
  padding: 18px 14px 14px;
  gap: 8px;
}
.sidenav--rail { padding: 18px 10px 14px; align-items: stretch; }

.sidenav__brand { display: flex; align-items: center; gap: 11px; padding: 4px 6px 18px; min-width: 0; }
.sidenav--rail .sidenav__brand { justify-content: center; padding: 4px 0 18px; }
.sidenav__mark { width: 42px; height: 42px; border-radius: var(--r-md); display: grid; place-items: center; flex: none; box-shadow: 0 6px 16px rgba(0,0,0,.28); }
.sidenav__brand-text { min-width: 0; }
.sidenav__name { font-size: 17px; font-weight: 800; color: #f2f7f3; letter-spacing: 0.04em; white-space: nowrap; }
.sidenav__en { font-size: 10px; letter-spacing: 0.18em; color: var(--c-sidebar-text-dim); margin-top: 2px; white-space: nowrap; }

.sidenav__nav { display: flex; flex-direction: column; gap: 4px; flex: 1; }
.sidenav__item {
  display: flex; align-items: center; gap: 12px;
  padding: 11px 12px;
  border-radius: var(--r-md);
  color: var(--c-sidebar-text);
  font-size: 14px; font-weight: 600;
  position: relative;
  cursor: pointer;
  min-width: 0;
}
.sidenav--rail .sidenav__item { justify-content: center; padding: 12px 0; }
.sidenav__item:hover { background: rgba(255, 255, 255, 0.06); color: #fff; }
.sidenav__item.is-active {
  background: var(--c-sidebar-active-bg);
  color: var(--c-sidebar-active-text);
}
.sidenav__item.is-active::before {
  content: '';
  position: absolute; left: -14px; top: 50%; transform: translateY(-50%);
  width: 4px; height: 22px; border-radius: 0 4px 4px 0;
  background: var(--brand-primary);
}
.sidenav--rail .sidenav__item.is-active::before { left: -10px; }
.sidenav__icon { flex: none; }
.sidenav__label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sidenav__badge {
  margin-left: auto; min-width: 20px; height: 20px; padding: 0 6px;
  border-radius: var(--r-pill); background: var(--c-danger); color: #fff;
  font-size: 11px; font-weight: 800; display: grid; place-items: center;
}
.sidenav__item--cta {
  margin-top: 4px;
  background: var(--brand-gradient);
  color: var(--brand-logo-ink) !important;
  box-shadow: 0 8px 20px color-mix(in srgb, var(--brand-primary) 45%, transparent);
}
.sidenav__item--cta:hover { filter: brightness(1.08); background: var(--brand-gradient); }
.sidenav__item--cta.is-active { background: var(--brand-gradient); }

.sidenav__foot { border-top: 1px solid rgba(255,255,255,.08); padding-top: 12px; }
.sidenav__user { display: flex; align-items: center; gap: 10px; padding: 4px 6px; }
.sidenav--rail .sidenav__user { justify-content: center; }
.sidenav__avatar {
  width: 36px; height: 36px; border-radius: 50%; flex: none;
  display: grid; place-items: center; color: #fff; font-weight: 800; font-size: 15px;
  box-shadow: inset 0 0 0 2px rgba(255,255,255,.18);
}
.sidenav__user-text { min-width: 0; flex: 1; }
.sidenav__user-name { font-size: 13.5px; font-weight: 700; color: #eef4f0; }
.sidenav__user-role { font-size: 11.5px; color: var(--c-sidebar-text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sidenav__logout {
  width: 32px; height: 32px; border-radius: var(--r-sm); border: none;
  background: transparent; color: var(--c-sidebar-text-dim); cursor: pointer;
  display: grid; place-items: center; flex: none;
}
.sidenav__logout:hover { background: rgba(255,255,255,.08); color: #ff9d92; }
</style>
