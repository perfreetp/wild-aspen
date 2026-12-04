import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, InputNumber, Input, Alert, Tag, App as AntApp } from 'antd'
import {
  ArrowLeftOutlined, SaveOutlined, SendOutlined, ShopOutlined,
  ClockCircleOutlined, SafetyCertificateOutlined, CalculatorOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import { PageLoading, EmptyState } from '../components/Common'
import { formatMoney, formatTime, COURSE_MAP, PLACEMENT_MAP } from '../data/constants'

function QuoteForm({ found }) {
  const navigate = useNavigate()
  const { catalogMap, user, run } = useData()
  const { message } = AntApp.useApp()
  const { plan, version } = found

  const existing = version.quotes.find((q) => q.supplierId === user?.supplierId)

  const [prices, setPrices] = useState(() => {
    const m = {}
    found?.version.config.lines.forEach((ln) => {
      const ex = existing?.items.find((i) => i.itemId === ln.itemId)
      m[ln.itemId] = ex ? ex.unitPrice : catalogMap[ln.itemId]?.refPrice || 0
    })
    return m
  })
  const [deliveryDays, setDeliveryDays] = useState(existing?.deliveryDays || 10)
  const [warrantyMonths, setWarrantyMonths] = useState(existing?.warrantyMonths || 24)
  const [remark, setRemark] = useState(existing?.remark || '')
  const [saving, setSaving] = useState(false)

  const lines = version.config.lines || []
  const total = useMemo(
    () => lines.reduce((s, ln) => s + (Number(ln.qty) || 0) * (Number(prices[ln.itemId]) || 0), 0),
    [lines, prices],
  )
  const refTotal = useMemo(
    () => lines.reduce((s, ln) => s + (Number(ln.qty) || 0) * (Number(catalogMap[ln.itemId]?.refPrice) || 0), 0),
    [lines, catalogMap],
  )

  const closed = version.status !== 'submitted'

  const save = async (status) => {
    const items = lines.map((ln) => ({ itemId: ln.itemId, unitPrice: Number(prices[ln.itemId]) || 0 }))
    if (status === 'submitted') {
      const bad = items.find((i) => i.unitPrice <= 0)
      if (bad) {
        message.error(`请为「${catalogMap[bad.itemId]?.name}」填写大于 0 的报价单价`)
        return
      }
      if (!deliveryDays || deliveryDays <= 0) { message.error('请填写承诺交期（天）'); return }
    }
    setSaving(true)
    try {
      await run(() => api.saveQuote(version.id, {
        supplierId: user.supplierId, items,
        deliveryDays: Number(deliveryDays) || 0,
        warrantyMonths: Number(warrantyMonths) || 0,
        remark: remark.trim(), status,
      }), status === 'submitted' ? '报价已提交，总务主任可在对比页查看' : '报价草稿已保存')
      if (status === 'submitted') navigate('/supplier/tasks')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate('/supplier/tasks')} style={{ paddingInline: 0, marginBottom: 2 }}>
            返回报价任务
          </Button>
          <h1 className="ph-title" style={{ fontSize: 21 }}>逐项报价 · {plan.title}</h1>
          <p className="ph-desc">
            版本 v{version.versionNo}（{plan.code}）· {COURSE_MAP[plan.course]?.name} · {plan.grade} · {version.config.room.name}
            {existing && <span> · 上次报价更新于 {formatTime(existing.updatedAt)}</span>}
          </p>
        </div>
        <div className="ph-actions">
          <Tag icon={<ShopOutlined />} color="blue" style={{ fontSize: 13, padding: '6px 12px' }}>{user?.org}</Tag>
        </div>
      </div>

      {closed && (
        <Alert
          type={version.status === 'approved' ? 'success' : 'warning'} showIcon style={{ marginBottom: 16 }}
          message={version.status === 'approved'
            ? `该版本已由总务主任审核通过${version.chosenQuoteId === existing?.id ? '，并选定贵司报价，恭喜中标！' : '，报价阶段已结束。'}`
            : '该版本已被退回，报价通道关闭，可查看方案详情了解审核意见。'}
          action={<Button size="small" onClick={() => navigate(`/plans/${plan.id}`)}>查看方案</Button>}
        />
      )}

      <div className="editor-layout" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px' }}>
        <section className="module-stack" style={{ minWidth: 0 }}>
          <div className="surface card-pad" style={{ padding: '14px 18px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.6fr) 70px 130px 120px', gap: 12, fontSize: 12.5, color: 'var(--text-3)', fontWeight: 700, padding: '0 14px 8px' }} className="quote-head-row">
              <span>器材明细（规格 / 目录参考价）</span>
              <span style={{ textAlign: 'center' }}>数量</span>
              <span>报价单价(元)</span>
              <span style={{ textAlign: 'right' }}>小计(元)</span>
            </div>
            {lines.map((ln) => {
              const item = catalogMap[ln.itemId]
              if (!item) return null
              const qty = Number(ln.qty) || 0
              const price = Number(prices[ln.itemId]) || 0
              return (
                <div className="quote-edit-row" key={ln.itemId}>
                  <div className="qer-name">
                    <div className="qn">{item.name}
                      {ln.placement && <Tag style={{ marginInlineStart: 8, fontSize: 11 }}>{PLACEMENT_MAP[ln.placement] || ln.placement}</Tag>}
                    </div>
                    <div className="qs">{item.spec}</div>
                    <div className="qer-ref">目录参考 {formatMoney(item.refPrice)} / {item.unit} · 共 {qty} {item.unit}</div>
                  </div>
                  <div className="qer-qty">{qty}</div>
                  <div className="qer-price">
                    <InputNumber
                      value={prices[ln.itemId]}
                      onChange={(v) => setPrices((p) => ({ ...p, [ln.itemId]: v ?? 0 }))}
                      min={0} max={10000000} step={10} precision={2}
                      prefix="¥" style={{ width: '100%' }} size="large"
                      disabled={closed}
                    />
                  </div>
                  <div className="qer-sub">{formatMoney(qty * price)}</div>
                </div>
              )
            })}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 14px 4px', flexWrap: 'wrap', gap: 8 }}>
              <span className="text-faint" style={{ fontSize: 12.5 }}>
                按目录参考价测算合计 {formatMoney(refTotal)}；报价合计 {total > refTotal * 1.1 ? '高于参考价 10%，请确认竞争力' : '价格合理区间'}
              </span>
              <span style={{ fontSize: 22, fontWeight: 800, color: 'var(--brand-primary)' }}>
                <CalculatorOutlined /> {formatMoney(total)}
              </span>
            </div>
          </div>
        </section>

        <aside className="editor-side">
          <div className="surface card-pad">
            <div className="section-title" style={{ marginBottom: 16 }}><span className="title-bar" />报价商务条款</div>
            <label style={{ display: 'block', marginBottom: 14 }}>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                <ClockCircleOutlined /> 承诺交期（天）
              </span>
              <InputNumber min={1} max={120} value={deliveryDays} onChange={(v) => setDeliveryDays(v ?? 0)} style={{ width: '100%' }} disabled={closed} />
            </label>
            <label style={{ display: 'block', marginBottom: 14 }}>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
                <SafetyCertificateOutlined /> 质保期（月）
              </span>
              <InputNumber min={0} max={120} value={warrantyMonths} onChange={(v) => setWarrantyMonths(v ?? 0)} style={{ width: '100%' }} disabled={closed} />
            </label>
            <label style={{ display: 'block', marginBottom: 16 }}>
              <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>报价说明（材质、安装、售后等）</span>
              <Input.TextArea rows={4} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="如：台面材质与耐火等级、含运输安装、培训与巡检承诺…" maxLength={300} showCount disabled={closed} />
            </label>
            <div style={{ background: 'var(--brand-gradient-soft)', border: '1px solid var(--border-color)', borderRadius: 12, padding: '14px', marginBottom: 14 }}>
              <div className="text-muted" style={{ fontSize: 12.5 }}>报价总价（自动汇总）</div>
              <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--brand-primary)', lineHeight: 1.2 }}>{formatMoney(total)}</div>
              <div className="text-faint" style={{ fontSize: 11.5 }}>共 {lines.length} 类明细 · 交期 {deliveryDays || '—'} 天 · 质保 {warrantyMonths || 0} 月</div>
            </div>
            {!closed && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Button size="large" icon={<SaveOutlined />} loading={saving} onClick={() => save('draft')}>保存草稿</Button>
                <Button size="large" type="primary" icon={<SendOutlined />} loading={saving} onClick={() => save('submitted')}>提交报价</Button>
                <Button size="small" type="text" onClick={() => navigate('/supplier/tasks')}>稍后处理，返回任务列表</Button>
              </div>
            )}
          </div>
        </aside>
      </div>

      <style>{`
        @media (max-width: 900px){
          .quote-head-row { display: none !important; }
          .editor-layout { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}

/** 路由入口：等引导数据就绪后再挂载表单，保证价格初始值取自真实明细/历史报价 */
export default function QuoteEditor() {
  const { versionId } = useParams()
  const navigate = useNavigate()
  const { getVersion, loading } = useData()
  if (loading) return <PageLoading />
  const found = getVersion(versionId)
  if (!found) {
    return (
      <EmptyState
        title="报价任务不存在"
        desc="该版本可能已被重置演示数据清除，或链接有误"
        action={<Button type="primary" onClick={() => navigate('/supplier/tasks')}>返回任务列表</Button>}
      />
    )
  }
  return <QuoteForm key={versionId} found={found} />
}
