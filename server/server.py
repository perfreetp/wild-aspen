# -*- coding: utf-8 -*-
"""
教具智配 · 本地模拟接口服务（Python 标准库 + SQLite）

启动：python server/server.py            （默认 127.0.0.1:8787，首次自动建库播种）
      python server/server.py --reset     （清空并重建演示数据后启动）
开发模式：npm run dev:all 会同时启动本服务与 Vite(5173)，/api 由 Vite 代理。
生产模式：npm run build 后，本服务直接托管 dist/，访问 http://127.0.0.1:8787
"""
import csv
import io
import json
import re
import sys
import threading
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, str(Path(__file__).parent))

import db  # noqa: E402
from capacity import evaluate  # noqa: E402

HOST = "127.0.0.1"
PORT = 8787
ROOT = Path(__file__).parent.parent
DIST = ROOT / "dist"

MODULE_LABELS = {
    "desk": "桌椅", "media": "多媒体", "lab": "实验台/实训",
    "storage": "收纳柜", "safety": "安全防护",
}
PLACEMENT_LABELS = {
    "front": "教室前部", "front_wall": "前墙", "back_wall": "后墙",
    "center": "教室中部阵列", "lab_center": "实验区阵列", "side_wall": "侧墙",
    "window": "靠窗一侧", "door": "门口", "ceiling": "吊顶", "desk": "工位",
    "wall": "墙面",
}
STATUS_LABELS = {"draft": "草稿", "submitted": "待审核", "approved": "已通过", "rejected": "已退回"}


def now_iso():
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def new_id(prefix):
    return f"{prefix}-{datetime.now().strftime('%Y%m%d%H%M%S')}-{len(prefix) and __import__('uuid').uuid4().hex[:6]}"


# ---------------------------------------------------------------------------
# 状态聚合
# ---------------------------------------------------------------------------

def _catalog_map(conn):
    rows = conn.execute("SELECT * FROM catalog").fetchall()
    out = {}
    for r in rows:
        out[r["id"]] = {
            "id": r["id"], "sku": r["sku"], "name": r["name"], "module": r["module"],
            "spec": r["spec"], "unit": r["unit"], "refPrice": r["ref_price"],
            "seatsPerUnit": r["seats_per_unit"], "profile": json.loads(r["profile"]),
            "tags": json.loads(r["tags"]), "sort": r["sort"],
        }
    return out


def build_state(conn):
    users = [{
        "id": r["id"], "name": r["name"], "role": r["role"], "title": r["title"],
        "org": r["org"], "supplierId": r["supplier_id"], "color": r["color"], "sort": r["sort"],
    } for r in conn.execute("SELECT * FROM users ORDER BY sort").fetchall()]
    rooms = []
    for r in conn.execute("SELECT * FROM rooms ORDER BY id").fetchall():
        rooms.append({
            "id": r["id"], "name": r["name"], "type": r["type"], "location": r["location"],
            "widthM": r["width_m"], "depthM": r["depth_m"], "aisleM": r["aisle_m"],
            "areaM2": r["area_m2"], "grade": r["grade"], "studentCount": r["student_count"],
        })
    catalog = list(_catalog_map(conn).values())

    plans = []
    for p in conn.execute("SELECT * FROM plans ORDER BY created_at DESC").fetchall():
        versions = []
        for v in conn.execute("SELECT * FROM versions WHERE plan_id=? ORDER BY version_no", (p["id"],)).fetchall():
            quotes = []
            for q in conn.execute("SELECT * FROM quotes WHERE version_id=? ORDER BY created_at", (v["id"],)).fetchall():
                quotes.append({
                    "id": q["id"], "versionId": q["version_id"], "supplierId": q["supplier_id"],
                    "status": q["status"], "items": json.loads(q["items"]),
                    "deliveryDays": q["delivery_days"], "warrantyMonths": q["warranty_months"],
                    "remark": q["remark"], "totalAmount": q["total_amount"],
                    "createdAt": q["created_at"], "updatedAt": q["updated_at"],
                })
            comments = [{
                "id": c["id"], "versionId": c["version_id"], "authorId": c["author_id"],
                "kind": c["kind"], "content": c["content"], "createdAt": c["created_at"],
            } for c in conn.execute("SELECT * FROM comments WHERE version_id=? ORDER BY created_at", (v["id"],))]
            versions.append({
                "id": v["id"], "planId": v["plan_id"], "versionNo": v["version_no"],
                "note": v["note"], "status": v["status"],
                "config": json.loads(v["config"]),
                "capacity": json.loads(v["capacity"]) if v["capacity"] else None,
                "authorId": v["author_id"], "createdAt": v["created_at"],
                "submittedAt": v["submitted_at"], "decidedAt": v["decided_at"],
                "chosenQuoteId": v["chosen_quote_id"], "reviewComment": v["review_comment"],
                "quotes": quotes, "comments": comments,
            })
        plans.append({
            "id": p["id"], "code": p["code"], "title": p["title"], "roomId": p["room_id"],
            "ownerId": p["owner_id"], "course": p["course"], "grade": p["grade"],
            "gradeBand": p["grade_band"], "studentCount": p["student_count"],
            "roomSnapshot": json.loads(p["room_snapshot"]),
            "currentVersionId": p["current_version_id"], "status": p["status"],
            "createdAt": p["created_at"], "updatedAt": p["updated_at"], "versions": versions,
        })
    return {"users": users, "rooms": rooms, "catalog": catalog, "plans": plans,
            "serverTime": now_iso()}


# ---------------------------------------------------------------------------
# 业务写操作
# ---------------------------------------------------------------------------

def _load_plan(conn, plan_id):
    return conn.execute("SELECT * FROM plans WHERE id=?", (plan_id,)).fetchone()


def _load_version(conn, vid):
    return conn.execute("SELECT * FROM versions WHERE id=?", (vid,)).fetchone()


def _make_version(conn, plan_row, payload, version_no, status):
    """从编辑器载荷构建版本记录，返回 version id。"""
    cfg = {
        "room": payload["room"],
        "course": payload.get("course"),
        "grade": payload.get("grade"),
        "gradeBand": payload.get("gradeBand"),
        "studentCount": int(payload.get("studentCount") or 0),
        "lines": payload.get("lines") or [],
    }
    catalog = _catalog_map(conn)
    report = evaluate(cfg["room"], cfg["lines"], catalog)
    vid = payload.get("versionId") or new_id("pv")
    ts = now_iso()
    conn.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,"
        "submitted_at,decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (vid, plan_row["id"], version_no, payload.get("note") or "", status, j(cfg), j(report),
         payload.get("authorId") or plan_row["owner_id"], ts, ts if status == "submitted" else None,
         None, None, None),
    )
    conn.execute(
        "UPDATE plans SET current_version_id=?, status=?, course=?, grade=?, grade_band=?, student_count=?, "
        "room_snapshot=?, updated_at=? WHERE id=?",
        (vid, status, cfg["course"], cfg["grade"], cfg["gradeBand"], cfg["studentCount"],
         j(cfg["room"]), ts, plan_row["id"]),
    )
    return vid


def j(obj):
    return json.dumps(obj, ensure_ascii=False)


def handle_create_plan(conn, body):
    ts = now_iso()
    pid = new_id("pl")
    submit = bool(body.get("submit"))
    status = "submitted" if submit else "draft"
    room = body["room"]
    conn.execute(
        "INSERT INTO plans(id,code,title,room_id,owner_id,course,grade,grade_band,student_count,room_snapshot,"
        "current_version_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (pid, body.get("code") or f"FA-{datetime.now().strftime('%Y%m%d')}-{pid[-6:]}",
         body.get("title") or "未命名配置方案", room.get("roomId"), body.get("authorId") or "u_leader",
         body.get("course"), body.get("grade"), body.get("gradeBand"),
         int(body.get("studentCount") or 0), j(room), None, status, ts, ts),
    )
    plan_row = _load_plan(conn, pid)
    _make_version(conn, plan_row, body, 1, status)
    conn.commit()
    return pid


def handle_add_version(conn, plan_id, body):
    plan_row = _load_plan(conn, plan_id)
    if not plan_row:
        return None, "方案不存在"
    max_no = conn.execute("SELECT COALESCE(MAX(version_no),0) AS n FROM versions WHERE plan_id=?", (plan_id,)).fetchone()["n"]
    status = "submitted" if body.get("submit") else "draft"
    vid = _make_version(conn, plan_row, body, max_no + 1, status)
    conn.commit()
    return vid, None


def handle_submit_version(conn, vid):
    v = _load_version(conn, vid)
    if not v:
        return False, "版本不存在"
    if v["status"] != "draft":
        return False, "仅草稿版本可提交"
    ts = now_iso()
    conn.execute("UPDATE versions SET status='submitted', submitted_at=? WHERE id=?", (ts, vid))
    conn.execute("UPDATE plans SET status='submitted', updated_at=? WHERE id=?", (ts, v["plan_id"]))
    conn.commit()
    return True, None


def handle_delete_version(conn, vid):
    v = _load_version(conn, vid)
    if not v:
        return False, "版本不存在"
    if v["status"] != "draft":
        return False, "仅草稿版本可删除"
    conn.execute("DELETE FROM comments WHERE version_id=?", (vid,))
    conn.execute("DELETE FROM quotes WHERE version_id=?", (vid,))
    conn.execute("DELETE FROM versions WHERE id=?", (vid,))
    plan_id = v["plan_id"]
    latest = conn.execute("SELECT * FROM versions WHERE plan_id=? ORDER BY version_no DESC LIMIT 1", (plan_id,)).fetchone()
    if latest:
        conn.execute("UPDATE plans SET current_version_id=?, status=?, updated_at=? WHERE id=?",
                     (latest["id"], latest["status"], now_iso(), plan_id))
    else:
        conn.execute("DELETE FROM plans WHERE id=?", (plan_id,))
    conn.commit()
    return True, None


def handle_quote(conn, vid, body):
    v = _load_version(conn, vid)
    if not v:
        return None, "版本不存在"
    if v["status"] not in ("submitted",):
        return None, "该版本当前不在报价阶段"
    supplier_id = body.get("supplierId")
    if not supplier_id:
        return None, "缺少供应商身份"
    cfg = json.loads(v["config"])
    items = body.get("items") or []
    price_map = {i["itemId"]: float(i.get("unitPrice") or 0) for i in items}
    total = round(sum(int(ln["qty"]) * price_map.get(ln["itemId"], 0) for ln in cfg["lines"]), 2)
    ts = now_iso()
    existing = conn.execute("SELECT id FROM quotes WHERE version_id=? AND supplier_id=?", (vid, supplier_id)).fetchone()
    qstatus = body.get("status") or "submitted"
    if existing:
        qid = existing["id"]
        conn.execute(
            "UPDATE quotes SET status=?, items=?, delivery_days=?, warranty_months=?, remark=?, total_amount=?, updated_at=? "
            "WHERE id=?",
            (qstatus, j(items), int(body.get("deliveryDays") or 0), int(body.get("warrantyMonths") or 0),
             body.get("remark") or "", total, ts, qid),
        )
    else:
        qid = new_id("q")
        conn.execute(
            "INSERT INTO quotes(id,version_id,supplier_id,status,items,delivery_days,warranty_months,remark,"
            "total_amount,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (qid, vid, supplier_id, qstatus, j(items), int(body.get("deliveryDays") or 0),
             int(body.get("warrantyMonths") or 0), body.get("remark") or "", total, ts, ts),
        )
    conn.execute("UPDATE plans SET updated_at=? WHERE id=(SELECT plan_id FROM versions WHERE id=?)", (ts, vid))
    conn.commit()
    return qid, None


def handle_comment(conn, vid, body):
    v = _load_version(conn, vid)
    if not v:
        return None, "版本不存在"
    cid = new_id("cm")
    ts = now_iso()
    conn.execute("INSERT INTO comments(id,version_id,author_id,kind,content,created_at) VALUES(?,?,?,?,?,?)",
                 (cid, vid, body.get("authorId") or "u_director", body.get("kind") or "note",
                  body.get("content") or "", ts))
    conn.commit()
    return cid, None


def handle_review(conn, vid, body):
    v = _load_version(conn, vid)
    if not v:
        return False, "版本不存在"
    decision = body.get("decision")
    if decision not in ("approved", "rejected"):
        return False, "审核决定无效"
    ts = now_iso()
    comment = (body.get("comment") or "").strip()
    if decision == "approved":
        quote_id = body.get("quoteId")
        q = conn.execute("SELECT * FROM quotes WHERE id=? AND version_id=?", (quote_id, vid)).fetchone()
        if not q:
            return False, "请选择一家供应商报价"
        if not comment:
            comment = f"同意按{q['supplier_id']}的报价通过本方案。"
        conn.execute(
            "UPDATE versions SET status='approved', decided_at=?, chosen_quote_id=?, review_comment=? WHERE id=?",
            (ts, quote_id, comment, vid),
        )
        kind = "approve"
    else:
        if not comment:
            return False, "退回时必须填写审核意见"
        conn.execute(
            "UPDATE versions SET status='rejected', decided_at=?, chosen_quote_id=NULL, review_comment=? WHERE id=?",
            (ts, comment, vid),
        )
        kind = "reject"
    cid = new_id("cm")
    conn.execute("INSERT INTO comments(id,version_id,author_id,kind,content,created_at) VALUES(?,?,?,?,?,?)",
                 (cid, vid, body.get("directorId") or "u_director", kind, comment, ts))
    conn.execute("UPDATE plans SET status=?, updated_at=? WHERE id=?",
                 (decision, ts, v["plan_id"]))
    conn.commit()
    return True, None


def build_export_csv(conn, plan_id, version_id=None):
    plan = _load_plan(conn, plan_id)
    if not plan:
        return None
    if version_id:
        v = _load_version(conn, version_id)
        if not v or v["plan_id"] != plan_id:
            v = conn.execute("SELECT * FROM versions WHERE plan_id=? ORDER BY version_no DESC LIMIT 1", (plan_id,)).fetchone()
    else:
        v = conn.execute("SELECT * FROM versions WHERE id=?", (plan["current_version_id"],)).fetchone()
    cfg = json.loads(v["config"])
    catalog = _catalog_map(conn)
    chosen = None
    if v["chosen_quote_id"]:
        chosen = conn.execute("SELECT * FROM quotes WHERE id=?", (v["chosen_quote_id"],)).fetchone()
    price_map = {}
    supplier_name = ""
    delivery = warranty = ""
    if chosen:
        qitems = json.loads(chosen["items"])
        price_map = {i["itemId"]: i["unitPrice"] for i in qitems}
        u = conn.execute("SELECT * FROM users WHERE supplier_id=?", (chosen["supplier_id"],)).fetchone()
        supplier_name = u["org"] if u else chosen["supplier_id"]
        delivery = f"{chosen['delivery_days']} 天"
        warranty = f"{chosen['warranty_months']} 个月"
    else:
        for cid_, c in catalog.items():
            price_map[cid_] = c["refPrice"]

    buf = io.StringIO()
    buf.write("﻿")
    w = csv.writer(buf)
    w.writerow(["教具选型与教室配置清单"])
    w.writerow(["方案编号", plan["code"], "方案标题", plan["title"]])
    w.writerow(["教室", cfg["room"].get("name"), "教室类型",
                {"standard": "普通教室", "lab": "实验室", "multimedia": "多媒体教室"}.get(cfg["room"].get("type"), cfg["room"].get("type"))])
    w.writerow(["课程", cfg.get("course"), "年级", cfg.get("grade"), "计划人数", cfg.get("studentCount")])
    w.writerow(["教室尺寸", f"{cfg['room'].get('widthM')}m × {cfg['room'].get('depthM')}m",
                "主通道宽度", f"{cfg['room'].get('aisleM')}m", "面积", f"{cfg['room'].get('areaM2')}㎡"])
    w.writerow(["版本", f"v{v['version_no']}", "版本状态", STATUS_LABELS.get(v["status"], v["status"]),
                "选定供应商", supplier_name or "（尚未定标，按目录参考价）", "交期", delivery, "质保", warranty])
    w.writerow(["导出时间", now_iso()])
    w.writerow([])
    w.writerow(["序号", "模块", "器材编号", "器材名称", "规格说明", "单位", "数量", "摆放位置", "单价(元)", "小计(元)"])
    total = 0.0
    idx = 0
    for ln in cfg["lines"]:
        c = catalog.get(ln["itemId"], {})
        idx += 1
        price = float(price_map.get(ln["itemId"], c.get("refPrice", 0)))
        subtotal = round(price * int(ln["qty"]), 2)
        total += subtotal
        w.writerow([idx, MODULE_LABELS.get(c.get("module"), c.get("module", "")), c.get("sku", ""),
                    c.get("name", ln["itemId"]), c.get("spec", ""), c.get("unit", ""),
                    ln["qty"], PLACEMENT_LABELS.get(ln.get("placement"), ln.get("placement", "")),
                    f"{price:.2f}", f"{subtotal:.2f}"])
    w.writerow([])
    w.writerow(["合计（元）", f"{total:.2f}"])
    if v["review_comment"]:
        w.writerow(["审核意见", v["review_comment"]])
    return buf.getvalue(), plan["title"], f"v{v['version_no']}"


# ---------------------------------------------------------------------------
# HTTP Handler
# ---------------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version = "EduFitMock/1.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("[%s] %s\n" % (datetime.now().strftime("%H:%M:%S"), fmt % args))

    # ---- 基础响应 ----
    def _json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-User-Id")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
        self.end_headers()
        self.wfile.write(data)

    def _csv(self, text, filename):
        data = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{filename}")
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            return {}

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-User-Id")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
        self.end_headers()

    # ---- GET ----
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)
        if path.startswith("/api/"):
            return self.route_get(path, query)
        return self.serve_static(path)

    def route_get(self, path, query):
        conn = db.connect()
        try:
            if path == "/api/health":
                return self._json({"ok": True, "service": "edufit-mock-api", "time": now_iso()})
            if path == "/api/bootstrap":
                return self._json({"ok": True, "state": build_state(conn)})
            m = re.match(r"^/api/plans/([^/]+)/export\.csv$", path)
            if m:
                vid = query.get("versionId", [None])[0]
                result = build_export_csv(conn, m.group(1), vid)
                if not result:
                    return self._json({"ok": False, "error": "方案不存在"}, 404)
                text, title, vno = result
                from urllib.parse import quote
                return self._csv(text, quote(f"{title}-配置清单-{vno}.csv"))
            return self._json({"ok": False, "error": "not found", "path": path}, 404)
        finally:
            conn.close()

    # ---- POST / DELETE ----
    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._body()
        conn = db.connect()
        try:
            if path == "/api/plans":
                pid = handle_create_plan(conn, body)
                return self._json({"ok": True, "id": pid, "state": build_state(conn)})
            m = re.match(r"^/api/plans/([^/]+)/versions$", path)
            if m:
                vid, err = handle_add_version(conn, m.group(1), body)
                if err:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "id": vid, "state": build_state(conn)})
            m = re.match(r"^/api/versions/([^/]+)/submit$", path)
            if m:
                ok, err = handle_submit_version(conn, m.group(1))
                if not ok:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "state": build_state(conn)})
            m = re.match(r"^/api/versions/([^/]+)/quotes$", path)
            if m:
                qid, err = handle_quote(conn, m.group(1), body)
                if err:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "id": qid, "state": build_state(conn)})
            m = re.match(r"^/api/versions/([^/]+)/comments$", path)
            if m:
                cid, err = handle_comment(conn, m.group(1), body)
                if err:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "id": cid, "state": build_state(conn)})
            m = re.match(r"^/api/versions/([^/]+)/review$", path)
            if m:
                ok, err = handle_review(conn, m.group(1), body)
                if not ok:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "state": build_state(conn)})
            if path == "/api/admin/reset":
                conn.close()
                db.reset_and_seed()
                conn = db.connect()
                return self._json({"ok": True, "state": build_state(conn)})
            if path == "/api/capacity/evaluate":
                catalog = _catalog_map(conn)
                report = evaluate(body.get("room") or {}, body.get("lines") or [], catalog)
                return self._json({"ok": True, "report": report})
            return self._json({"ok": False, "error": "not found", "path": path}, 404)
        except Exception as e:  # noqa: BLE001
            return self._json({"ok": False, "error": f"服务器错误: {e}"}, 500)
        finally:
            try:
                conn.close()
            except Exception:
                pass

    def do_DELETE(self):
        parsed = urlparse(self.path)
        m = re.match(r"^/api/versions/([^/]+)$", parsed.path)
        conn = db.connect()
        try:
            if m:
                ok, err = handle_delete_version(conn, m.group(1))
                if not ok:
                    return self._json({"ok": False, "error": err}, 400)
                return self._json({"ok": True, "state": build_state(conn)})
            return self._json({"ok": False, "error": "not found"}, 404)
        finally:
            conn.close()

    # ---- 静态资源（生产模式托管 dist）----
    def serve_static(self, path):
        if not DIST.exists():
            return self._json({"ok": True, "service": "edufit-mock-api",
                               "hint": "前端开发请运行 npm run dev（Vite 5173），或先 npm run build"}, 200)
        rel = path.lstrip("/") or "index.html"
        target = (DIST / rel).resolve()
        try:
            target.relative_to(DIST.resolve())
        except ValueError:
            self.send_error(403)
            return
        if target.is_dir() or not target.exists():
            target = DIST / "index.html"
        ctype = {
            ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
            ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json",
        }.get(target.suffix.lower(), "application/octet-stream")
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if target.name != "index.html":
            self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)


def main():
    args = sys.argv[1:]
    reset = "--reset" in args
    no_open = "--no-open" in args
    port = PORT
    if "--port" in args:
        port = int(args[args.index("--port") + 1])
    if reset:
        db.reset_and_seed()
        print("[edufit] 演示数据已重置")
    conn = db.init_db()
    conn.close()
    httpd = ThreadingHTTPServer((HOST, port), Handler)
    url = f"http://{HOST}:{port}"
    print("=" * 64)
    print("  教具智配 · 本地模拟接口服务已启动")
    print(f"  API 地址   : {url}/api/bootstrap")
    print(f"  前端开发   : npm run dev  -> http://127.0.0.1:5173")
    if DIST.exists():
        print(f"  生产托管   : {url}  (dist 已构建)")
    else:
        print("  生产托管   : 未发现 dist/，先执行 npm run build 后本服务可直接托管前端")
    print("  按 Ctrl+C 停止")
    print("=" * 64)
    if not no_open:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[edufit] 服务已停止")
        httpd.shutdown()


if __name__ == "__main__":
    main()
