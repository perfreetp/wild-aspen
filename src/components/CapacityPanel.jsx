import { Tooltip } from 'antd'
import { InfoCircleOutlined, WarningFilled, CheckCircleFilled } from '@ant-design/icons'
import { MODULE_MAP, PLACEMENT_MAP } from '../data/constants'

function Ring({ ratio, over }) {
  const r = 40
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, ratio))
  const color = over ? 'var(--danger)' : pct >= 0.9 ? 'var(--warning)' : 'var(--success)'
  return (
    <div className="ring-wrap">
      <svg width="92" height="92" viewBox="0 0 92 92">
        <circle cx="46" cy="46" r={r} fill="none" stroke="var(--bg-surface-3)" strokeWidth="9" />
        <circle
          cx="46" cy="46" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          style={{ transition: 'stroke-dasharray .4s var(--ease), stroke .2s' }}
        />
      </svg>
      <div className="ring-center">
        <span className="rv" style={{ color }}>{over ? '超容' : `${Math.round(pct * 100)}%`}</span>
        <span className="rl">{over ? '需调整' : '最高占用'}</span>
      </div>
    </div>
  )
}

/** 容量校验面板：实时报告或版本快照报告均可 */
export default function CapacityPanel({ report, lines }) {
  if (!report) return null
  const capped = report.items.filter((i) => i.cap != null)
  const worst = capped.reduce((m, i) => (i.qty / i.cap > m ? i.qty / i.cap : m), 0)
  const over = report.overCount > 0

  return (
    <div className="surface card-pad cap-panel">
      <div className="section-title" style={{ marginBottom: 14 }}>
        <span className="title-bar" />
        容量测算
        <Tooltip title="按教室面积（可用系数 0.85）与主通道宽度，对每件器材的占地剖面进行阵列/墙面/沿墙计算，取面积与排布上限的最小值。">
          <InfoCircleOutlined className="text-faint" style={{ fontSize: 14 }} />
        </Tooltip>
      </div>

      <div className="cap-summary-ring">
        <Ring ratio={worst} over={over} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 6 }}>
            教室 <b style={{ color: 'var(--text-1)' }}>{report.areaM2}㎡</b> · 可用 {report.usableAreaM2}㎡
          </div>
          {report.seat.status === 'ok' && (
            <div style={{ color: 'var(--success)', fontWeight: 700, fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <CheckCircleFilled /> 座位 {report.seat.seats} ≥ 需求 {report.seat.headcount}
            </div>
          )}
          {report.seat.status === 'short' && (
            <div style={{ color: 'var(--warning)', fontWeight: 700, fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <WarningFilled /> 座位 {report.seat.seats} &lt; 需求 {report.seat.headcount}
            </div>
          )}
          {report.seat.status === 'none' && <div className="text-faint" style={{ fontSize: 12.5 }}>配置桌椅后自动核算座位数</div>}
          {over && (
            <div style={{ color: 'var(--danger)', fontWeight: 800, fontSize: 13, marginTop: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
              <WarningFilled /> {report.overCount} 项超出容量，卡片已标红
            </div>
          )}
        </div>
      </div>

      {report.items.map((it) => (
        <div className="cap-row" key={it.itemId}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-1)', minWidth: 0, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {it.name}
            </span>
            <span className={`cl-cap ${it.status}`}>
              {it.cap == null ? '不限' : `${it.qty}/${it.cap}`}
            </span>
            <Tooltip title={it.reason}>
              <InfoCircleOutlined className="text-faint" style={{ fontSize: 13 }} />
            </Tooltip>
          </div>
          {it.cap != null && (
            <span className="cap-track" style={{ display: 'block' }}>
              <span
                className={`cap-fill ${it.status === 'over' ? 'over' : it.qty / it.cap >= 0.9 ? 'warn' : ''}`}
                style={{ width: `${Math.max(5, Math.min(100, (it.qty / it.cap) * 100))}%` }}
              />
            </span>
          )}
        </div>
      ))}
      {lines && lines.length > 0 && (
        <div className="text-faint" style={{ fontSize: 11.5, marginTop: 8, lineHeight: 1.7 }}>
          摆放位置：{lines.filter((l) => l.placement).map((l) => PLACEMENT_MAP[l.placement] || l.placement).filter((v, i, a) => a.indexOf(v) === i).join('、') || '未设置'}
          <br />模块：{[...new Set(lines.map((l) => MODULE_MAP[report.items.find((i) => i.itemId === l.itemId)?.module]?.name).filter(Boolean))].join(' / ')}
        </div>
      )}
    </div>
  )
}
