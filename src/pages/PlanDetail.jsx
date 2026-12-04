import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Button, Tabs, Descriptions, Tag, Popconfirm, App as AntApp, Alert,
} from 'antd'
import {
  ArrowLeftOutlined, EditOutlined, SendOutlined, ExportOutlined,
  AuditOutlined, FileTextOutlined, DeleteOutlined, HistoryOutlined,
  ProfileOutlined, MessageOutlined, WarningFilled,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import { PageLoading, EmptyState, StatusTag } from '../components/Common'
import CapacityPanel from '../components/CapacityPanel'
import ConfigDetail from '../components/ConfigDetail'
import QuoteCards from '../components/QuoteCards'
import CommentThread from '../components/CommentThread'
import { COURSE_MAP, ROOM_TYPE_MAP, VERSION_STATUS, formatTime } from '../data/constants'

export default function PlanDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { plans, catalogMap, users, user, run, loading } = useData()
  const { message, modal } = AntApp.useApp()
  const plan = plans.find((p) => p.id === id)

  const [activeVid, setActiveVid] = useState(null)
  useEffect(() => {
    if (plan && (!activeVid || !plan.versions.some((v) => v.id === activeVid))) {
      setActiveVid(plan.currentVersionId || plan.versions.at(-1)?.id)
    }
  }, [plan, activeVid])

  const version = plan?.versions.find((v) => v.id === activeVid) || plan?.versions.at(-1)
  const [tab, setTab] = useState('config')

  const canLeader = user?.role === 'leader'
  const canDirector = user?.role === 'director'
  const canSupplier = user?.role === 'supplier'

  const submitDraft = async () => {
    if (!version) return
    const over = version.capacity?.overCount || 0
    const doSubmit = async () => {
      await run(() => api.submitVersion(version.id), '版本已提交，供应商可逐项报价')
    }
    if (over > 0) {
      modal.confirm({
        title: `该版本有 ${over} 项超容，仍提交？`,
        content: '超容预警会随版本展示给供应商与总务主任。',
        okText: '仍然提交', okButtonProps: { danger: true }, cancelText: '返回',
        onOk: doSubmit,
      })
    } else {
      doSubmit()
    }
  }

  const removeDraft = async () => {
    await run(() => api.deleteVersion(version.id), '草稿版本已删除')
    setActiveVid(null)
  }

  const headerActions = useMemo(() => {
    if (!plan || !version) return null
    return (
      <div className="ph-actions">
        {canLeader && (
          <Button icon={<EditOutlined />} onClick={() => navigate(`/plans/${plan.id}/edit`)}>
            {version.status === 'draft' ? '继续编辑' : '基于此版新建版本'}
          </Button>
        )}
        {canLeader && version.status === 'draft' && (
          <>
            <Button type="primary" icon={<SendOutlined />} onClick={submitDraft}>提交审核</Button>
            <Popconfirm title="删除该草稿版本？" description="仅草稿可删除，删除后不可恢复" okText="删除" okButtonProps={{ danger: true }} cancelText="取消" onConfirm={removeDraft}>
              <Button danger icon={<DeleteOutlined />}>删除草稿</Button>
            </Popconfirm>
          </>
        )}
        {canDirector && version.status === 'submitted' && (
          <Button type="primary" icon={<AuditOutlined />} onClick={() => navigate(`/review/compare/${version.id}`)}>
            并排对比 / 审核
          </Button>
        )}
        {canSupplier && version.status === 'submitted' && (
          <Button type="primary" icon={<FileTextOutlined />} onClick={() => navigate(`/supplier/quote/${version.id}`)}>
            {version.quotes.some((q) => q.supplierId === user.supplierId) ? '查看 / 修改我的报价' : '前往逐项报价'}
          </Button>
        )}
        <Button icon={<ExportOutlined />} onClick={() => navigate(`/plans/${plan.id}/export/${version.id}`)}>
          导出配置清单
        </Button>
      </div>
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, version, user, canLeader, canDirector, canSupplier])

  if (loading) return <PageLoading />
  if (!plan) return <EmptyState title="方案不存在" desc="它可能已被重置演示数据清除" action={<Button type="primary" onClick={() => navigate('/plans')}>返回选型工作台</Button>} />

  const cfg = version.config
  const room = cfg.room
  const course = COURSE_MAP[plan.course]

  const tabItems = [
    {
      key: 'config',
      label: <span><ProfileOutlined /> 配置明细</span>,
      children: (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 320px', gap: 18, alignItems: 'start' }} className="detail-grid">
          <div style={{ minWidth: 0 }}>
            <div className="surface card-pad" style={{ marginBottom: 16 }}>
              <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" colon={false}
                items={[
                  { key: 'c', label: '课程', children: <b>{course?.name || plan.course}</b> },
                  { key: 'g', label: '年级', children: plan.grade },
                  { key: 'n', label: '计划人数', children: `${plan.studentCount} 人` },
                  { key: 'r', label: '教室', children: room.name },
                  { key: 't', label: '类型', children: ROOM_TYPE_MAP[room.type]?.name || room.type },
                  { key: 'd', label: '尺寸/通道', children: `${room.widthM}×${room.depthM}m · 通道 ${room.aisleM}m · ${room.areaM2}㎡` },
                ]} />
              {version.note && (
                <div style={{ marginTop: 12, padding: '9px 12px', background: 'var(--bg-surface-2)', border: '1px solid var(--border-color)', borderRadius: 8, fontSize: 13, color: 'var(--text-2)' }}>
                  <HistoryOutlined /> <b>v{version.versionNo} 备注：</b>{version.note}
                </div>
              )}
            </div>
            <ConfigDetail version={version} catalogMap={catalogMap} report={version.capacity} />
          </div>
          <div style={{ minWidth: 0 }}>
            <CapacityPanel report={version.capacity} lines={cfg.lines} />
          </div>
        </div>
      ),
    },
    {
      key: 'versions',
      label: <span><HistoryOutlined /> 版本记录（{plan.versions.length}）</span>,
      children: (
        <div>
          {[...plan.versions].reverse().map((v) => {
            const st = VERSION_STATUS[v.status]
            const over = v.capacity?.overCount || 0
            return (
              <div className={`version-card ${v.id === version.id ? 'is-current' : ''}`} key={v.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 15 }}>v{v.versionNo}</b>
                  <StatusTag status={v.status} />
                  {over > 0 && <Tag color="error" icon={<WarningFilled />}>{over} 项超容</Tag>}
                  <span className="text-faint" style={{ fontSize: 12 }}>{formatTime(v.createdAt)}</span>
                  <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                    <Button size="small" onClick={() => { setActiveVid(v.id); setTab('config') }}>查看明细</Button>
                    {canLeader && v.status === 'draft' && (
                      <Button size="small" type="primary" ghost onClick={() => { setActiveVid(v.id); setTab('config') }}>编辑此版</Button>
                    )}
                  </span>
                </div>
                <div className="text-muted" style={{ fontSize: 13, marginTop: 8 }}>{v.note || '（无备注）'}</div>
                {v.reviewComment && (
                  <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-2)', background: v.status === 'rejected' ? 'var(--danger-soft)' : 'var(--success-soft)', borderRadius: 8, padding: '8px 12px' }}>
                    <b>审核意见：</b>{v.reviewComment}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ),
    },
    {
      key: 'quote',
      label: <span><MessageOutlined /> 报价与审核（{version.quotes.length} 报价 / {version.comments.length} 意见）</span>,
      children: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {version.status === 'approved' && (() => {
            const chosen = version.quotes.find((q) => q.id === version.chosenQuoteId)
            const su = users.find((u) => u.supplierId === chosen?.supplierId)
            return (
              <Alert type="success" showIcon style={{ marginBottom: 16 }}
                message={`该版本已通过审核，选定「${su?.org || '供应商'}」报价 ${chosen ? `¥${chosen.totalAmount.toLocaleString()}` : ''}，交期 ${chosen?.deliveryDays} 天，可导出正式配置清单。`}
                action={<Button size="small" type="primary" icon={<ExportOutlined />} onClick={() => navigate(`/plans/${plan.id}/export/${version.id}`)}>导出清单</Button>} />
            )
          })()}
          <QuoteCards version={version} />
          <div className="surface card-pad">
            <div className="section-title" style={{ marginBottom: 8 }}><span className="title-bar" />审核意见（挂在 v{version.versionNo} 上）</div>
            <CommentThread versionId={version.id} comments={version.comments} />
          </div>
        </div>
      ),
    },
  ]

  return (
    <div>
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(canDirector ? '/review' : canSupplier ? '/supplier/tasks' : '/plans')} style={{ paddingInline: 0, marginBottom: 2 }}>
            返回{canDirector ? '审核台' : canSupplier ? '报价任务' : '选型工作台'}
          </Button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h1 className="ph-title" style={{ margin: 0 }}>{plan.title}</h1>
            <StatusTag status={version.status} />
            <Tag>{plan.code}</Tag>
          </div>
          <p className="ph-desc" style={{ marginTop: 6 }}>
            {COURSE_MAP[plan.course]?.name} · {plan.grade} · {plan.studentCount} 人 · {room.name}
          </p>
        </div>
        {headerActions}
      </div>

      <div className="surface" style={{ padding: '10px 14px', marginBottom: 16, display: 'flex', gap: 8, overflowX: 'auto' }}>
        {plan.versions.map((v) => (
          <Button
            key={v.id}
            size="small"
            type={v.id === version.id ? 'primary' : 'default'}
            onClick={() => setActiveVid(v.id)}
            style={{ flex: 'none' }}
          >
            v{v.versionNo} · {VERSION_STATUS[v.status].label}
            {(v.capacity?.overCount || 0) > 0 && <WarningFilled style={{ color: v.id === version.id ? '#fff' : 'var(--danger)', marginLeft: 6 }} />}
          </Button>
        ))}
      </div>

      <Tabs activeKey={tab} onChange={setTab} items={tabItems} />

      <style>{`
        @media (max-width: 1100px){ .detail-grid { grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  )
}
