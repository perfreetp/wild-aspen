import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Button, Input, InputNumber, Select, Modal, Tooltip, App as AntApp, Alert, Spin,
} from 'antd'
import {
  ArrowLeftOutlined, SaveOutlined, SendOutlined, ThunderboltOutlined,
  PlusOutlined, CheckOutlined, DeleteOutlined, WarningFilled, ReloadOutlined,
} from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { api } from '../api/client'
import CapacityPanel from '../components/CapacityPanel'
import { ModuleIcon } from '../components/Common'
import {
  MODULES, COURSES, COURSE_MAP, ROOM_TYPES, ROOM_TYPE_MAP, GRADE_OPTIONS,
  GRADE_BANDS, PLACEMENTS, PLACEMENT_MAP, bandOfGrade, buildPresetLines,
  sortCatalogForCourse, formatMoney,
} from '../data/constants'
import { evaluateCapacity, refTotal } from '../utils/capacity'

const DEFAULT_ROOM = { roomId: null, name: '普通教室', type: 'standard', widthM: 8.4, depthM: 7.2, aisleM: 1.2 }

function Field({ label, required, children, hint }) {
  return (
    <label style={{ display: 'block', marginBottom: 14 }}>
      <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
        {required && <span style={{ color: 'var(--danger)', marginRight: 3 }}>*</span>}{label}
      </span>
      {children}
      {hint && <span className="text-faint" style={{ fontSize: 11.5, display: 'block', marginTop: 4, lineHeight: 1.5 }}>{hint}</span>}
    </label>
  )
}

function EditorForm({ plan, catalog, rooms }) {
  const navigate = useNavigate()
  const { run, user } = useData()
  const { modal, message } = AntApp.useApp()

  const baseCfg = plan ? (plan.versions.find((v) => v.id === plan.currentVersionId) || plan.versions.at(-1))?.config : null

  const [title, setTitle] = useState(plan?.title || '')
  const [room, setRoom] = useState(() => baseCfg?.room || { ...DEFAULT_ROOM, name: '三年级教室' })
  const [course, setCourse] = useState(baseCfg?.course || 'math')
  const [grade, setGrade] = useState(baseCfg?.grade || '三年级')
  const [studentCount, setStudentCount] = useState(baseCfg?.studentCount || 45)
  const [lines, setLines] = useState(() => (baseCfg?.lines ? baseCfg.lines.map((l) => ({ ...l })) : []))
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const gradeBand = bandOfGrade(grade)
  const bandMeta = GRADE_BANDS.find((b) => b.key === gradeBand)
  const courseMeta = COURSE_MAP[course]
  const area = Math.round(Number(room.widthM || 0) * Number(room.depthM || 0) * 100) / 100

  const report = useMemo(
    () => evaluateCapacity({ ...room, areaM2: area, studentCount }, lines, catalog),
    [room, area, studentCount, lines, catalog],
  )
  const totalRef = useMemo(() => refTotal(lines, catalog), [lines, catalog])
  const overCount = report.overCount

  const modulesOrdered = useMemo(() => {
    const keys = courseMeta?.modules || MODULES.map((m) => m.key)
    return keys.map((k) => MODULES.find((m) => m.key === k)).filter(Boolean)
  }, [courseMeta])

  const usedItemIds = useMemo(() => new Set(lines.map((l) => l.itemId)), [lines])

  const updateRoom = (patch) => setRoom((r) => ({ ...r, ...patch }))

  const pickRoomPreset = (roomId) => {
    if (!roomId) { updateRoom({ roomId: null }); return }
    const r = rooms.find((x) => x.id === roomId)
    if (!r) return
    setRoom({ roomId: r.id, name: r.name, type: r.type, widthM: r.widthM, depthM: r.depthM, aisleM: r.aisleM, areaM2: r.areaM2 })
    if (r.grade) setGrade(r.grade)
    if (r.studentCount) setStudentCount(r.studentCount)
    message.info(`已套用教室「${r.name}」的尺寸与默认年级人数`)
  }

  const changeRoomType = (type) => {
    const t = ROOM_TYPE_MAP[type]
    setRoom((r) => ({ ...r, type, widthM: t.defaultW, depthM: t.defaultD, aisleM: t.defaultAisle, roomId: null }))
  }

  const changeGrade = (g) => setGrade(g)

  const addItem = (item) => {
    const defaultPlacement = { desk: 'center', media: 'front_wall', lab: 'lab_center', storage: 'back_wall', safety: 'front' }[item.module] || 'center'
    setLines((ls) => [...ls, { itemId: item.id, qty: 1, placement: defaultPlacement, note: '' }])
    message.success(`已添加「${item.name}」，请设置数量与摆放位置`)
  }

  const updateLine = (itemId, patch) => {
    setLines((ls) => ls.map((l) => (l.itemId === itemId ? { ...l, ...patch } : l)))
  }
  const removeLine = (itemId) => setLines((ls) => ls.filter((l) => l.itemId !== itemId))

  const applyPreset = () => {
    const doApply = () => {
      const preset = buildPresetLines(course, grade, studentCount, room.type, catalog)
      setLines(preset)
      message.success(`已按「${courseMeta.name} · ${grade} · ${studentCount}人」载入推荐配置（${preset.length} 类器材）`)
    }
    if (lines.length > 0) {
      modal.confirm({
        title: '载入课程推荐模板？',
        content: '将替换当前已选的全部器材行，建议先保存当前版本。',
        okText: '替换并载入', cancelText: '取消',
        onOk: doApply,
      })
    } else doApply()
  }

  const buildPayload = (submit) => ({
    title: title.trim() || `${grade}${courseMeta?.name || ''}教室配置方案`,
    note: note.trim() || (submit ? `提交审核：${courseMeta?.name}课程 · ${grade} · ${studentCount}人` : '草稿版本'),
    room: { ...room, areaM2: area },
    course, grade, gradeBand, studentCount: Number(studentCount) || 0,
    lines: lines.map((l) => ({ ...l, qty: Math.max(1, Number(l.qty) || 1) })),
    submit,
  })

  const save = async (submit) => {
    if (!room.widthM || !room.depthM || !room.aisleM) {
      message.error('请完整填写教室面宽、进深与主通道宽度')
      return
    }
    if (lines.length === 0) {
      message.error('请至少从器材目录添加一项器材')
      return
    }
    const doSave = async () => {
      setSaving(true)
      try {
        const payload = buildPayload(submit)
        if (plan) {
          await run(() => api.addVersion(plan.id, payload), submit ? '新版本已保存并提交审核' : '新版本草稿已保存')
          navigate(`/plans/${plan.id}`)
        } else {
          const res = await run(() => api.createPlan(payload), submit ? '方案已创建并提交审核' : '方案草稿已创建')
          navigate(`/plans/${res.id}`)
        }
      } finally {
        setSaving(false)
      }
    }
    if (submit && overCount > 0) {
      modal.confirm({
        title: `存在 ${overCount} 项超容配置，仍要提交审核吗？`,
        icon: <WarningFilled style={{ color: 'var(--danger)' }} />,
        content: '超容项已在卡片与本页标红。提交后总务主任与供应商仍可看到容量预警，建议先调整数量或教室尺寸。',
        okText: '仍然提交', okButtonProps: { danger: true }, cancelText: '返回调整',
        onOk: doSave,
      })
    } else {
      doSave()
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate(plan ? `/plans/${plan.id}` : '/plans')} style={{ paddingInline: 0, marginBottom: 4 }}>
            返回{plan ? '方案详情' : '选型工作台'}
          </Button>
          <h1 className="ph-title">{plan ? `编辑方案 · ${plan.title}` : '新建教室配置方案'}</h1>
          <p className="ph-desc">课程与年级决定模块分级与推荐器材；数量、摆放位置按模块逐项设置，容量随输入实时测算。</p>
        </div>
      </div>

      {user?.role !== 'leader' && (
        <Alert
          type="warning" showIcon style={{ marginBottom: 16 }}
          message="当前身份不是教研组长"
          description="配置方案由教研组长编制。可点击右上角身份切换器，切换到「林岚 · 教研组长」后操作。"
        />
      )}

      <div className="editor-layout">
        {/* 左：条件与容量 */}
        <aside className="editor-side">
          <div className="surface card-pad">
            <div className="section-title" style={{ marginBottom: 16 }}><span className="title-bar" />教室与课程条件</div>
            <Field label="方案名称">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`默认：${grade}${courseMeta?.name || ''}教室配置方案`} maxLength={60} />
            </Field>
            <Field label="套用已有教室（可选）">
              <Select
                allowClear placeholder="选择已登记教室以自动填充尺寸"
                value={room.roomId || undefined}
                onChange={pickRoomPreset}
                options={rooms.map((r) => ({ value: r.id, label: `${r.name}（${r.widthM}×${r.depthM}m）` }))}
              />
            </Field>
            <Field label="教室类型" required>
              <Select value={room.type} onChange={changeRoomType} options={ROOM_TYPES.map((t) => ({ value: t.key, label: t.name }))} />
            </Field>
            <Field label="教室名称">
              <Input value={room.name} onChange={(e) => updateRoom({ name: e.target.value })} placeholder="如：明德楼 · 301 普通教室" />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Field label="面宽(m)" required>
                <InputNumber min={3} max={30} step={0.1} value={room.widthM} onChange={(v) => updateRoom({ widthM: v ?? 0 })} style={{ width: '100%' }} />
              </Field>
              <Field label="进深(m)" required>
                <InputNumber min={3} max={30} step={0.1} value={room.depthM} onChange={(v) => updateRoom({ depthM: v ?? 0 })} style={{ width: '100%' }} />
              </Field>
              <Field label="主通道(m)" required>
                <InputNumber min={0.6} max={3} step={0.1} value={room.aisleM} onChange={(v) => updateRoom({ aisleM: v ?? 0 })} style={{ width: '100%' }} />
              </Field>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-2)', background: 'var(--bg-surface-2)', border: '1px solid var(--border-color)', borderRadius: 8, padding: '8px 12px', marginBottom: 14 }}>
              <span>建筑面积（宽×深）</span>
              <b style={{ color: 'var(--text-1)' }}>{area} ㎡</b>
            </div>
            <Field label="课程" required hint={courseMeta?.tip}>
              <Select value={course} onChange={setCourse} options={COURSES.map((c) => ({ value: c.key, label: `${c.name}课程` }))} />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="年级" required hint={bandMeta?.sizeHint}>
                <Select value={grade} onChange={changeGrade} options={GRADE_OPTIONS.map((g) => ({ value: g.value, label: g.label }))} />
              </Field>
              <Field label="计划人数" required>
                <InputNumber min={1} max={200} value={studentCount} onChange={(v) => setStudentCount(v ?? 0)} style={{ width: '100%' }} />
              </Field>
            </div>
            <Button block icon={<ThunderboltOutlined />} onClick={applyPreset} style={{ marginBottom: 10 }}>
              载入「{courseMeta?.name} · {bandMeta?.name}」推荐模板
            </Button>
            <Field label="版本备注（随版本保存）">
              <Input.TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="本版调整说明，如：按审核意见升级智慧黑板…" maxLength={200} />
            </Field>
          </div>

          <CapacityPanel report={report} lines={lines} />

          <div className="surface card-pad" style={{ position: 'sticky', bottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
              <span className="text-muted" style={{ fontSize: 13 }}>目录参考合计</span>
              <span style={{ fontSize: 22, fontWeight: 800, color: 'var(--brand-primary)' }}>{formatMoney(totalRef)}</span>
            </div>
            {overCount > 0 && (
              <div className="pc-alert" style={{ marginBottom: 12 }}>
                <WarningFilled /> <span>{overCount} 项超容，保存后方案卡片将标红</span>
              </div>
            )}
            <Button block size="large" icon={<SaveOutlined />} loading={saving} onClick={() => save(false)} style={{ marginBottom: 10 }}>
              保存为版本（草稿）
            </Button>
            <Button block size="large" type="primary" icon={<SendOutlined />} loading={saving} onClick={() => save(true)}>
              保存版本并提交审核
            </Button>
          </div>
        </aside>

        {/* 右：分级模块 */}
        <section className="module-stack">
          {modulesOrdered.map((mod, idx) => {
            const modLines = lines.filter((l) => catalog.find((c) => c.id === l.itemId)?.module === mod.key)
            const modOver = report.moduleSummary[mod.key]?.over || 0
            const catItems = sortCatalogForCourse(catalog, mod.key, course)
            return (
              <div className="surface module-section" key={mod.key}>
                <div className="module-head">
                  <span className="module-icon"><ModuleIcon name={mod.icon} /></span>
                  <div style={{ minWidth: 0 }}>
                    <div className="mh-title">
                      {idx + 1}. {mod.name}
                      <span className="text-faint" style={{ fontSize: 12, fontWeight: 500, marginLeft: 8 }}>{mod.desc}</span>
                    </div>
                    <div className="mh-sub">
                      {courseMeta?.modules.includes(mod.key) ? '本课程分级配置模块' : '通用模块'} · 已选 {modLines.length} 类 / {modLines.reduce((s, l) => s + (Number(l.qty) || 0), 0)} 件
                    </div>
                  </div>
                  <div className="mh-right">
                    {modOver > 0 && <span className="cl-cap over">{modOver} 项超容</span>}
                    {modOver === 0 && modLines.length > 0 && <span className="cl-cap ok">容量正常</span>}
                  </div>
                </div>
                <div className="module-body">
                  {modLines.length === 0 && (
                    <div className="text-faint" style={{ fontSize: 13, padding: '6px 0 2px' }}>
                      尚未选择{mod.name}器材 — 从下方目录添加，或使用左侧课程推荐模板。
                    </div>
                  )}
                  {modLines.map((ln) => {
                    const item = catalog.find((c) => c.id === ln.itemId)
                    if (!item) return null
                    const ir = report.items.find((i) => i.itemId === ln.itemId)
                    const over = ir?.status === 'over'
                    return (
                      <div className={`config-line ${over ? 'is-over' : ''}`} key={ln.itemId}>
                        <div className="cl-info">
                          <div className="cl-name">
                            {item.name}
                            {item.tags?.includes(course) && <span className="ant-tag ant-tag-blue" style={{ marginInlineEnd: 0, fontSize: 11 }}>课程推荐</span>}
                            {over && <span className="cl-cap over"><WarningFilled /> 超容 {ln.qty}/{ir.cap}</span>}
                          </div>
                          <div className="cl-spec">{item.spec} · 目录价 {formatMoney(item.refPrice)}/{item.unit}</div>
                        </div>
                        <div className="cl-qty">
                          <InputNumber
                            min={1} max={999} value={ln.qty} size="small"
                            onChange={(v) => updateLine(ln.itemId, { qty: v ?? 1 })}
                            style={{ width: 92 }}
                            addonBefore="数量"
                          />
                          <span className="text-faint" style={{ fontSize: 12 }}>{item.unit}</span>
                        </div>
                        <Button
                          className="cl-remove" type="text" danger size="small"
                          icon={<DeleteOutlined />}
                          onClick={() => removeLine(ln.itemId)}
                          aria-label={`移除 ${item.name}`}
                        />
                        <div className="cl-meta">
                          <span className="text-faint" style={{ fontSize: 12 }}>摆放位置</span>
                          <Select
                            size="small" style={{ width: 150 }} value={ln.placement}
                            onChange={(v) => updateLine(ln.itemId, { placement: v })}
                            options={PLACEMENTS.map((p) => ({ value: p.key, label: p.name }))}
                          />
                          {ir?.cap != null && (
                            <Tooltip title={ir.reason}>
                              <span className={`cl-cap ${over ? 'over' : ir.qty / ir.cap >= 0.9 ? 'warn' : 'ok'}`}>
                                容量上限 {ir.cap}
                              </span>
                            </Tooltip>
                          )}
                          {ir?.cap == null && <span className="cl-cap unlimited">不占地面容量</span>}
                          <span style={{ marginLeft: 'auto', fontWeight: 800, color: 'var(--brand-primary)', fontSize: 13 }}>
                            小计 {formatMoney((Number(ln.qty) || 0) * item.refPrice)}
                          </span>
                        </div>
                      </div>
                    )
                  })}

                  <div className="catalog-grid">
                    {catItems.map((item) => {
                      const added = usedItemIds.has(item.id)
                      return (
                        <div className="catalog-item" key={item.id}>
                          <span className="ci-glyph"><ModuleIcon name={MODULES.find((m) => m.key === item.module)?.icon} size={17} /></span>
                          <div className="ci-info">
                            <div className="ci-name">{item.name}</div>
                            <div className="ci-spec">{item.spec}</div>
                            <div className="ci-price">{formatMoney(item.refPrice)} / {item.unit}</div>
                          </div>
                          <Tooltip title={added ? '已在上方配置行中，可直接调整数量' : '添加到本模块配置'}>
                            <Button
                              size="small"
                              type={added ? 'default' : 'primary'}
                              icon={added ? <CheckOutlined /> : <PlusOutlined />}
                              disabled={added}
                              onClick={() => addItem(item)}
                            >
                              {added ? '已选' : '添加'}
                            </Button>
                          </Tooltip>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })}

          <div className="sticky-action-bar">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>当前版本 · {lines.length} 类器材 · {lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)} 件</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: overCount ? 'var(--danger)' : 'var(--brand-primary)' }}>
                {overCount > 0 ? `超容 ${overCount} 项 · ` : ''}{formatMoney(totalRef)}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Button size="large" icon={<ReloadOutlined />} onClick={applyPreset}>推荐模板</Button>
              <Button size="large" icon={<SaveOutlined />} loading={saving} onClick={() => save(false)}>存草稿</Button>
              <Button size="large" type="primary" icon={<SendOutlined />} loading={saving} onClick={() => save(true)}>保存并提交</Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

export default function PlanEditor() {
  const { id } = useParams()
  const { plans, catalog, rooms, loading } = useData()
  const navigate = useNavigate()
  if (loading) return <div className="page-loading"><Spin size="large" /><span className="text-muted" style={{ marginLeft: 12 }}>加载方案…</span></div>
  if (id) {
    const plan = plans.find((p) => p.id === id)
    if (!plan) {
      return (
        <div className="empty-wrap surface">
          <p>方案不存在或已被重置。</p>
          <Button type="primary" onClick={() => navigate('/plans')}>返回选型工作台</Button>
        </div>
      )
    }
    return <EditorForm key={plan.id} plan={plan} catalog={catalog} rooms={rooms} />
  }
  return <EditorForm key="new" plan={null} catalog={catalog} rooms={rooms} />
}
