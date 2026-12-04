import { useNavigate } from 'react-router-dom'
import {
  EnvironmentOutlined, TeamOutlined, BookOutlined, AreaChartOutlined,
  WarningFilled, ArrowRightOutlined, CheckCircleFilled,
} from '@ant-design/icons'
import { COURSE_MAP, VERSION_STATUS, formatMoney, formatTime } from '../data/constants'

export default function PlanCard({ plan, catalogMap }) {
  const navigate = useNavigate()
  const version = plan.versions.find((v) => v.id === plan.currentVersionId) || plan.versions[plan.versions.length - 1]
  const cap = version?.capacity
  const status = version?.status || plan.status
  const statusMeta = VERSION_STATUS[status] || VERSION_STATUS.draft
  const course = COURSE_MAP[plan.course]
  const room = plan.roomSnapshot || version?.config?.room || {}

  const chosenQuote = version?.chosenQuoteId
    ? version.quotes.find((q) => q.id === version.chosenQuoteId)
    : null
  const refSum = (version?.config?.lines || []).reduce(
    (s, ln) => s + (Number(ln.qty) || 0) * (Number(catalogMap?.[ln.itemId]?.refPrice) || 0), 0,
  )

  // 容量条：取有上限且利用率最高的 2 项
  const bars = (cap?.items || [])
    .filter((i) => i.cap != null)
    .sort((a, b) => b.qty / b.cap - a.qty / a.cap)
    .slice(0, 2)

  const overCount = cap?.overCount || 0
  const price = chosenQuote ? chosenQuote.totalAmount : null

  return (
    <article
      className={`plan-card ${statusMeta.cls} ${overCount > 0 ? 'is-over' : ''}`}
      onClick={() => navigate(`/plans/${plan.id}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/plans/${plan.id}`) }}
      aria-label={`查看方案 ${plan.title}`}
    >
      <div className="pc-top">
        <div style={{ minWidth: 0 }}>
          <div className="pc-code">{plan.code}</div>
          <h3 className="pc-title clamp-2">{plan.title}</h3>
        </div>
        <span className={`ant-tag ant-tag-${status === 'approved' ? 'success' : status === 'rejected' ? 'error' : status === 'submitted' ? 'processing' : 'default'}`}>
          {statusMeta.label}
        </span>
      </div>

      <div className="pc-tags">
        <span className="meta-chip"><BookOutlined />{course?.name || plan.course || '通用'}</span>
        <span className="meta-chip"><TeamOutlined />{plan.grade} · {plan.studentCount}人</span>
        <span className="meta-chip"><AreaChartOutlined />{room.widthM}×{room.depthM}m · {room.areaM2}㎡</span>
      </div>

      <div className="pc-room">
        <EnvironmentOutlined />
        <span className="clamp-1">{room.name || '自定义教室'}</span>
        <span className="text-faint" style={{ marginLeft: 'auto', flex: 'none' }}>通道 {room.aisleM}m</span>
      </div>

      {overCount > 0 ? (
        <div className="pc-alert">
          <WarningFilled />
          <span className="clamp-2">
            容量超限 {overCount} 项：{cap.overItems.map((o) => `${o.name} ${o.qty}/${o.cap}`).join('；')}
          </span>
        </div>
      ) : (
        <div className="pc-capacity">
          {cap?.seat?.status === 'ok' && (
            <div className="cap-line" style={{ color: 'var(--success)', fontWeight: 700 }}>
              <CheckCircleFilled />
              <span>座位测算 {cap.seat.seats} 座 / 需求 {cap.seat.headcount} 人</span>
            </div>
          )}
          {cap?.seat?.status === 'short' && (
            <div className="cap-line" style={{ color: 'var(--warning)', fontWeight: 700 }}>
              <WarningFilled />
              <span>座位不足：{cap.seat.seats} 座 / 需求 {cap.seat.headcount} 人</span>
            </div>
          )}
          {bars.map((b) => {
            const over = b.qty > b.cap
            const ratio = Math.min(1, b.qty / b.cap)
            const cls = over ? 'over' : ratio >= 0.9 ? 'warn' : ''
            return (
              <div className="cap-line" key={b.itemId}>
                <span className="cap-name" title={b.name}>{b.name}</span>
                <span className="cap-track"><span className={`cap-fill ${cls}`} style={{ width: `${Math.max(6, ratio * 100)}%` }} /></span>
                <span className={`cap-val ${over ? 'over' : ''}`}>{b.qty}/{b.cap}</span>
              </div>
            )
          })}
        </div>
      )}

      <div className="pc-foot">
        <div className="pc-price">
          <span className="pp-label">{price != null ? '中标总价（含所选供应商报价）' : '最新版本目录参考合计'}</span>
          <span className={`pp-val ${price != null ? 'brand' : ''}`}>
            {price != null ? formatMoney(price) : formatMoney(refSum)}
          </span>
          <span className="pc-time">更新于 {formatTime(plan.updatedAt)}</span>
        </div>
        <span className="nav-pill" style={{ color: 'var(--brand-primary)', padding: '6px 12px' }}>
          查看 <ArrowRightOutlined />
        </span>
      </div>
    </article>
  )
}
