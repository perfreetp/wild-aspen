/**
 * 教室容量计算引擎（前端实时版，与 server/capacity.py 规则一致）
 * 输入：room {widthM, depthM, aisleM, areaM2?}、lines [{itemId,qty,placement}]、catalog 数组/映射
 * 输出：报告对象（每项 cap/status/reason + 汇总）
 */

const USABLE_RATIO = 0.85
const FRONT_CLEAR = 0.9
const BACK_CLEAR = 0.6
const WALL_EDGE = 0.4
const LINEAR_EDGE = 0.8

function floorCap(avail, unit, gap) {
  if (unit <= 0) return 0
  return Math.max(0, Math.floor((avail + gap) / (unit + gap)))
}

export function evaluateCapacity(room, lines, catalog) {
  const catMap = Array.isArray(catalog) ? Object.fromEntries(catalog.map((c) => [c.id, c])) : catalog
  const width = Number(room?.widthM) || 0
  const depth = Number(room?.depthM) || 0
  const aisle = Number(room?.aisleM) || 0
  const area = room?.areaM2 ? Number(room.areaM2) : Math.round(width * depth * 100) / 100
  const usableArea = Math.round(area * USABLE_RATIO * 100) / 100
  const headcount = Number(room?.studentCount ?? room?.headcount) || 0

  const items = []
  const overItems = []
  let seatsTotal = 0
  const moduleSummary = {}

  for (const line of lines || []) {
    const item = catMap[line.itemId]
    if (!item) continue
    const qty = Number(line.qty) || 0
    const p = item.profile || {}
    const kind = p.kind || 'none'
    const ww = Number(p.ww) || 0
    const lw = Number(p.lw) || 0
    const gx = Number(p.gx) || 0
    const gy = Number(p.gy) || 0

    let cap = null
    let cols = null
    let rows = null
    let layoutCap = null
    let areaCap = null
    let reason = ''

    if (kind === 'grid') {
      const acrossAvail = width - (p.mainAisle ? aisle : 0)
      cols = floorCap(acrossAvail, ww, gx)
      const depthAvail = depth - Number(p.frontClear ?? FRONT_CLEAR) - Number(p.backClear ?? BACK_CLEAR)
      rows = floorCap(depthAvail, lw, gy)
      layoutCap = cols * rows
      const cellArea = Math.max(ww + gx, 0.01) * Math.max(lw + gy, 0.01)
      areaCap = Math.floor(usableArea / cellArea)
      cap = Math.min(layoutCap, areaCap)
      if (p.hardCap) cap = Math.min(cap, Number(p.hardCap))
      reason = `面宽 ${width}m 扣主通道 ${aisle}m 后可排 ${cols} 列；进深 ${depth}m 扣前后净空后可排 ${rows} 排，阵列上限 ${layoutCap} 件；按可用面积 ${usableArea}㎡ 折算上限 ${areaCap} 件，取最小值 ${cap} 件。`
    } else if (kind === 'wall') {
      const gap = Number(p.wallGap ?? 0.2)
      if (p.wallSide === 'side') {
        cap = floorCap(depth - WALL_EDGE, lw || ww, gap)
        reason = `沿侧墙（进深 ${depth}m）壁挂，按单元宽 ${lw || ww}m 计上限 ${cap} 件。`
      } else {
        cap = floorCap(width - WALL_EDGE, ww, gap)
        reason = `沿前墙（面宽 ${width}m）壁挂，按单元宽 ${ww}m 计上限 ${cap} 件。`
      }
      if (p.hardCap) cap = Math.min(cap, Number(p.hardCap))
    } else if (kind === 'linear') {
      const unitLen = lw || ww
      const gap = gy || gx || 0.3
      cap = floorCap(depth - LINEAR_EDGE, unitLen, gap)
      if (p.hardCap) cap = Math.min(cap, Number(p.hardCap))
      reason = `沿侧墙布置，可用墙长约 ${depth - LINEAR_EDGE}m，单组长度 ${unitLen}m，上限 ${cap} 组。`
    } else {
      reason = '吊装/便携设备，不占地面阵列容量，按教室标准配置即可。'
    }

    const seatsPerUnit = Number(item.seatsPerUnit) || 0
    const seats = qty * seatsPerUnit
    seatsTotal += seats

    const status = cap === null ? 'unlimited' : qty > cap ? 'over' : 'ok'
    if (status === 'over') {
      overItems.push({ itemId: item.id, name: item.name, qty, cap, module: item.module })
    }
    const ms = (moduleSummary[item.module] ||= { lines: 0, over: 0, qty: 0 })
    ms.lines += 1
    ms.qty += qty
    if (status === 'over') ms.over += 1

    items.push({
      itemId: item.id, name: item.name, module: item.module, qty, cap, status,
      cols, rows, layoutCap, areaCap, seatsPerUnit, seats, reason,
    })
  }

  const seatStatus = headcount > 0 && seatsTotal > 0 ? (seatsTotal >= headcount ? 'ok' : 'short') : 'none'

  return {
    areaM2: area, usableAreaM2: usableArea, headcount,
    items, overCount: overItems.length, overItems,
    seat: { headcount, seats: seatsTotal, status: seatStatus },
    moduleSummary: moduleSummary,
  }
}

/** 配置行参考合计（目录价） */
export function refTotal(lines, catalog) {
  const catMap = Array.isArray(catalog) ? Object.fromEntries(catalog.map((c) => [c.id, c])) : catalog
  return (lines || []).reduce((sum, ln) => {
    const c = catMap[ln.itemId]
    return sum + (Number(ln.qty) || 0) * (Number(c?.refPrice) || 0)
  }, 0)
}
