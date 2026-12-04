# -*- coding: utf-8 -*-
"""
教室容量计算引擎（Python 侧镜像实现）

规则与前端 src/utils/capacity.js 完全一致：
- 教室输入：面宽 width_m、进深 depth_m、主通道净宽 aisle_m、面积 area_m2（缺省 = 宽×深）
- 可用面积按 0.85 折算（扣除墙体、固定设施）
- grid 类器材（课桌椅、实验台等阵列布置）：
    面宽方向扣除主通道后按单元宽 + 间距算可排列数 cols
    进深方向扣除前排 0.9m（讲台区）与后排 0.6m 后按单元深 + 行距算排数 rows
    layoutCap = cols * rows；areaCap = floor(可用面积 / 单元网格面积)
    cap = min(layoutCap, areaCap)
- wall 类（壁挂一体机/幕布等）：按前墙宽度计算
- linear 类（沿墙柜/架）：按侧墙进深长度计算
- none 类（吊装/便携设备）：不占地面容量，cap = None（不限）
- 配置数量 qty > cap => status = over（卡片标红）
"""
from math import floor

USABLE_RATIO = 0.85
FRONT_CLEAR = 0.9
BACK_CLEAR = 0.6
WALL_EDGE = 0.4
LINEAR_EDGE = 0.8


def _floor_cap(avail, unit, gap):
    """n 个单元 + (n-1) 个间隙：n*unit + (n-1)*gap <= avail  =>  n <= (avail + gap)/(unit+gap)"""
    if unit <= 0:
        return 0
    return max(0, int(floor((avail + gap) / (unit + gap))))


def evaluate(room, lines, catalog):
    """
    room: dict(widthM, depthM, aisleM, areaM2?)
    lines: list[dict(itemId, qty, placement?)]
    catalog: dict[itemId -> catalog row dict]（profile 为 dict）
    返回报告 dict。
    """
    width = float(room.get("widthM") or 0)
    depth = float(room.get("depthM") or 0)
    aisle = float(room.get("aisleM") or 0)
    area = room.get("areaM2")
    area = float(area) if area else round(width * depth, 2)
    usable_area = round(area * USABLE_RATIO, 2)
    headcount = int(room.get("headcount") or 0)

    item_reports = []
    over_items = []
    seats_total = 0
    module_over = {}

    for line in lines or []:
        item_id = line.get("itemId")
        qty = int(line.get("qty") or 0)
        item = catalog.get(item_id)
        if not item:
            continue
        profile = item.get("profile") or {}
        kind = profile.get("kind", "none")
        cap = None
        cols = rows = area_cap = None
        reason = ""

        ww = float(profile.get("ww") or 0)
        lw = float(profile.get("lw") or 0)
        gx = float(profile.get("gx") or 0)
        gy = float(profile.get("gy") or 0)

        if kind == "grid":
            across_avail = width - (aisle if profile.get("mainAisle") else 0)
            cols = _floor_cap(across_avail, ww, gx)
            depth_avail = depth - float(profile.get("frontClear", FRONT_CLEAR)) - float(
                profile.get("backClear", BACK_CLEAR)
            )
            rows = _floor_cap(depth_avail, lw, gy)
            layout_cap = cols * rows
            cell_area = max(ww + gx, 0.01) * max(lw + gy, 0.01)
            area_cap = int(floor(usable_area / cell_area))
            cap = min(layout_cap, area_cap)
            hard = profile.get("hardCap")
            if hard:
                cap = min(cap, int(hard))
            reason = (
                f"面宽 {width:g}m 扣主通道 {aisle:g}m 后可排 {cols} 列；"
                f"进深 {depth:g}m 扣前后净空后可排 {rows} 排，阵列上限 {layout_cap} 件；"
                f"按可用面积 {usable_area:g}㎡ 折算上限 {area_cap} 件，取最小值 {cap} 件。"
            )
        elif kind == "wall":
            gap = float(profile.get("wallGap", 0.2))
            if profile.get("wallSide", "front") == "side":
                cap = _floor_cap(depth - WALL_EDGE, lw or ww, gap)
                reason = f"沿侧墙（进深 {depth:g}m）壁挂，按单元宽 {lw or ww:g}m 计上限 {cap} 件。"
            else:
                cap = _floor_cap(width - WALL_EDGE, ww, gap)
                reason = f"沿前墙（面宽 {width:g}m）壁挂，按单元宽 {ww:g}m 计上限 {cap} 件。"
            hard = profile.get("hardCap")
            if hard:
                cap = min(cap, int(hard))
        elif kind == "linear":
            unit_len = lw or ww
            gap = gy or gx or 0.3
            cap = _floor_cap(depth - LINEAR_EDGE, unit_len, gap)
            hard = profile.get("hardCap")
            if hard:
                cap = min(cap, int(hard))
            reason = f"沿侧墙布置，可用墙长约 {depth - LINEAR_EDGE:g}m，单组长度 {unit_len:g}m，上限 {cap} 组。"
        else:
            reason = "吊装/便携设备，不占地面阵列容量，按教室标准配置即可。"

        seats_per = int(item.get("seatsPerUnit") or 0)
        seats = qty * seats_per
        seats_total += seats

        status = "unlimited" if cap is None else ("over" if qty > cap else "ok")
        if status == "over":
            over_items.append(
                {"itemId": item_id, "name": item["name"], "qty": qty, "cap": cap,
                 "module": item["module"]}
            )
            module_over[item["module"]] = module_over.get(item["module"], 0) + 1

        item_reports.append(
            {
                "itemId": item_id,
                "name": item["name"],
                "module": item["module"],
                "qty": qty,
                "cap": cap,
                "status": status,
                "cols": cols,
                "rows": rows,
                "layoutCap": (cols * rows) if cols is not None and rows is not None else None,
                "areaCap": area_cap,
                "seatsPerUnit": seats_per,
                "seats": seats,
                "reason": reason,
            }
        )

    seat_status = "none"
    if headcount > 0 and seats_total > 0:
        seat_status = "ok" if seats_total >= headcount else "short"

    module_summary = {}
    for r in item_reports:
        m = r["module"]
        s = module_summary.setdefault(m, {"lines": 0, "over": 0, "qty": 0})
        s["lines"] += 1
        s["qty"] += r["qty"]
        if r["status"] == "over":
            s["over"] += 1

    return {
        "areaM2": area,
        "usableAreaM2": usable_area,
        "headcount": headcount,
        "items": item_reports,
        "overCount": len(over_items),
        "overItems": over_items,
        "seat": {"headcount": headcount, "seats": seats_total, "status": seat_status},
        "moduleSummary": module_summary,
    }
