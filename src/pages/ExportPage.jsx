import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Alert } from 'antd'
import { ArrowLeftOutlined, DownloadOutlined, PrinterOutlined, ExportOutlined } from '@ant-design/icons'
import { useData } from '../store/AppDataContext'
import { useTheme } from '../theme/ThemeContext'
import { PageLoading, EmptyState } from '../components/Common'
import { MODULES, COURSE_MAP, PLACEMENT_MAP, VERSION_STATUS, formatDate, formatMoney } from '../data/constants'

function todayLocal() {
  const d = new Date()
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export default function ExportPage() {
  const { id, versionId } = useParams()
  const navigate = useNavigate()
  const { getPlan, userById, catalogMap, users, loading } = useData()
  const { brand } = useTheme()
  const plan = getPlan(id)
  const version = plan?.versions.find((v) => v.id === versionId) || plan?.currentVersionId && plan.versions.find((v) => v.id === plan.currentVersionId)

  const model = useMemo(() => {
    if (!plan || !version) return null
    const cfg = version.config
    const chosen = version.chosenQuoteId ? version.quotes.find((q) => q.id === version.chosenQuoteId) : null
    const supplier = chosen ? users.find((u) => u.supplierId === chosen.supplierId) : null
    const priceOf = (itemId) => {
      if (chosen) return chosen.items.find((i) => i.itemId === itemId)?.unitPrice ?? catalogMap[itemId]?.refPrice ?? 0
      return catalogMap[itemId]?.refPrice ?? 0
    }
    const groups = MODULES.map((m) => {
      const rows = cfg.lines.filter((l) => catalogMap[l.itemId]?.module === m.key).map((ln) => {
        const item = catalogMap[ln.itemId]
        const price = priceOf(ln.itemId)
        return { line: ln, item, price, subtotal: price * (Number(ln.qty) || 0) }
      })
      const subtotal = rows.reduce((s, r) => s + r.subtotal, 0)
      return { mod: m, rows, subtotal }
    }).filter((g) => g.rows.length)
    const total = groups.reduce((s, g) => s + g.subtotal, 0)
    const leader = userById(plan.ownerId)
    const director = users.find((u) => u.role === 'director')
    return { cfg, chosen, supplier, groups, total, leader, director }
  }, [plan, version, catalogMap, users, userById])

  if (loading) return <PageLoading />
  if (!plan || !version || !model) {
    return <EmptyState title="清单不存在" action={<Button type="primary" onClick={() => navigate('/plans')}>返回选型工作台</Button>} />
  }

  const { cfg, chosen, supplier, groups, total, leader, director } = model
  const approved = version.status === 'approved'

  const exportCsv = () => {
    const rows = [
      ['教具选型与教室配置清单'],
      ['学校', brand.school, '方案编号', plan.code, '方案标题', plan.title],
      ['教室', cfg.room.name, '课程', plan.course, '年级', plan.grade, '人数', plan.studentCount],
      ['尺寸(m)', `${cfg.room.widthM}×${cfg.room.depthM}`, '通道(m)', cfg.room.aisleM, '面积(㎡)', cfg.room.areaM2],
      ['版本', `v${version.versionNo}`, '状态', VERSION_STATUS[version.status].label,
        '供应商', supplier?.org || '目录参考价', '交期(天)', chosen?.deliveryDays || '', '质保(月)', chosen?.warrantyMonths || ''],
      ['导出日期', todayLocal()],
      [],
      ['序号', '模块', '器材编号', '器材名称', '规格', '单位', '数量', '摆放位置', '单价(元)', '小计(元)'],
    ]
    let idx = 0
    groups.forEach((g) => {
      g.rows.forEach((r) => {
        idx += 1
        rows.push([
          idx, g.mod.name, r.item?.sku || '', r.item?.name || r.line.itemId, r.item?.spec || '',
          r.item?.unit || '', r.line.qty, PLACEMENT_MAP[r.line.placement] || r.line.placement || '',
          r.price.toFixed(2), r.subtotal.toFixed(2),
        ])
      })
      rows.push(['', `${g.mod.name}小计`, '', '', '', '', '', '', '', g.subtotal.toFixed(2)])
    })
    rows.push(['', '合计', '', '', '', '', '', '', '', total.toFixed(2)])
    if (version.reviewComment) rows.push(['审核意见', version.reviewComment])
    const csv = '﻿' + rows.map((r) => r.map((c) => {
      const s = String(c ?? '')
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${plan.title}-配置清单-v${version.versionNo}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  return (
    <div>
      <div className="export-toolbar no-print">
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/plans/${plan.id}`)}>返回方案</Button>
        <div style={{ flex: 1 }} />
        {!approved && (
          <Alert
            type="warning" showIcon style={{ padding: '4px 12px' }}
            message={`该版本状态为「${VERSION_STATUS[version.status].label}」，当前清单按目录参考价预览；审核通过后将显示定标报价。`}
          />
        )}
        <Button type="primary" icon={<DownloadOutlined />} onClick={exportCsv}>导出 CSV 清单</Button>
        <Button icon={<PrinterOutlined />} onClick={() => window.print()}>打印 / 另存 PDF</Button>
      </div>

      <div className="export-sheet">
        <div className="es-school">
          <div className="es-brand">{brand.school}</div>
          <div className="es-en">{brand.schoolEn}</div>
        </div>
        <h1>教室教具配置清单</h1>
        <div className="es-no">
          清单编号：{plan.code}-V{version.versionNo} · 生成日期：{formatDate(todayLocal())}
          {approved && <Tag-like>（已审核通过 · 正式归档）</Tag-like>}
        </div>

        <div className="es-meta-grid">
          <div className="esm-item"><span className="esm-k">方案名称</span><span className="esm-v">{plan.title}</span></div>
          <div className="esm-item"><span className="esm-k">方案编号</span><span className="esm-v">{plan.code}</span></div>
          <div className="esm-item"><span className="esm-k">教室</span><span className="esm-v">{cfg.room.name}</span></div>
          <div className="esm-item"><span className="esm-k">教室类型</span><span className="esm-v">{({ standard: '普通教室', lab: '实验室', multimedia: '多媒体教室' })[cfg.room.type] || cfg.room.type}</span></div>
          <div className="esm-item"><span className="esm-k">课程 / 年级</span><span className="esm-v">{COURSE_MAP[plan.course]?.name || plan.course} · {plan.grade}</span></div>
          <div className="esm-item"><span className="esm-k">计划人数</span><span className="esm-v">{plan.studentCount} 人</span></div>
          <div className="esm-item"><span className="esm-k">面宽 × 进深</span><span className="esm-v">{cfg.room.widthM} m × {cfg.room.depthM} m（{cfg.room.areaM2} ㎡）</span></div>
          <div className="esm-item"><span className="esm-k">主通道宽度</span><span className="esm-v">{cfg.room.aisleM} m</span></div>
          <div className="esm-item"><span className="esm-k">版本状态</span><span className="esm-v">{VERSION_STATUS[version.status].label}（v{version.versionNo}）</span></div>
          <div className="esm-item"><span className="esm-k">价格依据</span><span className="esm-v">{chosen ? `定标报价 · ${supplier?.org || ''}` : '器材目录参考价（未定标）'}</span></div>
          {chosen && (
            <>
              <div className="esm-item"><span className="esm-k">交付周期</span><span className="esm-v">{chosen.deliveryDays} 天</span></div>
              <div className="esm-item"><span className="esm-k">质保</span><span className="esm-v">{chosen.warrantyMonths} 个月</span></div>
            </>
          )}
        </div>

        <div className="es-table-wrap">
          <table className="es-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}>序号</th>
                <th style={{ width: 120 }}>模块</th>
                <th>器材名称及规格</th>
                <th style={{ width: 56 }}>单位</th>
                <th className="num" style={{ width: 60 }}>数量</th>
                <th style={{ width: 110 }}>摆放位置</th>
                <th className="num" style={{ width: 90 }}>单价(元)</th>
                <th className="num" style={{ width: 100 }}>小计(元)</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <GroupRows key={g.mod.key} g={g} />
              ))}
              <tr className="es-total-row">
                <td colSpan={7} style={{ textAlign: 'right' }}>合计金额（人民币）</td>
                <td className="num">{formatMoney(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {version.reviewComment && (
          <div className="es-opinion">
            <div className="eo-title">审核意见（总务主任 · {formatDate(version.decidedAt || version.createdAt)}）</div>
            {version.reviewComment}
          </div>
        )}

        <div className="es-sign">
          <div className="es-sign-item">教研组长（编制）：{leader?.name || '林岚'}</div>
          <div className="es-sign-item">总务主任（审核）：{director?.name || '周正'}</div>
          <div className="es-sign-item">供应商（报价/供货）：{supplier?.org || '　'}</div>
        </div>

        <div className="es-foot-note">
          本清单由「教具智配 · 教室选型与配置平台」依据方案版本自动生成 · 容量测算基于教室面积与通道宽度 · 打印时请选择 A4 横向
        </div>
      </div>
    </div>
  )
}

function GroupRows({ g }) {
  return (
    <>
      <tr className="module-row">
        <td colSpan={8}>{g.mod.name}配置（小计 {formatMoney(g.subtotal)}）</td>
      </tr>
      {g.rows.map((r, i) => (
        <tr key={r.line.itemId}>
          <td>{i + 1}</td>
          <td>{g.mod.name}</td>
          <td>
            <b>{r.item?.name || r.line.itemId}</b>
            <div style={{ fontWeight: 400, color: '#6b7280', fontSize: 11.5 }}>{r.item?.sku} · {r.item?.spec}</div>
          </td>
          <td>{r.item?.unit}</td>
          <td className="num">{r.line.qty}</td>
          <td>{PLACEMENT_MAP[r.line.placement] || r.line.placement || '—'}</td>
          <td className="num">{r.price.toFixed(2)}</td>
          <td className="num">{r.subtotal.toFixed(2)}</td>
        </tr>
      ))}
    </>
  )
}

function TagLike({ children }) {
  return <span style={{ color: '#16A34A', fontWeight: 700, marginLeft: 6 }}>{children}</span>
}
