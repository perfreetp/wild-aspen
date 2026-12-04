import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Modal, Input, Alert, Tag, App as AntApp } from 'antd'
import {
  ArrowLeftOutlined, ClockCircleOutlined, SafetyCertificateOutlined,
  CheckCircleFilled, CloseCircleOutlined, ExportOutlined, ProfileOutlined,
  MessageOutlined, ShopOutlined, InboxOutlined, CheckOutlined, WarningFilled,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import { PageLoading, EmptyState, StatusTag } from '../components/Common'
import CapacityPanel from '../components/CapacityPanel'
import CommentThread from '../components/CommentThread'
import { formatMoney, formatTime, COURSE_MAP } from '../data/constants'

export default function CompareReview() {
  const { versionId } = useParams()
  const navigate = useNavigate()
  const { getVersion, users, catalog, user, run, loading } = useData()
  const { modal: _modal, message } = AntApp.useApp()
  const found = getVersion(versionId)

  const [selectedQuoteId, setSelectedQuoteId] = useState(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [decision, setDecision] = useState('approved')
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const suppliers = useMemo(() => users.filter((u) => u.role === 'supplier').sort((a, b) => a.sort - b.sort), [users])
  const supplierBySid = Object.fromEntries(suppliers.map((u) => [u.supplierId, u]))
  const catalogMap = Object.fromEntries(catalog.map((c) => [c.id, c]))

  const version = found?.version
  const plan = found?.plan

  const quotes = version?.quotes || []
  const minTotal = quotes.length ? Math.min(...quotes.map((q) => q.totalAmount)) : null
  const minDays = quotes.length ? Math.min(...quotes.map((q) => q.deliveryDays)) : null

  useEffect(() => {
    if (!version) return
    if (quotes.length) {
      const cheapest = [...quotes].sort((a, b) => a.totalAmount - b.totalAmount)[0]
      setSelectedQuoteId((prev) => (prev && quotes.some((q) => q.id === prev) ? prev : cheapest.id))
    } else {
      setSelectedQuoteId(null)
    }
    // 数据异步到达 / 审核后状态刷新都会产生新的 version 引用，需重新初始化默认选中
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  if (loading) return <PageLoading />
  if (!found || !version || !plan) {
    return <EmptyState title="对比版本不存在" action={<Button type="primary" onClick={() => navigate('/review')}>返回审核台</Button>} />
  }

  const isDirector = user?.role === 'director'
  const closed = version.status === 'approved' || version.status === 'rejected'
  const selectedQuote = quotes.find((q) => q.id === selectedQuoteId) || null
  const selectedSupplier = selectedQuote ? supplierBySid[selectedQuote.supplierId] : null

  const openApprove = (quote) => {
    setSelectedQuoteId(quote.id)
    const su = supplierBySid[quote.supplierId]
    setDecision('approved')
    setComment(`经并排比对，${su?.org || quote.supplierId}报价总价 ${formatMoney(quote.totalAmount)}、交期 ${quote.deliveryDays} 天、质保 ${quote.warrantyMonths} 个月${quote.totalAmount === minTotal ? '，为最低总价' : ''}，综合评估满足配置与交付要求，同意按其报价通过 v${version.versionNo}。`)
    setReviewOpen(true)
  }

  const openReject = () => {
    setDecision('rejected')
    setComment('')
    setReviewOpen(true)
  }

  const submitReview = async () => {
    if (decision === 'approved' && !selectedQuoteId) {
      message.error('请先选择一家供应商报价')
      return
    }
    if (decision === 'rejected' && !comment.trim()) {
      message.error('退回时必须填写审核意见')
      return
    }
    setSubmitting(true)
    try {
      await run(() => api.review(version.id, {
        decision,
        quoteId: decision === 'approved' ? selectedQuoteId : null,
        comment: comment.trim(),
      }), decision === 'approved' ? '审核通过，已选定供应商' : '已退回教研组长修改')
      setReviewOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/review')} style={{ paddingInline: 0, marginBottom: 2 }}>
            返回审核台
          </Button>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <h1 className="ph-title" style={{ margin: 0, fontSize: 21 }}>供应商报价并排对比</h1>
            <StatusTag status={version.status} />
            <Tag>v{version.versionNo}</Tag>
          </div>
          <p className="ph-desc" style={{ marginTop: 6 }}>
            {plan.title} · {COURSE_MAP[plan.course]?.name} · {plan.grade} · {plan.studentCount}人 · {version.config.room.name}
            {version.capacity?.overCount ? <span style={{ color: 'var(--danger)', fontWeight: 700 }}> · 该版本含 {version.capacity.overCount} 项容量超配预警</span> : null}
          </p>
        </div>
        <div className="ph-actions">
          <Button icon={<ProfileOutlined />} onClick={() => navigate(`/plans/${plan.id}`)}>方案明细</Button>
          {version.status === 'approved' && (
            <Button type="primary" icon={<ExportOutlined />} onClick={() => navigate(`/plans/${plan.id}/export/${version.id}`)}>导出配置清单</Button>
          )}
        </div>
      </div>

      {version.status === 'approved' && (
        <Alert type="success" showIcon style={{ marginBottom: 16 }}
          message={`审核已通过：选定「${supplierBySid[version.chosenQuoteId ? quotes.find((q) => q.id === version.chosenQuoteId)?.supplierId : '']?.org || ''}」`}
          description={version.reviewComment} />
      )}
      {version.status === 'rejected' && (
        <Alert type="error" showIcon style={{ marginBottom: 16 }} message="该版本已退回教研组长" description={version.reviewComment} />
      )}
      {!isDirector && !closed && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="当前身份非总务主任，仅可查看对比结果；审核操作请切换到「周正 · 总务主任」。" />
      )}

      <div className="compare-grid is-three rail">
        {suppliers.map((su) => {
          const q = quotes.find((x) => x.supplierId === su.supplierId)
          if (!q) {
            return (
              <div className="compare-col wait-col" key={su.id}>
                <span className="wait-icon"><InboxOutlined /></span>
                <div style={{ fontWeight: 800, color: 'var(--text-1)', fontSize: 15 }}>{su.org}</div>
                <div style={{ fontSize: 12.5 }}>{su.name} · {su.title}</div>
                <Tag style={{ marginTop: 4 }}>尚未提交报价</Tag>
                <div style={{ fontSize: 12, maxWidth: 220 }}>该供应商在报价任务中看到本方案后，将逐项填写单价、交期与质保。</div>
              </div>
            )
          }
          const isSelected = q.id === selectedQuoteId
          const isChosen = q.id === version.chosenQuoteId
          const bestPrice = q.totalAmount === minTotal
          const fastest = q.deliveryDays === minDays
          return (
            <div
              className={`compare-col ${isSelected && !closed ? 'is-selected' : ''} ${isChosen ? 'is-winner-seed' : ''}`}
              key={su.id}
              onClick={() => { if (isDirector && !closed) setSelectedQuoteId(q.id) }}
              style={{ cursor: isDirector && !closed ? 'pointer' : 'default' }}
            >
              {bestPrice && !isChosen && <span className="best-badge">总价最低</span>}
              {isChosen && <span className="best-badge" style={{ background: 'linear-gradient(135deg,#16A34A,#22C55E)' }}><CheckCircleFilled /> 已通过</span>}
              <div className="cc-head">
                <div className="cc-supplier">
                  <span className="cc-avatar" style={{ background: su.color }}>{su.name.slice(0, 1)}</span>
                  <div style={{ minWidth: 0 }}>
                    <div className="cc-name">{su.org}</div>
                    <div className="cc-person">{su.name} · {su.title} · {formatTime(q.updatedAt)}</div>
                  </div>
                </div>
                <div className="cc-price-box">
                  <div className="cc-price"><span className="yen">¥</span>{q.totalAmount.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}</div>
                  <div className="cc-price-label">逐项报价合计 · {q.items.length} 项明细</div>
                </div>
                <div className="cc-metrics">
                  <div className="cc-metric">
                    <div className="mv"><ClockCircleOutlined /> {q.deliveryDays} 天</div>
                    <div className="ml">交期{fastest && <span style={{ color: 'var(--success)', fontWeight: 800 }}> · 最短</span>}</div>
                  </div>
                  <div className="cc-metric">
                    <div className="mv"><SafetyCertificateOutlined /> {q.warrantyMonths} 月</div>
                    <div className="ml">质保</div>
                  </div>
                </div>
              </div>
              <div className="cc-body">
                <details className="cc-detail" onClick={(e) => e.stopPropagation()}>
                  <summary>逐项报价明细 <ArrowLeftOutlined style={{ transform: 'rotate(-90deg)' }} /></summary>
                  {q.items.map((it) => {
                    const item = catalogMap[it.itemId]
                    const line = version.config.lines.find((l) => l.itemId === it.itemId)
                    return (
                      <div className="cc-item-row" key={it.itemId}>
                        <span className="cir-name" title={item?.name}>{item?.name || it.itemId}</span>
                        <span className="cir-qty">×{line?.qty ?? '?'}{item?.unit || ''}</span>
                        <span className="cir-price">¥{it.unitPrice.toLocaleString()}<br /><span style={{ fontWeight: 400, color: 'var(--text-3)', fontSize: 11 }}>小计 {formatMoney(it.unitPrice * (line?.qty || 0))}</span></span>
                      </div>
                    )
                  })}
                </details>
                {q.remark && <div className="cc-remark">{q.remark}</div>}
                {version.capacity?.overCount > 0 && (
                  <div className="pc-alert" style={{ marginBottom: 0 }}>
                    <WarningFilled /><span>方案含容量超配项，报价数量以方案明细为准</span>
                  </div>
                )}
              </div>
              {isDirector && !closed && (
                <div className="cc-foot" onClick={(e) => e.stopPropagation()}>
                  <Button
                    block size="large"
                    type={isSelected ? 'primary' : 'default'}
                    icon={isSelected ? <CheckOutlined /> : <ShopOutlined />}
                    onClick={() => openApprove(q)}
                  >
                    {isSelected ? '已选此家 · 确认通过' : '选择此供应商并通过'}
                  </Button>
                </div>
              )}
              {closed && isChosen && (
                <div className="cc-foot">
                  <Button block size="large" type="primary" icon={<CheckCircleFilled />} onClick={() => navigate(`/plans/${plan.id}/export/${version.id}`)}>
                    导出清单
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 审核操作条 */}
      {isDirector && !closed && quotes.length > 0 && (
        <div className="sticky-action-bar" style={{ marginTop: 20 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>当前选定</div>
            {selectedSupplier ? (
              <div style={{ fontWeight: 800, color: 'var(--text-1)', fontSize: 15 }}>
                {selectedSupplier.org} · <span style={{ color: 'var(--brand-primary)' }}>{formatMoney(selectedQuote.totalAmount)}</span> · 交期 {selectedQuote.deliveryDays} 天
              </div>
            ) : <div className="text-warning" style={{ fontWeight: 700 }}>尚未选择供应商</div>}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button size="large" danger icon={<CloseCircleOutlined />} onClick={openReject}>退回方案</Button>
            <Button size="large" type="primary" icon={<CheckCircleFilled />} disabled={!selectedQuote} onClick={() => openApprove(selectedQuote)}>
              审核通过并定标
            </Button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,380px) minmax(0,1fr)', gap: 18, marginTop: 22 }} className="review-bottom-grid">
        <CapacityPanel report={version.capacity} lines={version.config.lines} />
        <div className="surface card-pad">
          <div className="section-title" style={{ marginBottom: 8 }}><span className="title-bar" /><MessageOutlined /> 审核意见（版本 v{version.versionNo}）</div>
          <CommentThread versionId={version.id} comments={version.comments} placeholder="填写并排对比结论或审核意见…" />
        </div>
      </div>

      <Modal
        open={reviewOpen}
        title={decision === 'approved' ? '确认审核通过并选定供应商' : '退回方案（需填写审核意见）'}
        okText={decision === 'approved' ? '确认通过' : '确认退回'}
        okButtonProps={decision === 'rejected' ? { danger: true } : {}}
        cancelText="取消"
        confirmLoading={submitting}
        onOk={submitReview}
        onCancel={() => setReviewOpen(false)}
        width={560}
      >
        {decision === 'approved' && selectedQuote && (
          <Alert
            type="info" showIcon style={{ marginBottom: 14 }}
            message={`定标：${supplierBySid[selectedQuote.supplierId]?.org} · 总价 ${formatMoney(selectedQuote.totalAmount)} · 交期 ${selectedQuote.deliveryDays} 天 · 质保 ${selectedQuote.warrantyMonths} 月`}
          />
        )}
        <Input.TextArea
          rows={5} value={comment} onChange={(e) => setComment(e.target.value)}
          placeholder={decision === 'rejected' ? '请说明退回原因与修改要求，教研组长将基于此意见新建版本…' : '审核意见将挂在该方案版本上，并随清单归档…'}
          maxLength={500} showCount
        />
      </Modal>

      <style>{`
        @media (max-width: 1000px){ .review-bottom-grid { grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  )
}
