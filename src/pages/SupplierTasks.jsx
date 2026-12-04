import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Tag } from 'antd'
import {
  FileTextOutlined, ClockCircleOutlined, CheckCircleOutlined,
  EditOutlined, PlusCircleOutlined, ShopOutlined, ArrowRightOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { PageLoading, EmptyState } from '../components/Common'
import { COURSE_MAP, formatTime } from '../data/constants'

export default function SupplierTasks() {
  const { plans, user, loading } = useData()
  const navigate = useNavigate()
  const sid = user?.supplierId

  const tasks = useMemo(() => {
    const all = []
    plans.forEach((p) => {
      p.versions.forEach((v) => {
        if (v.status !== 'submitted') return
        const myQuote = v.quotes.find((q) => q.supplierId === sid)
        all.push({ plan: p, version: v, myQuote, quotedCount: v.quotes.length })
      })
    })
    return all.sort((a, b) => (b.version.submittedAt || b.version.createdAt).localeCompare(a.version.submittedAt || a.version.createdAt))
  }, [plans, sid])

  const pending = tasks.filter((t) => !t.myQuote || t.myQuote.status === 'draft')
  const quoted = tasks.filter((t) => t.myQuote && t.myQuote.status === 'submitted')
  const won = useMemo(() => {
    let n = 0
    plans.forEach((p) => p.versions.forEach((v) => {
      if (v.status === 'approved' && v.chosenQuoteId) {
        const q = v.quotes.find((x) => x.id === v.chosenQuoteId)
        if (q?.supplierId === sid) n += 1
      }
    }))
    return n
  }, [plans, sid])

  if (loading) return <PageLoading />

  const TaskCard = ({ t }) => {
    const { plan, version, myQuote, quotedCount } = t
    const room = version.config.room
    const course = COURSE_MAP[plan.course]
    const done = !!myQuote && myQuote.status === 'submitted'
    return (
      <div className="surface" style={{ padding: '18px 20px', marginBottom: 14, borderLeft: `4px solid ${done ? 'var(--success)' : 'var(--brand-primary)'}` }}>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="text-faint" style={{ fontSize: 12 }}>{plan.code}</span>
              <Tag color={done ? 'success' : 'processing'} style={{ marginInlineEnd: 0 }}>
                {done ? '已报价' : myQuote ? '草稿待提交' : '待报价'}
              </Tag>
              <span className="text-faint" style={{ fontSize: 12 }}>v{version.versionNo} · 提交于 {formatTime(version.submittedAt)}</span>
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 800, color: 'var(--text-1)' }}>{plan.title}</h3>
            <div className="pc-tags" style={{ margin: '0 0 10px' }}>
              <span className="meta-chip"><FileTextOutlined />{course?.name}课程</span>
              <span className="meta-chip">{plan.grade} · {plan.studentCount}人</span>
              <span className="meta-chip">面积 {room.areaM2}㎡ · 通道 {room.aisleM}m</span>
              <span className="meta-chip">明细 {version.config.lines.length} 类器材</span>
              <span className="meta-chip"><ShopOutlined />已有 {quotedCount} 家供应商报价</span>
            </div>
            {myQuote && (
              <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                我的报价合计：<b style={{ color: 'var(--brand-primary)', fontSize: 16 }}>¥{myQuote.totalAmount.toLocaleString()}</b>
                <span style={{ marginInline: 10 }}><ClockCircleOutlined /> 交期 {myQuote.deliveryDays} 天</span>
                <span><CheckCircleOutlined /> 质保 {myQuote.warrantyMonths} 月</span>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch', minWidth: 150 }}>
            <Button
              type={done ? 'default' : 'primary'} size="large"
              icon={done ? <EditOutlined /> : <PlusCircleOutlined />}
              onClick={() => navigate(`/supplier/quote/${version.id}`)}
            >
              {done ? '查看 / 修改报价' : myQuote ? '继续填写报价' : '逐项报价'}
            </Button>
            <Button size="small" onClick={() => navigate(`/plans/${plan.id}`)}>
              查看方案详情 <ArrowRightOutlined />
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="ph-title">供应商报价工作台</h1>
          <p className="ph-desc">
            当前身份：<b style={{ color: 'var(--brand-primary)' }}>{user?.org}</b>（{user?.name}）。
            打开任一待报价方案，按器材明细逐项填写单价、交期与质保，提交后总务主任将并排对比。
          </p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-icon t-amber"><FileTextOutlined /></span>
          <div><div className="stat-val">{pending.length}</div><div className="stat-label">待处理报价</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-blue"><EditOutlined /></span>
          <div><div className="stat-val">{quoted.length}</div><div className="stat-label">已提交报价</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-green"><CheckCircleOutlined /></span>
          <div><div className="stat-val">{won}</div><div className="stat-label">已中标方案</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-red"><ClockCircleOutlined /></span>
          <div><div className="stat-val">{tasks.length}</div><div className="stat-label">报价任务总数</div></div>
        </div>
      </div>

      <h2 className="section-title" style={{ margin: '22px 0 12px' }}><span className="title-bar" />待报价 / 草稿</h2>
      {pending.length === 0
        ? <EmptyState icon={<CheckCircleOutlined />} title="所有任务均已提交报价" desc="新的方案提交后会出现在这里" />
        : pending.map((t) => <TaskCard key={t.version.id} t={t} />)}

      <h2 className="section-title" style={{ margin: '26px 0 12px' }}><span className="title-bar" />已提交报价</h2>
      {quoted.length === 0
        ? <EmptyState icon={<FileTextOutlined />} title="还没有已提交的报价" />
        : quoted.map((t) => <TaskCard key={t.version.id} t={t} />)}
    </div>
  )
}
