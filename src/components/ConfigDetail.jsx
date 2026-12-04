import { MODULES, PLACEMENT_MAP, formatMoney } from '../data/constants'
import { ModuleIcon } from './Common'

/** 版本配置明细（按模块分组的只读清单） */
export default function ConfigDetail({ version, catalogMap, report }) {
  const cfg = version.config
  const lines = cfg.lines || []
  const orderKeys = MODULES.map((m) => m.key)
  const groups = orderKeys
    .map((key) => ({ mod: MODULES.find((m) => m.key === key), rows: lines.filter((l) => catalogMap[l.itemId]?.module === key) }))
    .filter((g) => g.rows.length > 0)
  // 课程外的模块（如课程顺序未覆盖）兜底
  lines.forEach((l) => {
    const mod = MODULES.find((m) => m.key === catalogMap[l.itemId]?.module)
    if (mod && !groups.some((g) => g.mod.key === mod.key)) groups.push({ mod, rows: [l] })
  })

  const capItem = (itemId) => report?.items?.find((i) => i.itemId === itemId)

  return (
    <div className="module-stack">
      {groups.map((g) => (
        <div className="surface module-section" key={g.mod.key}>
          <div className="module-head">
            <span className="module-icon"><ModuleIcon name={g.mod.icon} /></span>
            <div>
              <div className="mh-title">{g.mod.name}</div>
              <div className="mh-sub">{g.mod.desc}</div>
            </div>
            <div className="mh-right">
              <span className="meta-chip">{g.rows.length} 类 · {g.rows.reduce((s, l) => s + (Number(l.qty) || 0), 0)} 件</span>
            </div>
          </div>
          <div className="module-body" style={{ padding: 0 }}>
            <div className="es-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="es-table" style={{ boxShadow: 'none' }}>
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>序号</th>
                    <th>器材名称 / 规格</th>
                    <th style={{ width: 70 }}>单位</th>
                    <th className="num" style={{ width: 80 }}>数量</th>
                    <th style={{ width: 130 }}>摆放位置</th>
                    <th style={{ width: 110 }}>容量校验</th>
                    <th className="num" style={{ width: 120 }}>目录小计</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((ln, i) => {
                    const item = catalogMap[ln.itemId]
                    if (!item) return null
                    const ir = capItem(ln.itemId)
                    const over = ir?.status === 'over'
                    return (
                      <tr key={ln.itemId} style={over ? { background: 'var(--danger-soft)' } : undefined}>
                        <td>{i + 1}</td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-1)' }}>{item.name}</div>
                          <div className="text-faint" style={{ fontSize: 11.5 }}>{item.spec}</div>
                          {ln.note && <div className="text-faint" style={{ fontSize: 11.5 }}>备注：{ln.note}</div>}
                        </td>
                        <td>{item.unit}</td>
                        <td className="num" style={{ fontWeight: 800 }}>{ln.qty}</td>
                        <td>{PLACEMENT_MAP[ln.placement] || ln.placement || '—'}</td>
                        <td>
                          {ir?.cap == null
                            ? <span className="cl-cap unlimited">不限</span>
                            : <span className={`cl-cap ${over ? 'over' : ir.qty / ir.cap >= 0.9 ? 'warn' : 'ok'}`}>{ln.qty}/{ir.cap}</span>}
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>{formatMoney((Number(ln.qty) || 0) * item.refPrice)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
