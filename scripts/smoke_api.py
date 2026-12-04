# -*- coding: utf-8 -*-
"""本地接口冒烟测试：健康检查 / 引导数据 / 建方案 / 版本 / 报价 / 审核 / CSV / 重置。
用法：python scripts/smoke_api.py （要求 server 已在 127.0.0.1:8787 运行）
"""
import json
import urllib.request
import urllib.error

BASE = "http://127.0.0.1:8787/api"
PASS, FAIL = 0, 0


def call(method, path, body=None, raw=False):
    url = BASE + path
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            content = r.read()
            if raw:
                return r.status, content
            return r.status, json.loads(content.decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  PASS  {name} {extra}")
    else:
        FAIL += 1
        print(f"  FAIL  {name} {extra}")


print("== 1. health ==")
st, res = call("GET", "/health")
check("health ok", st == 200 and res.get("ok"), str(res)[:80])

print("== 2. bootstrap 种子数据 ==")
st, res = call("GET", "/bootstrap")
state = res["state"]
check("5 users", len(state["users"]) == 5, f"users={len(state['users'])}")
check("26 catalog", len(state["catalog"]) == 26, f"catalog={len(state['catalog'])}")
check("4 plans", len(state["plans"]) == 4, f"plans={len(state['plans'])}")
p3 = next(p for p in state["plans"] if p["id"] == "pl-2026-003")
v3 = p3["versions"][0]
check("P3 超容被引擎识别", v3["capacity"]["overCount"] == 1 and v3["capacity"]["overItems"][0]["cap"] == 36,
      str([(i["name"], i["qty"], i["cap"]) for i in v3["capacity"]["items"] if i["status"] == "over"]))
p1v2 = next(v for p in state["plans"] for v in p["versions"] if v["id"] == "pv-001-v2")
check("P1v2 已通过且 3 报价", p1v2["status"] == "approved" and len(p1v2["quotes"]) == 3 and p1v2["chosenQuoteId"] == "q-p1v2-s1")

print("== 3. CSV 导出 ==")
st, content = call("GET", "/plans/pl-2026-001/export.csv?versionId=pv-001-v2", raw=True)
text = content.decode("utf-8-sig")
check("CSV 200 且含清单标题", st == 200 and "教具选型与教室配置清单" in text, f"bytes={len(content)}")
check("CSV 含选定供应商", "华东教具供应有限公司" in text)
check("CSV 含合计", "合计" in text and "34350" in text)

print("== 4. 组长新建方案（含超容行，先存草稿） ==")
payload = {
    "title": "冒烟测试·临时教室方案",
    "authorId": "u_leader",
    "room": {"roomId": None, "name": "冒烟教室", "type": "standard", "widthM": 6.0, "depthM": 5.0, "aisleM": 1.0, "areaM2": 30.0},
    "course": "math", "grade": "三年级", "gradeBand": "g3-4", "studentCount": 30,
    "lines": [
        {"itemId": "cat_desk_single", "qty": 40, "placement": "center"},  # 小房间必超
        {"itemId": "cat_media_board", "qty": 1, "placement": "front_wall"},
    ],
    "note": "smoke", "submit": False,
}
st, res = call("POST", "/plans", payload)
check("create plan ok", st == 200 and res.get("ok"), str(res)[:120])
new_pid = res.get("id")
new_plan = res["state"]["plans"][0] if res.get("state") else None
new_vid = new_plan["currentVersionId"] if new_plan else None
if new_plan:
    nv = next(v for v in new_plan["versions"] if v["id"] == new_vid)
    check("新方案首版草稿且超容", nv["status"] == "draft" and nv["capacity"]["overCount"] == 1,
          str([(i["name"], i["qty"], i["cap"]) for i in nv["capacity"]["items"] if i["status"] == "over"]))

print("== 5. 提交草稿 ==")
st, res = call("POST", f"/versions/{new_vid}/submit", {})
check("submit ok", st == 200 and res.get("ok"), str(res)[:120])

print("== 6. 供应商 s3 逐项报价（新方案） ==")
items = [
    {"itemId": "cat_desk_single", "unitPrice": 300},
    {"itemId": "cat_media_board", "unitPrice": 18000},
]
st, res = call("POST", f"/versions/{new_vid}/quotes", {
    "supplierId": "s3", "items": items, "deliveryDays": 14, "warrantyMonths": 36,
    "remark": "冒烟报价", "status": "submitted",
})
check("quote ok", st == 200 and res.get("ok"), str(res)[:160])
if not res.get("state"):
    print("  中止：报价未返回状态")
    print(f"\n结果：{PASS} 通过 / {FAIL} 失败")
    raise SystemExit(1)
qp = next(p for p in res["state"]["plans"] if p["id"] == new_pid)
qv = qp["versions"][0]
q = qv["quotes"][0]
check("报价合计 = 40*300+1*18000 = 30000", q["totalAmount"] == 30000.0, f"total={q['totalAmount']}")

print("== 7. 总务主任审核通过并选定 s3 ==")
st, res = call("POST", f"/versions/{new_vid}/review", {
    "directorId": "u_director", "decision": "approved", "quoteId": q["id"], "comment": "冒烟审核通过",
})
check("review approved ok", st == 200 and res.get("ok"), str(res)[:160])
rp = next(p for p in res["state"]["plans"] if p["id"] == new_pid)
rv = rp["versions"][0]
check("版本 approved 且挂意见", rv["status"] == "approved" and rv["chosenQuoteId"] == q["id"] and len(rv["comments"]) >= 1)

print("== 8. 退回校验：P3 草稿不可报价；审核缺意见报错 ==")
st, res = call("POST", "/versions/pv-003-v1/quotes", {"supplierId": "s1", "items": [], "status": "submitted"})
check("草稿版本报价被拒", st == 400 and not res.get("ok"), str(res)[:100])
st, res = call("POST", "/versions/pv-002-v1/review", {"directorId": "u_director", "decision": "rejected", "comment": ""})
check("退回无意见被拒", st == 400 and not res.get("ok"), str(res)[:100])

print("== 9. 重置演示数据 ==")
st, res = call("POST", "/admin/reset", {})
check("reset ok", st == 200 and res.get("ok") and len(res["state"]["plans"]) == 4)

print(f"\n结果：{PASS} 通过 / {FAIL} 失败")
raise SystemExit(1 if FAIL else 0)
