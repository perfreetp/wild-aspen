/**
 * 本地模拟接口客户端。开发态经 Vite 代理到 127.0.0.1:8787；
 * 生产态由 Python 服务同源托管 dist 与 /api。
 */
import { USER_STORAGE_KEY } from '../theme/tokens'

const BASE = '/api'

function currentUserId() {
  try {
    return localStorage.getItem(USER_STORAGE_KEY) || 'u_leader'
  } catch {
    return 'u_leader'
  }
}

async function request(path, { method = 'GET', body, raw } = {}) {
  const headers = { 'X-User-Id': currentUserId() }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (raw) return res
  const data = await res.json().catch(() => ({ ok: false, error: '响应解析失败' }))
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `请求失败（${res.status}）`)
  }
  return data
}

export const api = {
  bootstrap: () => request('/bootstrap'),
  createPlan: (payload) => request('/plans', { method: 'POST', body: { ...payload, authorId: currentUserId() } }),
  addVersion: (planId, payload) =>
    request(`/plans/${planId}/versions`, { method: 'POST', body: { ...payload, authorId: currentUserId() } }),
  submitVersion: (vid) => request(`/versions/${vid}/submit`, { method: 'POST', body: {} }),
  deleteVersion: (vid) => request(`/versions/${vid}`, { method: 'DELETE' }),
  saveQuote: (vid, payload) =>
    request(`/versions/${vid}/quotes`, { method: 'POST', body: payload }),
  addComment: (vid, payload) =>
    request(`/versions/${vid}/comments`, { method: 'POST', body: { ...payload, authorId: currentUserId() } }),
  review: (vid, payload) =>
    request(`/versions/${vid}/review`, { method: 'POST', body: { ...payload, directorId: currentUserId() } }),
  evaluate: (room, lines) => request('/capacity/evaluate', { method: 'POST', body: { room, lines } }),
  reset: () => request('/admin/reset', { method: 'POST', body: {} }),
  exportCsvUrl: (planId, versionId) =>
    `${BASE}/plans/${planId}/export.csv${versionId ? `?versionId=${encodeURIComponent(versionId)}` : ''}`,
}
