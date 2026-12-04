<template>
  <div class="login-page">
    <div class="login-theme"><ThemeSwitcher /></div>

    <!-- 左侧品牌展示 -->
    <section class="login-hero" :style="{ background: 'var(--brand-gradient)' }">
      <div class="login-hero__pattern" aria-hidden="true">
        <svg viewBox="0 0 600 600" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
          <circle cx="500" cy="90" r="120" fill="rgba(255,255,255,0.06)" />
          <circle cx="80" cy="520" r="160" fill="rgba(0,0,0,0.12)" />
          <path d="M0 470 L120 300 L210 400 L300 260 L430 470 Z" fill="rgba(255,255,255,0.10)" />
          <path d="M260 470 L380 320 L470 420 L560 300 L600 360 L600 600 L0 600 L0 470 Z" fill="rgba(0,0,0,0.18)" />
        </svg>
      </div>
      <div class="login-hero__inner">
        <div class="login-brand">
          <div class="login-brand__mark">
            <svg viewBox="0 0 32 32" width="30" height="30" fill="none">
              <path d="M4 26 L13 10 L19 20 L22 15 L28 26 Z" fill="var(--brand-logo-ink)" />
              <circle cx="23" cy="8" r="3" fill="var(--brand-accent)" />
            </svg>
          </div>
          <div>
            <div class="login-brand__name">{{ ui.brandName }}</div>
            <div class="login-brand__en">{{ ui.brandEn }}</div>
          </div>
        </div>

        <h2 class="login-hero__title">露营装备门店<br />搭配协作平台</h2>
        <p class="login-hero__desc">
          搭配师选品组单、实时核算重量与预算；店长在线对比快照、逐项审核退回；
          版本、改动人与时间全程留痕。
        </p>

        <ul class="login-hero__features">
          <li><el-icon><ScaleToOriginal /></el-icon>整单重量 / 预算实时核算，超限条目直接标红</li>
          <li><el-icon><Connection /></el-icon>同一装备多单引用，占用与超卖即时提醒</li>
          <li><el-icon><DocumentCopy /></el-icon>审核对比快照 + 逐项退回原因，改版版本可追溯</li>
          <li><el-icon><Monitor /></el-icon>桌面 / 平板 / 手机三档适配，双品牌 × 明暗主题</li>
        </ul>

        <div class="login-hero__stats">
          <div><b class="cp-num">24</b><span>在库装备</span></div>
          <div><b class="cp-num">4</b><span>装备品类</span></div>
          <div><b class="cp-num">v2+</b><span>版本留痕</span></div>
          <div><b class="cp-num">3</b><span>断点适配</span></div>
        </div>
      </div>
    </section>

    <!-- 右侧登录卡 -->
    <section class="login-panel">
      <div class="login-card cp-card">
        <h1 class="login-card__title">欢迎回来</h1>
        <p class="login-card__sub">选择演示账号进入工作台（本地模拟服务 · SQLite 落库）</p>

        <div class="login-accounts">
          <button
            v-for="a in accounts"
            :key="a.username"
            type="button"
            class="login-account"
            :class="{ 'is-manager': a.role === 'manager' }"
            :disabled="loading"
            @click="quickLogin(a.username)"
          >
            <div class="login-account__avatar" :style="{ background: `hsl(${a.hue} 42% 46%)` }">
              {{ a.name.slice(0, 1) }}
            </div>
            <div class="login-account__info">
              <div class="login-account__name">{{ a.name }} <span class="login-account__role">{{ a.role === 'manager' ? '店长' : '搭配师' }}</span></div>
              <div class="login-account__title">{{ a.title }} · {{ a.username }}</div>
            </div>
            <el-icon class="login-account__arrow"><ArrowRight /></el-icon>
          </button>
        </div>

        <el-divider class="login-divider">或输入账号</el-divider>

        <el-form @submit.prevent="doLogin">
          <el-input
            v-model="username"
            size="large"
            placeholder="账号：linxia / zhouye / chenmo"
            :prefix-icon="User"
            @keyup.enter="doLogin"
          />
          <el-button
            type="primary"
            size="large"
            class="login-submit"
            :loading="loading"
            @click="doLogin"
          >
            进入平台
          </el-button>
        </el-form>

        <p class="login-tip">提示：也可点击上方角色卡片一键登录；主题与品牌偏好会记住，刷新不闪烁。</p>
      </div>
      <p class="login-foot">© 2026 {{ ui.brandName }} · 本页面为本地演示环境，数据存储于 server/data/camp.db</p>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { User } from '@element-plus/icons-vue';
import ThemeSwitcher from '../components/ThemeSwitcher.vue';
import { useSessionStore } from '../stores/session.js';
import { useUiStore } from '../stores/ui.js';
import { api } from '../api/client.js';

const router = useRouter();
const route = useRoute();
const session = useSessionStore();
const ui = useUiStore();

const username = ref('');
const loading = ref(false);
const accounts = ref([]);

api.get('/users').then((d) => { accounts.value = d.users; }).catch(() => {});

async function quickLogin(name) {
  username.value = name;
  await doLogin();
}

async function doLogin() {
  const name = username.value.trim();
  if (!name) { ElMessage.warning('请输入账号，或点击上方角色卡片'); return; }
  loading.value = true;
  try {
    const user = await session.login(name);
    ElMessage.success(`欢迎回来，${user.name}（${user.role === 'manager' ? '店长' : '搭配师'}）`);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : session.homePath;
    router.replace(redirect);
  } catch (e) {
    ElMessage.error(e.message || '登录失败');
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  background: var(--c-bg);
  position: relative;
}
.login-theme { position: absolute; top: 18px; right: 20px; z-index: 10; }

.login-hero { position: relative; overflow: hidden; color: #fff; display: flex; align-items: center; }
.login-hero__pattern { position: absolute; inset: 0; }
.login-hero__inner { position: relative; z-index: 1; padding: 56px 56px; max-width: 640px; }
.login-brand { display: flex; align-items: center; gap: 14px; margin-bottom: 44px; }
.login-brand__mark { width: 52px; height: 52px; border-radius: var(--r-lg); background: rgba(255,255,255,.14); display: grid; place-items: center; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.login-brand__name { font-size: 22px; font-weight: 800; letter-spacing: 0.08em; }
.login-brand__en { font-size: 11px; letter-spacing: 0.22em; opacity: 0.75; margin-top: 3px; }
.login-hero__title { font-size: clamp(28px, 3.4vw, 42px); line-height: 1.25; font-weight: 900; letter-spacing: 0.02em; margin-bottom: 18px; }
.login-hero__desc { font-size: 15px; line-height: 1.9; opacity: 0.88; max-width: 480px; margin-bottom: 30px; }
.login-hero__features { list-style: none; padding: 0; margin: 0 0 36px; display: grid; gap: 14px; }
.login-hero__features li { display: flex; align-items: center; gap: 12px; font-size: 14px; font-weight: 600; opacity: 0.95; }
.login-hero__features .el-icon { font-size: 19px; flex: none; color: var(--brand-accent); }
.login-hero__stats { display: flex; gap: 36px; padding-top: 24px; border-top: 1px solid rgba(255,255,255,.18); }
.login-hero__stats div { display: flex; flex-direction: column; gap: 4px; }
.login-hero__stats b { font-size: 26px; font-weight: 800; }
.login-hero__stats span { font-size: 12.5px; opacity: 0.75; }

.login-panel { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 24px; gap: 18px; min-width: 0; }
.login-card { width: 100%; max-width: 440px; padding: 36px 34px 30px; }
.login-card__title { font-size: 24px; font-weight: 800; margin-bottom: 8px; }
.login-card__sub { font-size: 13.5px; color: var(--c-text-3); line-height: 1.7; margin-bottom: 24px; }
.login-accounts { display: grid; gap: 12px; }
.login-account {
  display: flex; align-items: center; gap: 14px; width: 100%;
  padding: 14px 16px; text-align: left;
  border: 1.5px solid var(--c-border); border-radius: var(--r-lg);
  background: var(--c-surface); cursor: pointer;
  transition: all 0.22s var(--ease);
}
.login-account:hover:not(:disabled) { border-color: var(--brand-primary); box-shadow: var(--shadow-2); transform: translateY(-2px); }
.login-account:disabled { opacity: 0.6; cursor: wait; }
.login-account__avatar { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-size: 19px; font-weight: 800; flex: none; }
.login-account__info { flex: 1; min-width: 0; }
.login-account__name { font-size: 16px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
.login-account__role { font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: var(--r-pill); background: var(--brand-primary-soft); color: var(--brand-primary); }
.login-account.is-manager .login-account__role { background: var(--c-warning-soft); color: var(--c-warning); }
.login-account__title { font-size: 12.5px; color: var(--c-text-3); margin-top: 3px; }
.login-account__arrow { color: var(--c-text-3); transition: transform 0.2s, color 0.2s; }
.login-account:hover .login-account__arrow { color: var(--brand-primary); transform: translateX(3px); }
.login-divider { margin: 22px 0 18px; }
.login-submit { width: 100%; margin-top: 14px; height: 46px; font-size: 15px; }
.login-tip { margin-top: 16px; font-size: 12px; color: var(--c-text-3); line-height: 1.7; text-align: center; }
.login-foot { font-size: 12px; color: var(--c-text-3); text-align: center; line-height: 1.7; }

@media (max-width: 1023px) {
  .login-page { grid-template-columns: 1fr; }
  .login-hero { padding: 40px 28px 32px; }
  .login-hero__inner { padding: 0; }
  .login-brand { margin-bottom: 28px; }
  .login-hero__features { display: none; }
  .login-hero__stats { gap: 24px; }
  .login-theme { top: 12px; right: 12px; }
}
@media (max-width: 767px) {
  .login-hero { padding: 56px 20px 24px; }
  .login-hero__title { font-size: 26px; }
  .login-hero__desc { font-size: 13.5px; margin-bottom: 0; }
  .login-hero__stats { display: none; }
  .login-panel { padding: 20px 14px 32px; }
  .login-card { padding: 26px 20px 22px; }
}
</style>
