import { defineStore } from 'pinia';
import { api } from '../api/client.js';

const SESSION_KEY = 'cp-session';

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

export const useSessionStore = defineStore('session', {
  state: () => ({
    user: readSession(),
  }),
  getters: {
    isLogin: (s) => !!s.user,
    isStylist: (s) => s.user?.role === 'stylist',
    isManager: (s) => s.user?.role === 'manager',
    homePath: (s) => (s.user?.role === 'manager' ? '/review' : '/dashboard'),
  },
  actions: {
    async login(username) {
      const data = await api.post('/auth/login', { username });
      this.user = data.user;
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(data.user)); } catch {}
      return data.user;
    },
    logout() {
      this.user = null;
      try { localStorage.removeItem(SESSION_KEY); } catch {}
    },
  },
});
