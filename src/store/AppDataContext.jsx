import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { App as AntApp } from 'antd'
import { api } from '../api/client'
import { USER_STORAGE_KEY } from '../theme/tokens'

const DataContext = createContext(null)

function readUserId() {
  try {
    return localStorage.getItem(USER_STORAGE_KEY) || 'u_leader'
  } catch {
    return 'u_leader'
  }
}

export function DataProvider({ children }) {
  const { message } = AntApp.useApp()
  const [data, setData] = useState({ users: [], rooms: [], catalog: [], plans: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [userId, setUserIdState] = useState(readUserId)

  const reload = useCallback(async (silent) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.bootstrap()
      setData(res.state)
      setError(null)
    } catch (e) {
      setError(e.message)
      message.error(`数据加载失败：${e.message}`)
    } finally {
      setLoading(false)
    }
  }, [message])

  useEffect(() => {
    reload()
  }, [reload])

  const setCurrentUser = useCallback((id) => {
    setUserIdState(id)
    try { localStorage.setItem(USER_STORAGE_KEY, id) } catch { /* ignore */ }
  }, [])

  /** 执行写操作：成功后用服务端返回的最新聚合状态刷新 */
  const run = useCallback(async (fn, successMsg) => {
    try {
      const res = await fn()
      if (res?.state) setData(res.state)
      if (successMsg) message.success(successMsg)
      return res
    } catch (e) {
      message.error(e.message)
      throw e
    }
  }, [message])

  const value = useMemo(() => {
    const user = data.users.find((u) => u.id === userId) || data.users[0] || null
    const catalogMap = Object.fromEntries(data.catalog.map((c) => [c.id, c]))
    const supplierUsers = data.users.filter((u) => u.role === 'supplier')
    const getPlan = (id) => data.plans.find((p) => p.id === id) || null
    const getVersion = (versionId) => {
      for (const p of data.plans) {
        const v = p.versions.find((x) => x.id === versionId)
        if (v) return { plan: p, version: v }
      }
      return null
    }
    const userById = (id) => data.users.find((u) => u.id === id) || null
    return {
      data, loading, error, reload, run,
      userId, setCurrentUser, user,
      catalog: data.catalog, catalogMap, rooms: data.rooms, plans: data.plans,
      users: data.users, supplierUsers, userById, getPlan, getVersion,
    }
  }, [data, loading, error, userId, reload, run, setCurrentUser])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within DataProvider')
  return ctx
}
