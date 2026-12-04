import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Input, Select, Segmented } from 'antd'
import {
  PlusOutlined, SearchOutlined, AppstoreOutlined, ClockCircleOutlined,
  CheckCircleOutlined, WarningOutlined, ArrowRightOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import PlanCard from '../components/PlanCard'
import { PageLoading, EmptyState } from '../components/Common'
import { COURSES, VERSION_STATUS } from '../data/constants'

export default function LeaderBoard() {
  const { plans, catalogMap, loading } = useData()
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [courseFilter, setCourseFilter] = useState('all')

  const stats = useMemo(() => {
    const cur = (p) => p.versions.find((v) => v.id === p.currentVersionId) || p.versions.at(-1)
    let pending = 0, approved = 0, over = 0
    plans.forEach((p) => {
      const v = cur(p)
      if (v?.status === 'submitted') pending += 1
      if (v?.status === 'approved') approved += 1
      if ((v?.capacity?.overCount || 0) > 0) over += 1
    })
    return { total: plans.length, pending, approved, over }
  }, [plans])

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    return plans.filter((p) => {
      const v = p.versions.find((x) => x.id === p.currentVersionId) || p.versions.at(-1)
      if (statusFilter !== 'all' && v?.status !== statusFilter) return false
      if (courseFilter !== 'all' && p.course !== courseFilter) return false
      if (kw) {
        const hay = `${p.title} ${p.code} ${p.roomSnapshot?.name || ''}`.toLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })
  }, [plans, keyword, statusFilter, courseFilter])

  if (loading) return <PageLoading />

  return (
    <div>
      <section className="hero-band">
        <div className="hero-text">
          <h2>按教室出方案，容量算得清、版本留得痕</h2>
          <p>选择教室类型、人数与年级，从器材目录选配桌椅、多媒体与实验台；系统依据教室面积与通道宽度实时校验可容纳数量，超容即时标红，方案保存版本后一键提交供应商报价与总务审核。</p>
        </div>
        <div className="hero-actions">
          <Button size="large" ghost className="ant-btn-ghost-light" icon={<PlusOutlined />} onClick={() => navigate('/plans/new')}>
            新建配置方案
          </Button>
        </div>
      </section>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-icon t-blue"><AppstoreOutlined /></span>
          <div><div className="stat-val">{stats.total}</div><div className="stat-label">配置方案总数</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-amber"><ClockCircleOutlined /></span>
          <div><div className="stat-val">{stats.pending}</div><div className="stat-label">待审核 / 报价中</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-green"><CheckCircleOutlined /></span>
          <div><div className="stat-val">{stats.approved}</div><div className="stat-label">已通过归档</div></div>
        </div>
        <div className="stat-card">
          <span className="stat-icon t-red"><WarningOutlined /></span>
          <div><div className="stat-val">{stats.over}</div><div className="stat-label">超容预警方案</div></div>
        </div>
      </div>

      <div className="toolbar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索方案名称 / 编号 / 教室"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          style={{ width: 260 }}
        />
        <Select
          value={courseFilter}
          onChange={setCourseFilter}
          style={{ width: 150 }}
          options={[{ value: 'all', label: '全部课程' }, ...COURSES.map((c) => ({ value: c.key, label: c.name }))]}
        />
        <Segmented
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: '全部' },
            ...Object.entries(VERSION_STATUS).map(([k, v]) => ({ value: k, label: v.label })),
          ]}
        />
        <div className="tb-spacer" />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/plans/new')}>
          新建方案
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<AppstoreOutlined />}
          title="没有符合条件的方案"
          desc="调整筛选条件，或新建一个教室配置方案"
          action={<Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/plans/new')}>新建配置方案</Button>}
        />
      ) : (
        <>
          <div className="plan-board rail">
            {filtered.map((p) => <PlanCard key={p.id} plan={p} catalogMap={catalogMap} />)}
          </div>
          <div className="rail-hint" style={{ justifyContent: 'center', marginTop: 14 }}>
            <span className="text-faint" style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ArrowRightOutlined /> 桌面端为多列网格；手机端卡片单列、可左右横滑
            </span>
          </div>
        </>
      )}
    </div>
  )
}
