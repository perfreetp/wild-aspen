import { createRouter, createWebHistory } from 'vue-router';
import { useSessionStore } from '../stores/session.js';

const routes = [
  { path: '/login', name: 'login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
  {
    path: '/',
    component: () => import('../components/AppShell.vue'),
    children: [
      { path: '', redirect: () => {
          const s = useSessionStore();
          return s.isManager ? '/review' : '/dashboard';
        } },
      { path: 'dashboard', name: 'dashboard', component: () => import('../views/DashboardView.vue'), meta: { roles: ['stylist', 'manager'] } },
      { path: 'catalog', name: 'catalog', component: () => import('../views/CatalogView.vue'), meta: { roles: ['stylist', 'manager'] } },
      { path: 'builder/:id', name: 'builder', component: () => import('../views/BuilderView.vue'), meta: { roles: ['stylist'] } },
      { path: 'orders', name: 'orders', component: () => import('../views/OrdersView.vue'), meta: { roles: ['stylist', 'manager'] } },
      { path: 'orders/:id', name: 'order-detail', component: () => import('../views/OrderDetailView.vue'), meta: { roles: ['stylist', 'manager'] } },
      { path: 'review', name: 'review-queue', component: () => import('../views/ReviewQueueView.vue'), meta: { roles: ['manager'] } },
      { path: 'review/:id', name: 'review-detail', component: () => import('../views/ReviewDetailView.vue'), meta: { roles: ['manager'] } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() { return { top: 0 }; },
});

router.beforeEach((to) => {
  const session = useSessionStore();
  if (to.meta.public) {
    if (session.isLogin && to.name === 'login') return session.homePath;
    return true;
  }
  if (!session.isLogin) return { name: 'login', query: { redirect: to.fullPath } };
  if (to.meta.roles && !to.meta.roles.includes(session.user.role)) {
    return session.homePath;
  }
  return true;
});

export default router;
