import { useNavigate } from 'react-router-dom'
import { Button } from 'antd'
import {
  ClockCircleOutlined, SafetyCertificateOutlined, CheckCircleFilled,
  FileTextOutlined, ArrowRightOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'

export default function QuoteCards({ version, showActions = true }) {
  const { users, catalog, user } = useData()
  const navigate = useNavigate()
  const supplierBySid = Object.fromEntries(users.filter((u) => u.role === 'supplier').map((u) => [u.supplierId, u]))
  const catalogMap = Object.fromEntries(catalog.map((c) => [c.id, c]))
  const quotes = version.quotes || []
  const chosenId = version.chosenQuoteId
  const minTotal = quotes.length ? Math.min(...quotes.map((q) => q.totalAmount)) : null
  const minDays = quotes.length ? Math.min(...quotes.map((q) => q.deliveryDays)) : null

  if (quotes.length === 0) {
    return (
      <div className="empty-wrap" style={{ padding: '36px 16px' }}>
        <FileTextOutlined style={{ fontSize: 34, color: 'var(--text-3)' }} />
        <div style={{ fontWeight: 700, marginTop: 10 }}>暂无供应商报价</div>
        <div className="text-muted" style={{ fontSize: 13, marginTop: 4 }}>
          {version.status === 'submitted' ? '方案已提交，供应商正在逐项报价中' : '提交审核后，供应商将在此逐项报价'}
        </div>
        {showActions && user?.role === 'supplier' && version.status === 'submitted' && (
          <Button type="primary" style={{ marginTop: 14 }} onClick={() => navigate(`/supplier/quote/${version.id}`)}>
            前往逐项报价
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="compare-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
      {quotes.map((q) => {
        const su = supplierBySid[q.supplierId]
        const isChosen = q.id === chosenId
        const isBestPrice = q.totalAmount === minTotal
        const isFastest = q.deliveryDays === minDays
        return (
          <div className={`compare-col ${isChosen ? 'is-selected' : ''}`} key={q.id}>
            {isChosen && (
              <span className="best-badge" style={{ background: 'linear-gradient(135deg,#16A34A,#22C55E)' }}>
                <CheckCircleFilled /> 已定标
              </span>
            )}
            <div className="cc-head">
              <div className="cc-supplier">
                <span className="cc-avatar" style={{ background: su?.color || 'var(--brand-primary)' }}>
                  {su?.name?.slice(0, 1) || '供'}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="cc-name">{su?.org || q.supplierId}</div>
                  <div className="cc-person">{su?.name} · {su?.title || ''}</div>
                </div>
              </div>
              <div className="cc-price-box">
                <div className="cc-price">
                  <span className="yen">¥</span>{q.totalAmount.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}
                </div>
                <div className="cc-price-label">逐项报价合计（{q.items.length} 项）</div>
              </div>
              <div className="cc-metrics">
                <div className="cc-metric">
                  <div className="mv"><ClockCircleOutlined /> {q.deliveryDays} 天</div>
                  <div className="ml">交付周期{isFastest && <span style={{ color: 'var(--success)', fontWeight: 700 }}> · 最快</span>}</div>
                </div>
                <div className="cc-metric">
                  <div className="mv"><SafetyCertificateOutlined /> {q.warrantyMonths} 月</div>
                  <div className="ml">质保期</div>
                </div>
              </div>
              {isBestPrice && !isChosen && <div style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 700 }}>当前最低价</div>}
            </div>
            <div className="cc-body">
              <details className="cc-detail">
                <summary>逐项报价明细 <ArrowRightOutlined style={{ transform: 'rotate(90deg)' }} /></summary>
                {q.items.map((it) => {
                  const item = catalogMap[it.itemId]
                  const line = version.config.lines.find((l) => l.itemId === it.itemId)
                  return (
                    <div className="cc-item-row" key={it.itemId}>
                      <span className="cir-name" title={item?.name}>{item?.name || it.itemId}</span>
                      <span className="cir-qty">×{line?.qty ?? '?'}{item?.unit || ''}</span>
                      <span className="cir-price">¥{it.unitPrice.toLocaleString()}</span>
                    </div>
                  )
                })}
              </details>
              {q.remark && <div className="cc-remark">{q.remark}</div>}
            </div>
            {showActions && (
              <div className="cc-foot">
                {user?.role === 'director' && version.status === 'submitted' && (
                  <Button type="primary" block onClick={() => navigate(`/review/compare/${version.id}`)}>
                    并排对比并审核 <ArrowRightOutlined />
                  </Button>
                )}
                {user?.role === 'supplier' && su?.id === user.id && version.status === 'submitted' && (
                  <Button block onClick={() => navigate(`/supplier/quote/${version.id}`)}>修改我的报价</Button>
                )}
              </div>
            )}
          </div>
          )
        })}
    </div>
  )
}
