import {
  TableOutlined, VideoCameraOutlined, ExperimentOutlined, ContainerOutlined,
  SafetyCertificateOutlined, BankOutlined, PlayCircleOutlined, ReadOutlined,
  CalculatorOutlined, LaptopOutlined, ThunderboltOutlined,
  CustomerServiceOutlined, BgColorsOutlined,
} from '@ant-design/icons'
import { Tag, Spin } from 'antd'
import { VERSION_STATUS, ROLE_LABELS } from '../data/constants'

const ICONS = {
  TableOutlined, VideoCameraOutlined, ExperimentOutlined, ContainerOutlined,
  SafetyCertificateOutlined, BankOutlined, PlayCircleOutlined, ReadOutlined,
  CalculatorOutlined, LaptopOutlined, ThunderboltOutlined,
  CustomerServiceOutlined, BgColorsOutlined,
  // 课程字典中的 ScienceOutlined 在图标库中对应实验图标
  ScienceOutlined: ExperimentOutlined,
}

export function ModuleIcon({ name, size = 18, ...rest }) {
  const Cmp = ICONS[name] || TableOutlined
  return <Cmp style={{ fontSize: size }} {...rest} />
}

export function StatusTag({ status, ...rest }) {
  const s = VERSION_STATUS[status] || { label: status, color: 'default' }
  return <Tag color={s.color} style={{ marginInlineEnd: 0 }} {...rest}>{s.label}</Tag>
}

export function RoleAvatar({ user, size = 36 }) {
  if (!user) return null
  const name = user.name || '?'
  return (
    <span
      className="comment-avatar"
      style={{ width: size, height: size, background: user.color || 'var(--brand-primary)', fontSize: size * 0.38 }}
      title={`${name} · ${ROLE_LABELS[user.role] || user.org || ''}`}
    >
      {name.slice(0, 1)}
    </span>
  )
}

export function UserChip({ user, withRole = true }) {
  if (!user) return null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <RoleAvatar user={user} size={28} />
      <span>
        <span style={{ fontWeight: 700 }}>{user.name}</span>
        {withRole && <span className="text-faint" style={{ marginInlineStart: 6, fontSize: 12 }}>
          {ROLE_LABELS[user.role]}{user.role === 'supplier' ? ` · ${user.org}` : user.title ? ` · ${user.title}` : ''}
        </span>}
      </span>
    </span>
  )
}

export function PageLoading({ tip = '正在加载数据…' }) {
  return (
    <div className="page-loading">
      <Spin size="large" />
      <span className="text-muted" style={{ marginLeft: 12, fontSize: 13 }}>{tip}</span>
    </div>
  )
}

export function EmptyState({ icon, title = '暂无数据', desc, action }) {
  return (
    <div className="empty-wrap surface">
      <div className="empty-icon">{icon}</div>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)', marginBottom: 6 }}>{title}</div>
      {desc && <div className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>{desc}</div>}
      {action}
    </div>
  )
}

/** 容量条：ratio = qty/cap，cap 为 null 时不显示条 */
export function CapacityBar({ qty, cap, compact }) {
  if (cap == null) {
    return <span className="cl-cap unlimited">不限容量</span>
  }
  const over = qty > cap
  const ratio = Math.min(1, qty / cap)
  const cls = over ? 'over' : ratio >= 0.9 ? 'warn' : ''
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: compact ? 130 : 200, flex: 1 }}>
      <span className="cap-track" style={{ flex: 1 }}>
        <span className={`cap-fill ${cls}`} style={{ width: `${Math.max(6, ratio * 100)}%` }} />
      </span>
      <span className={`cap-val ${over ? 'over' : ''}`} style={{ minWidth: 64 }}>
        {qty}/{cap}
      </span>
    </span>
  )
}
