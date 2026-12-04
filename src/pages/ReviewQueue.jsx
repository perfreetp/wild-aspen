import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Tag } from 'antd'
import {
  AuditOutlined, ClockCircleOutlined, CheckCircleOutlined, CloseCircleOutlined,
  ArrowRightOutlined, WarningFilled, ShopOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { PageLoading, EmptyState, StatusTag } from '../components/Common'
import { COURSE_MAP, formatTime, formatMoney } from '../data/constants'

export default function ReviewQueue() {
  const { plans, users, loading } = useData()
  const navigate = useNavigate()
  const supplierCount = users.filter((u) => u.role === 'supplier').length

  const queue = useMemo(() => {
    const items = []
    plans.forEach((p) => p.versions.forEach((v) => {
      if (v.status === 'submitted') {
        const leader = users.find((u) => u.id === p.ownerId)
        const totals = v.quotes.map((q) => q.totalAmount)
        const days = v.quotes.map((q) => q.deliveryDays)
        items.push({
          plan: p, version: v, leader,
          quoteCount: v.quotes.length,
          minTotal: totals.length ? Math.min(...totals) : null,
          minDays: days.length ? Math.min(...days) : null,
          over: v.capacity?.overCount || 0,
        })
      }
    }))
    return items.sort((a, b) => (b.version.submittedAt || '').localeCompare(a.version.submittedAt || ''))
  }, [plans, users])

  const done = useMemo(() => {
    const items = []
    plans.forEach((p) => p.versions.forEach((v) => {
      if (v.status === 'approved' || v.status === 'rejected') {
        const chosen = v.quotes.find((q) => q.id === v.chosenQuoteId)
        const su = users.find((u) => u.supplierId === chosen?.supplierId)
        items.push({ plan: p, version: v, chosen, supplier: su })
      }
    }))
    return items.sort((a, b) => (b.version.decidedAt || '').localeCompare(a.version.decidedAt || ''))
  }, [plans, users])

  const stats = useMemo(() => ({
    pending: queue.length,
    approved: done.filter((d) => d.version.status === 'approved').length,
    rejected: done.filter((d) => d.version.status === 'rejected').length,
    quoteWait: queue.reduce((s, t) => s + (supplierCount - t.quoteCount), 0),
  }), [queue, done, supplierCount])

  if (loading) return <PageLoading />

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="ph-title">总务审核工作台</h1>
          <p className="ph-desc">并排对比各供应商的逐项报价、总价与交期，选定一家通过；审核意见挂在方案版本上，通过后的方案可导出配置清单。</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-icon t-amber"><AuditOutlined /></span>
          <div><div className="stat-val">{stats.pending}</div><div className="stat-label">待审核版本</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-blue"><ShopOutlined /></span>
          <div><div className="stat-val">{stats.quoteWait}</div><div className="stat-label">尚待供应商报价</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-green"><CheckCircleOutlined /></span>
          <div><div className="stat-val">{stats.approved}</div><div className="stat-label">已通过</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-red"><CloseCircleOutlined /></span>
          <div><div className="stat-val">{stats.rejected}</div><div className="stat-label">已退回修改</div></div>
        </div>
      </div>

      <h2 className="section-title" style={{ margin: '22px 0 12px' }}><span className="title-bar" />待审核队列</h2>
      {queue.length === 0 ? (
        <EmptyState icon={<CheckCircleOutlined />} title="审核队列已清空" desc="教研组长提交方案版本后会出现在这里" />
      ) : queue.map((t) => (
        <div className="surface" key={t.version.id} style={{ padding: '18px 20px', marginBottom: 14, borderLeft: '4px solid var(--brand-primary)' }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 280 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                <span className="text-faint" style={{ fontSize: 12 }}>{t.plan.code}</span>
                <Tag color="processing" style={{ marginInlineEnd: 0 }}>v{t.version.versionNo} 待审核</Tag>
                <span className="text-faint" style={{ fontSize: 12 }}>提交于 {formatTime(t.version.submittedAt)}</span>
                {t.over > 0 && <Tag color="error" icon={<WarningFilled />}>{t.over} 项超容</Tag>}
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 800 }}>{t.plan.title}</h3>
              <div className="pc-tags" style={{ margin: '0 0 10px' }}>
                <span className="meta-chip">{COURSE_MAP[t.plan.course]?.name} · {t.plan.grade} · {t.plan.studentCount}人</span>
                <span className="meta-chip">编制：{t.leader?.name || '教研组长'}</span>
                <span className="meta-chip">{t.plan.roomSnapshot.name}</span>
                <span className="meta-chip"><ShopOutlined />报价 {t.quoteCount}/{supplierCount} 家</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                {t.minTotal != null
                  ? <span>最低总价：<b style={{ color: 'var(--brand-primary)' }}>{formatMoney(t.minTotal)}</b></span>
                  : <span className="text-warning">暂无报价</span>}
                {t.minDays != null && <span><ClockCircleOutlined /> 最快交期 <b>{t.minDays} 天</b></span>}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 170 }}>
              <Button type="primary" size="large" icon={<AuditOutlined />} onClick={() => navigate(`/review/compare/${t.version.id}`)}>
                并排对比审核 <ArrowRightOutlined />
              </Button>
              <Button size="small" onClick={() => navigate(`/plans/${t.plan.id}`)}>查看方案明细</Button>
            </div>
          </div>
        </div>
      ))}

      <h2 className="section-title" style={{ margin: '26px 0 12px' }}><span className="title-bar" />已处理记录</h2>
      {done.length === 0 ? <EmptyState icon={<ClockCircleOutlined />} title="暂无处理记录" /> : (
        <div className="surface" style={{ overflow: 'hidden' }}>
          {done.map((d, i) => (
            <div key={d.version.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderBottom: i === done.length - 1 ? 'none' : '1px solid var(--border-color)', flexWrap: 'wrap' }}>
              <StatusTag status={d.version.status} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <b style={{ fontSize: 14 }}>{d.plan.title}</b>
                <span className="text-faint" style={{ fontSize: 12, marginLeft: 8 }}>v{d.version.versionNo} · {formatTime(d.version.decidedAt)}</span>
                {d.version.status === 'approved' && d.supplier && (
                  <div className="text-muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                    选定 {d.supplier.org} · {formatMoney(d.chosen.totalAmount)} · 交期 {d.chosen.deliveryDays} 天
                  </div>
                )}
              </div>
              <Button size="small" onClick={() => navigate(`/review/compare/${d.version.id}`)}>查看对比</Button>
              {d.version.status === 'approved' && (
                <Button size="small" type="primary" ghost onClick={() => navigate(`/plans/${d.plan.id}/export/${d.version.id}`)}>导出清单</Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
