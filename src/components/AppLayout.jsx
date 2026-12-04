import { useMemo } from 'react'
import { Outlet, useLocation, useNavigate, NavLink } from 'react-router-dom'
import { App as AntApp, Dropdown, Tooltip } from 'antd'
import {
  AppstoreOutlined, PlusOutlined, FileTextOutlined, AuditOutlined,
  MoonOutlined, SunOutlined, DownOutlined, CheckOutlined, ReloadOutlined,
} from '@ant-design/icons'
import { useTheme } from '../theme/ThemeContext'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import { ROLE_LABELS } from '../data/constants'

const NAV_BY_ROLE = {
  leader: [
    { to: '/plans', label: '选型方案', icon: AppstoreOutlined, match: (p) => p === '/plans' || p.startsWith('/plans/') },
    { to: '/plans/new', label: '新建配置', icon: PlusOutlined, match: (p) => p === '/plans/new' },
  ],
  supplier: [
    { to: '/supplier/tasks', label: '报价任务', icon: FileTextOutlined, match: (p) => p.startsWith('/supplier') },
  ],
  director: [
    { to: '/review', label: '审核对比', icon: AuditOutlined, match: (p) => p.startsWith('/review') },
  ],
}

function ThemeControls() {
  const { mode, toggleMode, brandKey, changeBrand } = useTheme()
  return (
    <div className="header-actions">
      <div className="brand-switch" title="两套学校品牌色（同一套主题变量）">
        <button
          type="button"
          className={`brand-dot ${brandKey === 'azure' ? 'active' : ''}`}
          data-brand="azure"
          title="明德蓝"
          aria-label="切换为明德蓝品牌"
          onClick={() => changeBrand('azure')}
        />
        <button
          type="button"
          className={`brand-dot ${brandKey === 'crimson' ? 'active' : ''}`}
          data-brand="crimson"
          title="树人红"
          aria-label="切换为树人红品牌"
          onClick={() => changeBrand('crimson')}
        />
      </div>
      <Tooltip title={mode === 'light' ? '切换到深色模式' : '切换到浅色模式'}>
        <button type="button" className="icon-btn" onClick={toggleMode} aria-label="切换亮暗主题">
          {mode === 'light' ? <MoonOutlined /> : <SunOutlined />}
        </button>
      </Tooltip>
    </div>
  )
}

function IdentitySwitcher() {
  const { user, users, setCurrentUser, run } = useData()
  const navigate = useNavigate()
  const { modal, message } = AntApp.useApp()

  const items = useMemo(() => {
    const groups = [
      { role: 'leader', label: '教研组长身份' },
      { role: 'supplier', label: '供应商身份' },
      { role: 'director', label: '总务主任身份' },
    ]
    const menuItems = []
    groups.forEach((g, gi) => {
      if (gi > 0) menuItems.push({ type: 'divider', key: `d-${g.role}` })
      menuItems.push({
        key: `group-${g.role}`,
        type: 'group',
        label: g.label,
        children: users.filter((u) => u.role === g.role).map((u) => ({
          key: u.id,
          label: (
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 210 }}>
              <span className="comment-avatar" style={{ width: 28, height: 28, fontSize: 12, background: u.color }}>
                {u.name.slice(0, 1)}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 700, display: 'block' }}>{u.name}</span>
                <span className="text-faint" style={{ fontSize: 11.5, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {u.org}{u.title ? ` · ${u.title}` : ''}
                </span>
              </span>
              {user?.id === u.id && <CheckOutlined style={{ color: 'var(--brand-primary)' }} />}
            </span>
          ),
        })),
      })
    })
    menuItems.push({ type: 'divider', key: 'd-reset' })
    menuItems.push({
      key: 'reset',
      icon: <ReloadOutlined />,
      label: '重置演示数据（恢复初始种子）',
    })
    return menuItems
  }, [users, user])

  const onMenuClick = ({ key }) => {
    if (key === 'reset') {
      modal.confirm({
        title: '重置演示数据？',
        content: '将清空当前所有方案、报价与审核记录，并恢复为内置演示数据。',
        okText: '重置',
        okButtonProps: { danger: true },
        cancelText: '取消',
        onOk: async () => {
          await run(() => api.reset(), '演示数据已重置')
          navigate('/')
        },
      })
      return
    }
    if (key.startsWith('u_')) {
      const target = users.find((u) => u.id === key)
      setCurrentUser(key)
      message.success(`已切换身份：${target?.name}（${ROLE_LABELS[target?.role]}）`)
      if (target?.role === 'leader') navigate('/plans')
      else if (target?.role === 'supplier') navigate('/supplier/tasks')
      else navigate('/review')
    }
  }

  return (
    <Dropdown menu={{ items, onClick: onMenuClick }} trigger={['click']} placement="bottomRight">
      <button type="button" className="user-chip" aria-label="切换身份">
        <span className="avatar" style={{ background: user?.color || 'var(--brand-primary)' }}>
          {user?.name?.slice(0, 1) || '?'}</span>
        <span className="user-meta">
          <span className="user-name">{user?.name || '未登录'}</span>
          <span className="user-role">{ROLE_LABELS[user?.role]} · 点击切换</span>
        </span>
        <DownOutlined className="anticon-down" />
      </button>
    </Dropdown>
  )
}

export default function AppLayout() {
  const { user } = useData()
  const location = useLocation()
  const navigate = useNavigate()
  const role = user?.role || 'leader'
  const navItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.leader

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-lockup" onClick={() => navigate(role === 'supplier' ? '/supplier/tasks' : role === 'director' ? '/review' : '/plans')}>
          <span className="brand-mark">教</span>
          <span className="brand-text">
            <span className="brand-name">教具智配</span>
            <span className="brand-sub">CLASSROOM CONFIG STUDIO</span>
          </span>
        </div>

        <nav className="app-nav" aria-label="主导航">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = item.match(location.pathname)
            return (
              <NavLink key={item.to} to={item.to} className={`nav-pill ${active ? 'active' : ''}`}>
                <Icon />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <ThemeControls />
        <IdentitySwitcher />
      </header>

      <nav className="mobile-nav" aria-label="移动端导航">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = item.match(location.pathname)
          return (
            <NavLink key={item.to} to={item.to} className={`nav-pill ${active ? 'active' : ''}`}>
              <Icon />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <main className="app-main">
        <Outlet />
      </main>

      <footer className="app-footer">
        教具智配 · 教室选型与配置平台 — React + Ant Design · 本地模拟接口（Python + SQLite）·
        支持桌面 / 平板 / 手机三档断点与亮暗、双品牌主题
      </footer>
    </div>
  )
}
