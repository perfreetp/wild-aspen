# -*- coding: utf-8 -*-
"""
SQLite 数据层：建表、连接、演示种子数据。
仅使用 Python 标准库。数据库文件：server/data/edufit.db
"""
import json
import sqlite3
from pathlib import Path

from capacity import evaluate

DB_DIR = Path(__file__).parent / "data"
DB_PATH = DB_DIR / "edufit.db"


def j(obj):
    return json.dumps(obj, ensure_ascii=False)


def connect():
    DB_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,              -- leader | supplier | director
  title TEXT,
  org TEXT,
  supplier_id TEXT,
  color TEXT,
  sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,              -- standard | lab | multimedia
  location TEXT,
  width_m REAL, depth_m REAL, aisle_m REAL, area_m2 REAL,
  grade TEXT, student_count INTEGER
);
CREATE TABLE IF NOT EXISTS catalog (
  id TEXT PRIMARY KEY,
  sku TEXT,
  name TEXT NOT NULL,
  module TEXT NOT NULL,            -- desk | media | lab | storage | safety
  spec TEXT,
  unit TEXT,
  ref_price REAL DEFAULT 0,
  seats_per_unit INTEGER DEFAULT 0,
  profile TEXT,                    -- JSON 容量剖面
  tags TEXT,                       -- JSON 适用课程 key
  sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  code TEXT,
  title TEXT NOT NULL,
  room_id TEXT,
  owner_id TEXT,
  course TEXT, grade TEXT, grade_band TEXT,
  student_count INTEGER,
  room_snapshot TEXT,              -- JSON 教室条件快照
  current_version_id TEXT,
  status TEXT,                     -- 冗余：当前版本状态
  created_at TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS versions (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  version_no INTEGER NOT NULL,
  note TEXT,
  status TEXT NOT NULL,            -- draft | submitted | approved | rejected
  config TEXT NOT NULL,            -- JSON 配置（房间/课程/年级/人数/明细行）
  capacity TEXT,                   -- JSON 容量报告
  author_id TEXT,
  created_at TEXT,
  submitted_at TEXT,
  decided_at TEXT,
  chosen_quote_id TEXT,
  review_comment TEXT
);
CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  status TEXT DEFAULT 'submitted', -- draft | submitted
  items TEXT NOT NULL,             -- JSON [{itemId, unitPrice}]
  delivery_days INTEGER,
  warranty_months INTEGER,
  remark TEXT,
  total_amount REAL DEFAULT 0,
  created_at TEXT,
  updated_at TEXT,
  UNIQUE(version_id, supplier_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  version_id TEXT NOT NULL,
  author_id TEXT,
  kind TEXT,                       -- note | review | approve | reject
  content TEXT,
  created_at TEXT
);
"""

# ---------------------------------------------------------------------------
# 基础字典
# ---------------------------------------------------------------------------

USERS = [
    {"id": "u_leader", "name": "林岚", "role": "leader", "title": "数学教研组长",
     "org": "明德实验学校", "supplier_id": None, "color": "#2E5BFF", "sort": 1},
    {"id": "u_director", "name": "周正", "role": "director", "title": "总务主任",
     "org": "明德实验学校", "supplier_id": None, "color": "#0F766E", "sort": 2},
    {"id": "u_s1", "name": "王启航", "role": "supplier", "title": "销售经理",
     "org": "华东教具供应有限公司", "supplier_id": "s1", "color": "#2563EB", "sort": 3},
    {"id": "u_s2", "name": "陈立", "role": "supplier", "title": "区域负责人",
     "org": "启明教学设备厂", "supplier_id": "s2", "color": "#7C3AED", "sort": 4},
    {"id": "u_s3", "name": "赵敏", "role": "supplier", "title": "客户经理",
     "org": "博睿教育装备有限公司", "supplier_id": "s3", "color": "#D97706", "sort": 5},
]

ROOMS = [
    {"id": "r1", "name": "明德楼 · 301 普通教室", "type": "standard", "location": "明德楼三层东侧",
     "widthM": 8.4, "depthM": 7.2, "aisleM": 1.2, "areaM2": 60.48,
     "grade": "三年级", "studentCount": 45},
    {"id": "r2", "name": "实验楼 · 202 科学实验室", "type": "lab", "location": "实验楼二层",
     "widthM": 9.6, "depthM": 8.4, "aisleM": 1.5, "areaM2": 80.64,
     "grade": "五年级", "studentCount": 40},
    {"id": "r3", "name": "明德楼 · 402 多媒体教室", "type": "multimedia", "location": "明德楼四层",
     "widthM": 9.0, "depthM": 7.6, "aisleM": 1.2, "areaM2": 68.4,
     "grade": "六年级", "studentCount": 50},
    {"id": "r4", "name": "明德楼 · 105 一年级教室", "type": "standard", "location": "明德楼一层西侧",
     "widthM": 7.2, "depthM": 6.6, "aisleM": 1.0, "areaM2": 47.52,
     "grade": "一年级", "studentCount": 45},
]

# profile 字段与 src/utils/capacity.js / capacity.py 对应
CATALOG = [
    # ---- 桌椅 ----
    {"id": "cat_desk_low", "sku": "DK-L01", "name": "低年级升降课桌椅", "module": "desk",
     "spec": "桌面 600×450mm，高度 640–760mm 可调，塑钢桌面", "unit": "套", "refPrice": 268,
     "seatsPerUnit": 1, "profile": {"kind": "grid", "ww": 0.55, "lw": 0.42, "gx": 0.10, "gy": 0.72, "mainAisle": True},
     "tags": ["chinese", "math", "science", "music", "art"], "sort": 10},
    {"id": "cat_desk_single", "sku": "DK-S02", "name": "标准单人升降课桌椅", "module": "desk",
     "spec": "桌面 650×450mm，高度 700–780mm 可调，钢木支架", "unit": "套", "refPrice": 318,
     "seatsPerUnit": 1, "profile": {"kind": "grid", "ww": 0.60, "lw": 0.45, "gx": 0.10, "gy": 0.75, "mainAisle": True},
     "tags": ["chinese", "math", "science", "it"], "sort": 11},
    {"id": "cat_desk_double", "sku": "DK-D03", "name": "双人课桌椅", "module": "desk",
     "spec": "桌面 1200×450mm，双人位，加厚钢架", "unit": "套", "refPrice": 468,
     "seatsPerUnit": 2, "profile": {"kind": "grid", "ww": 1.20, "lw": 0.45, "gx": 0.15, "gy": 0.75, "mainAisle": True},
     "tags": ["chinese", "math"], "sort": 12},
    {"id": "cat_teacher_desk", "sku": "DK-T10", "name": "教师讲桌", "module": "desk",
     "spec": "1400×700×850mm，钢制讲台，带抽屉与走线孔", "unit": "张", "refPrice": 1280,
     "seatsPerUnit": 0, "profile": {"kind": "grid", "ww": 1.4, "lw": 0.7, "gx": 0.0, "gy": 0.6, "mainAisle": False},
     "tags": ["chinese", "math", "science", "it", "physics", "chemistry", "music", "art"], "sort": 13},
    {"id": "cat_computer_desk", "sku": "DK-C20", "name": "计算机实训桌", "module": "desk",
     "spec": "1000×600×750mm，带线槽与主机位，钢木", "unit": "张", "refPrice": 520,
     "seatsPerUnit": 1, "profile": {"kind": "grid", "ww": 1.0, "lw": 0.6, "gx": 0.2, "gy": 0.9, "mainAisle": True},
     "tags": ["it"], "sort": 14},
    # ---- 多媒体 ----
    {"id": "cat_media_board", "sku": "MM-B86", "name": "86英寸智慧黑板（交互一体机）", "module": "media",
     "spec": "86″ 4K 触控，i5/8G/256G，含壁挂架与布线", "unit": "台", "refPrice": 18900,
     "seatsPerUnit": 0, "profile": {"kind": "wall", "ww": 1.92, "lw": 0, "gx": 0, "gy": 0.2, "wallSide": "front", "hardCap": 2},
     "tags": ["chinese", "math", "science", "it", "physics", "chemistry", "music", "art"], "sort": 20},
    {"id": "cat_media_projector", "sku": "MM-P45", "name": "激光投影仪（含电动幕布）", "module": "media",
     "spec": "4500 流明 1080P 激光光源，含 100″ 电动幕", "unit": "套", "refPrice": 6800,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["chinese", "math"], "sort": 21},
    {"id": "cat_media_sound", "sku": "MM-S60", "name": "有源教学音箱", "module": "media",
     "spec": "2.0 声道 60W，壁挂式，蓝牙/有线", "unit": "对", "refPrice": 1280,
     "seatsPerUnit": 0, "profile": {"kind": "wall", "ww": 0.35, "lw": 0, "gx": 0, "gy": 0.3, "wallSide": "front", "hardCap": 2},
     "tags": ["chinese", "math", "science", "it", "music"], "sort": 22},
    {"id": "cat_media_camera", "sku": "MM-C4K", "name": "录播跟踪摄像机", "module": "media",
     "spec": "4K，自动跟踪，HDMI/SDI", "unit": "台", "refPrice": 4200,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["it", "science"], "sort": 23},
    {"id": "cat_media_mic", "sku": "MM-M02", "name": "无线麦克风套装", "module": "media",
     "spec": "手持 + 领夹一拖二，UHF 抗干扰", "unit": "套", "refPrice": 890,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["chinese", "math", "music"], "sort": 24},
    # ---- 实验台 ----
    {"id": "cat_lab_bench_double", "sku": "LB-D12", "name": "双人实验台", "module": "lab",
     "spec": "1200×600×800mm，实芯理化板台面，钢支架", "unit": "张", "refPrice": 2680,
     "seatsPerUnit": 2, "profile": {"kind": "grid", "ww": 1.2, "lw": 0.6, "gx": 0.3, "gy": 1.0, "mainAisle": True},
     "tags": ["science", "physics", "chemistry"], "sort": 30},
    {"id": "cat_lab_bench_four", "sku": "LB-F24", "name": "四人中央实验台", "module": "lab",
     "spec": "2400×1200×800mm，双面操作，含试剂架", "unit": "张", "refPrice": 5200,
     "seatsPerUnit": 4, "profile": {"kind": "grid", "ww": 2.4, "lw": 1.2, "gx": 0.6, "gy": 1.2, "mainAisle": True},
     "tags": ["physics", "chemistry", "science"], "sort": 31},
    {"id": "cat_lab_demo", "sku": "LB-T24", "name": "教师演示实验台", "module": "lab",
     "spec": "2400×700×850mm，带水槽与水嘴", "unit": "张", "refPrice": 3980,
     "seatsPerUnit": 0, "profile": {"kind": "grid", "ww": 2.4, "lw": 0.7, "gx": 0.0, "gy": 0.8, "mainAisle": False},
     "tags": ["science", "physics", "chemistry"], "sort": 32},
    {"id": "cat_lab_sink", "sku": "LB-S18", "name": "实验水槽台（三联水嘴）", "module": "lab",
     "spec": "1800×600mm，PP 水槽，三联化验水嘴", "unit": "组", "refPrice": 1680,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.8, "gx": 0, "gy": 0.4},
     "tags": ["science", "chemistry", "biology"], "sort": 33},
    {"id": "cat_lab_cabinet", "sku": "LB-C12", "name": "仪器标本柜", "module": "lab",
     "spec": "1200×500×2000mm，玻璃对开门，可调层板", "unit": "个", "refPrice": 1450,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.2, "gx": 0, "gy": 0.3},
     "tags": ["science", "physics", "chemistry", "biology"], "sort": 34},
    {"id": "cat_lab_fume", "sku": "LB-FH15", "name": "通风橱", "module": "lab",
     "spec": "1500×800×2350mm，PP 柜体，含风机风管", "unit": "台", "refPrice": 12800,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.5, "gx": 0, "gy": 0.5},
     "tags": ["chemistry"], "sort": 35},
    {"id": "cat_it_pc", "sku": "IT-PC23", "name": "学生计算机（含显示器）", "module": "lab",
     "spec": "i5/16G/512G SSD，23.8″ 显示器，键鼠套装", "unit": "台", "refPrice": 3650,
     "seatsPerUnit": 1, "profile": {"kind": "none"},
     "tags": ["it"], "sort": 36},
    # ---- 收纳 ----
    {"id": "cat_storage_bookcase", "sku": "ST-B12", "name": "图书角书柜", "module": "storage",
     "spec": "1200×300×2000mm，五层可调，环保板材", "unit": "组", "refPrice": 980,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.2, "gx": 0, "gy": 0.3},
     "tags": ["chinese", "music", "art"], "sort": 40},
    {"id": "cat_storage_locker", "sku": "ST-L24", "name": "学生书包柜（24门）", "module": "storage",
     "spec": "1800×450×1900mm，24 门带锁，钢制", "unit": "组", "refPrice": 2380,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.8, "gx": 0, "gy": 0.3},
     "tags": ["chinese", "math", "science", "music", "art"], "sort": 41},
    {"id": "cat_storage_rack", "sku": "ST-R08", "name": "多媒体设备柜", "module": "storage",
     "spec": "800×600×1800mm，带锁机柜，散热层板", "unit": "组", "refPrice": 1180,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 0.8, "gx": 0, "gy": 0.3},
     "tags": ["it", "media"], "sort": 42},
    {"id": "cat_storage_art", "sku": "ST-A15", "name": "美术器材架", "module": "storage",
     "spec": "1500×400×1800mm，多格分类架", "unit": "组", "refPrice": 1320,
     "seatsPerUnit": 0, "profile": {"kind": "linear", "ww": 0, "lw": 1.5, "gx": 0, "gy": 0.3},
     "tags": ["art"], "sort": 43},
    # ---- 安全 ----
    {"id": "cat_safety_firstaid", "sku": "SF-F01", "name": "急救箱（含标准耗材）", "module": "safety",
     "spec": "壁挂/手提两用，含包扎、消毒等 32 种耗材", "unit": "个", "refPrice": 260,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["chinese", "math", "science", "it", "physics", "chemistry", "music", "art"], "sort": 50},
    {"id": "cat_safety_extinguisher", "sku": "SF-E04", "name": "干粉灭火器 4kg", "module": "safety",
     "spec": "MFZ/ABC4，含压力表与年检标签", "unit": "具", "refPrice": 120,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["chinese", "math", "science", "it", "physics", "chemistry"], "sort": 51},
    {"id": "cat_safety_eyewash", "sku": "SF-W01", "name": "应急洗眼器", "module": "safety",
     "spec": "台式双口，含自检与防尘盖", "unit": "台", "refPrice": 680,
     "seatsPerUnit": 0, "profile": {"kind": "none"},
     "tags": ["science", "physics", "chemistry"], "sort": 52},
    # ---- 课程专用 ----
    {"id": "cat_music_piano", "sku": "MU-P88", "name": "88键电钢琴", "module": "media",
     "spec": "88 键重锤，含琴架与三踏板", "unit": "台", "refPrice": 3280,
     "seatsPerUnit": 0, "profile": {"kind": "grid", "ww": 1.3, "lw": 0.5, "gx": 0.0, "gy": 0.8, "mainAisle": False},
     "tags": ["music"], "sort": 60},
    {"id": "cat_art_easel", "sku": "AR-E06", "name": "美术画架画板套装", "module": "storage",
     "spec": "原木升降画架 + 4K 画板，6 套/组?", "unit": "套", "refPrice": 180,
     "seatsPerUnit": 1, "profile": {"kind": "grid", "ww": 0.6, "lw": 0.6, "gx": 0.2, "gy": 0.6, "mainAisle": True},
     "tags": ["art"], "sort": 61},
]

CATALOG_MAP = {c["id"]: c for c in CATALOG}


def _room_snapshot(r):
    return {"roomId": r["id"], "name": r["name"], "type": r["type"],
            "widthM": r["widthM"], "depthM": r["depthM"], "aisleM": r["aisleM"],
            "areaM2": r["areaM2"]}


def _capacity(room_cfg, lines):
    return evaluate(room_cfg, lines, CATALOG_MAP)


def _quote_items(lines, supplier_factor, round_to=10):
    """按供应商系数与确定性微差生成逐项报价。"""
    items = []
    for ln in lines:
        c = CATALOG_MAP.get(ln["itemId"])
        if not c:
            continue
        # 每个品目一个确定性的 ±3% 微差（按 id 哈希稳定）
        h = (sum(ord(ch) for ch in ln["itemId"]) % 7) - 3  # -3..3
        raw = c["refPrice"] * supplier_factor * (1 + h / 100.0)
        price = max(1, int(round(raw / round_to) * round_to))
        items.append({"itemId": ln["itemId"], "unitPrice": price})
    return items


def _quote_total(version_config, quote_items):
    price_map = {i["itemId"]: i["unitPrice"] for i in quote_items}
    total = 0.0
    for ln in version_config["lines"]:
        total += ln["qty"] * price_map.get(ln["itemId"], 0)
    return round(total, 2)


def seed(conn):
    cur = conn.cursor()
    for u in USERS:
        cur.execute(
            "INSERT INTO users(id,name,role,title,org,supplier_id,color,sort) VALUES(?,?,?,?,?,?,?,?)",
            (u["id"], u["name"], u["role"], u["title"], u["org"], u["supplier_id"], u["color"], u["sort"]),
        )
    for r in ROOMS:
        cur.execute(
            "INSERT INTO rooms(id,name,type,location,width_m,depth_m,aisle_m,area_m2,grade,student_count) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)",
            (r["id"], r["name"], r["type"], r["location"], r["widthM"], r["depthM"],
             r["aisleM"], r["areaM2"], r["grade"], r["studentCount"]),
        )
    for c in CATALOG:
        cur.execute(
            "INSERT INTO catalog(id,sku,name,module,spec,unit,ref_price,seats_per_unit,profile,tags,sort) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (c["id"], c["sku"], c["name"], c["module"], c["spec"], c["unit"], c["refPrice"],
             c["seatsPerUnit"], j(c["profile"]), j(c["tags"]), c["sort"]),
        )

    # ------------------------------------------------------------------ P1
    r1 = ROOMS[0]
    p1_room = _room_snapshot(r1)
    p1_v1_lines = [
        {"itemId": "cat_desk_single", "qty": 45, "placement": "center", "note": "6 列 × 约 8 排"},
        {"itemId": "cat_teacher_desk", "qty": 1, "placement": "front", "note": "讲台居中"},
        {"itemId": "cat_media_projector", "qty": 1, "placement": "ceiling", "note": "吊顶正中"},
        {"itemId": "cat_media_sound", "qty": 1, "placement": "front_wall", "note": "黑板两侧"},
        {"itemId": "cat_safety_firstaid", "qty": 1, "placement": "front", "note": "讲台侧柜"},
    ]
    p1_v1_cfg = {"room": p1_room, "course": "math", "grade": "三年级", "gradeBand": "g3-4",
                 "studentCount": 45, "lines": p1_v1_lines}
    p1_v2_lines = [
        {"itemId": "cat_desk_single", "qty": 45, "placement": "center", "note": "按 6 列阵列，主通道 1.2m"},
        {"itemId": "cat_teacher_desk", "qty": 1, "placement": "front", "note": "教室前部居中"},
        {"itemId": "cat_media_board", "qty": 1, "placement": "front_wall", "note": "前墙正中壁挂"},
        {"itemId": "cat_media_sound", "qty": 1, "placement": "front_wall", "note": "智慧黑板两侧"},
        {"itemId": "cat_storage_bookcase", "qty": 2, "placement": "back_wall", "note": "后墙左右各一组"},
        {"itemId": "cat_safety_firstaid", "qty": 1, "placement": "front", "note": "讲台旁"},
        {"itemId": "cat_safety_extinguisher", "qty": 2, "placement": "door", "note": "前后门各一具"},
    ]
    p1_v2_cfg = {"room": p1_room, "course": "math", "grade": "三年级", "gradeBand": "g3-4",
                 "studentCount": 45, "lines": p1_v2_lines}
    p1 = {"id": "pl-2026-001", "code": "FA2026-1120-01", "title": "三年级（2）班数学教室配置方案",
          "roomId": "r1", "owner": "u_leader", "course": "math", "grade": "三年级", "band": "g3-4",
          "students": 45, "room": p1_room, "created": "2026-11-20T10:12:00", "updated": "2026-11-28T14:30:00"}
    cur.execute(
        "INSERT INTO plans(id,code,title,room_id,owner_id,course,grade,grade_band,student_count,room_snapshot,"
        "current_version_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (p1["id"], p1["code"], p1["title"], p1["roomId"], p1["owner"], p1["course"], p1["grade"], p1["band"],
         p1["students"], j(p1["room"]), "pv-001-v2", "approved", p1["created"], p1["updated"]),
    )
    cur.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,submitted_at,"
        "decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pv-001-v1", p1["id"], 1, "首版：标准桌椅 + 激光投影基础方案", "rejected",
         j(p1_v1_cfg), j(_capacity(p1_room, p1_v1_lines)), "u_leader",
         "2026-11-20T10:20:00", "2026-11-20T10:25:00", "2026-11-22T15:02:00", None,
         "投影在白天强光下可读性不足，且缺少智慧黑板与图书收纳，请按学校多媒体建设标准重做后再提交。"),
    )
    cur.execute(
        "INSERT INTO comments(id,version_id,author_id,kind,content,created_at) VALUES(?,?,?,?,?,?)",
        ("cm-p1v1-1", "pv-001-v1", "u_director", "reject",
         "投影方案在白天强光下可读性不足，且未配置智慧黑板与图书收纳，请按学校多媒体标准重做后再提交。",
         "2026-11-22T15:02:00"),
    )
    cur.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,submitted_at,"
        "decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pv-001-v2", p1["id"], 2, "按审核意见升级 86″ 智慧黑板，补充书柜、急救与消防配置", "approved",
         j(p1_v2_cfg), j(_capacity(p1_room, p1_v2_lines)), "u_leader",
         "2026-11-24T09:40:00", "2026-11-24T09:45:00", "2026-11-28T14:30:00", "q-p1v2-s1",
         "三家报价已并排比对：华东教具总价最低、交期 12 天、质保 36 个月且含安装调试，综合最优，同意按其报价通过。"),
    )
    cur.execute(
        "INSERT INTO comments(id,version_id,author_id,kind,content,created_at) VALUES(?,?,?,?,?,?)",
        ("cm-p1v2-1", "pv-001-v2", "u_director", "approve",
         "三家报价已并排比对：华东教具总价最低、交期 12 天、质保 36 个月且含安装调试，综合最优，同意按其报价通过。",
         "2026-11-28T14:30:00"),
    )
    # P1 v2 三家报价
    p1_quotes = [
        ("q-p1v2-s1", "s1", 0.90, 12, 36, "含送货上门、安装调试与三年质保；智慧黑板含挂架、布线与教学软件培训。",
         "2026-11-25T11:02:00", "2026-11-25T11:02:00"),
        ("q-p1v2-s2", "s2", 1.04, 7, 24, "现货充足，7 天内交付安装；整机两年质保，终身维护。",
         "2026-11-25T15:40:00", "2026-11-25T15:40:00"),
        ("q-p1v2-s3", "s3", 0.97, 18, 48, "五年质保，含每年两次上门巡检；定制柜类 15 天生产周期。",
         "2026-11-26T09:18:00", "2026-11-26T09:18:00"),
    ]
    for qid, sid, factor, days, war, remark, ca, ua in p1_quotes:
        qitems = _quote_items(p1_v2_lines, factor)
        total = _quote_total(p1_v2_cfg, qitems)
        cur.execute(
            "INSERT INTO quotes(id,version_id,supplier_id,status,items,delivery_days,warranty_months,remark,"
            "total_amount,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (qid, "pv-001-v2", sid, "submitted", j(qitems), days, war, remark, total, ca, ua),
        )

    # ------------------------------------------------------------------ P2
    r2 = ROOMS[1]
    p2_room = _room_snapshot(r2)
    p2_lines = [
        {"itemId": "cat_lab_bench_double", "qty": 20, "placement": "lab_center", "note": "20 组双人台，4 列 × 5 排"},
        {"itemId": "cat_lab_demo", "qty": 1, "placement": "front", "note": "演示台居前"},
        {"itemId": "cat_lab_sink", "qty": 3, "placement": "side_wall", "note": "两侧墙各 1 组 + 后墙 1 组"},
        {"itemId": "cat_lab_cabinet", "qty": 5, "placement": "back_wall", "note": "后墙连续布置"},
        {"itemId": "cat_media_board", "qty": 1, "placement": "front_wall", "note": "前墙正中"},
        {"itemId": "cat_safety_eyewash", "qty": 1, "placement": "side_wall", "note": "靠近出口"},
        {"itemId": "cat_safety_extinguisher", "qty": 2, "placement": "door", "note": "门口两侧"},
        {"itemId": "cat_safety_firstaid", "qty": 1, "placement": "front", "note": "演示台侧"},
    ]
    p2_cfg = {"room": p2_room, "course": "science", "grade": "五年级", "gradeBand": "g5-6",
              "studentCount": 40, "lines": p2_lines}
    cur.execute(
        "INSERT INTO plans(id,code,title,room_id,owner_id,course,grade,grade_band,student_count,room_snapshot,"
        "current_version_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pl-2026-002", "FA2026-1201-02", "五年级科学实验室配置方案", "r2", "u_leader",
         "science", "五年级", "g5-6", 40, j(p2_room), "pv-002-v1", "submitted",
         "2026-12-01T11:05:00", "2026-12-02T09:15:00"),
    )
    cur.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,submitted_at,"
        "decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pv-002-v1", "pl-2026-002", 1, "按 40 人分组实验配置双人实验台 20 组，配齐水、电、安全设施",
         "submitted", j(p2_cfg), j(_capacity(p2_room, p2_lines)), "u_leader",
         "2026-12-01T11:05:00", "2026-12-01T11:10:00", None, None, None),
    )
    cur.execute(
        "INSERT INTO comments(id,version_id,author_id,kind,content,created_at) VALUES(?,?,?,?,?,?)",
        ("cm-p2v1-1", "pv-002-v1", "u_director", "note",
         "请各报价供应商在明细中注明实验台台面材质、耐火等级与环保检测报告编号，交期请精确到日。",
         "2026-12-02T09:15:00"),
    )
    for qid, sid, factor, days, war, remark, ca in [
        ("q-p2v1-s1", "s1", 0.93, 15, 36, "实验台采用 12.7mm 实芯理化板，耐火 B1 级，附检测报告；含水电改造。",
         "2026-12-02T14:20:00"),
        ("q-p2v1-s2", "s2", 1.02, 10, 24, "台面为国产优质理化板，现货排产 10 天；含安装。",
         "2026-12-03T10:05:00"),
    ]:
        qitems = _quote_items(p2_lines, factor)
        total = _quote_total(p2_cfg, qitems)
        cur.execute(
            "INSERT INTO quotes(id,version_id,supplier_id,status,items,delivery_days,warranty_months,remark,"
            "total_amount,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (qid, "pv-002-v1", sid, "submitted", j(qitems), days, war, remark, total, ca, ca),
        )

    # ------------------------------------------------------------------ P3（草稿 + 超容）
    r4 = ROOMS[3]
    p3_room = _room_snapshot(r4)
    p3_lines = [
        {"itemId": "cat_desk_single", "qty": 45, "placement": "center", "note": "沿用标准单人桌（低年级尺寸待核）"},
        {"itemId": "cat_teacher_desk", "qty": 1, "placement": "front", "note": ""},
        {"itemId": "cat_media_board", "qty": 1, "placement": "front_wall", "note": ""},
        {"itemId": "cat_storage_bookcase", "qty": 2, "placement": "back_wall", "note": ""},
        {"itemId": "cat_safety_firstaid", "qty": 1, "placement": "front", "note": ""},
        {"itemId": "cat_safety_extinguisher", "qty": 2, "placement": "door", "note": ""},
    ]
    p3_cfg = {"room": p3_room, "course": "chinese", "grade": "一年级", "gradeBand": "g1-2",
              "studentCount": 45, "lines": p3_lines}
    cur.execute(
        "INSERT INTO plans(id,code,title,room_id,owner_id,course,grade,grade_band,student_count,room_snapshot,"
        "current_version_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pl-2026-003", "FA2026-1204-03", "一年级（1）班语文教室配置方案", "r4", "u_leader",
         "chinese", "一年级", "g1-2", 45, j(p3_room), "pv-003-v1", "draft",
         "2026-12-04T16:40:00", "2026-12-04T16:40:00"),
    )
    cur.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,submitted_at,"
        "decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pv-003-v1", "pl-2026-003", 1, "初稿：按 45 人配置（桌椅尺寸与排布待按低年级标准复核）",
         "draft", j(p3_cfg), j(_capacity(p3_room, p3_lines)), "u_leader",
         "2026-12-04T16:40:00", None, None, None, None),
    )

    # ------------------------------------------------------------------ P4
    r3 = ROOMS[2]
    p4_room = _room_snapshot(r3)
    p4_lines = [
        {"itemId": "cat_computer_desk", "qty": 24, "placement": "lab_center", "note": "4 列 × 6 排，机位朝前"},
        {"itemId": "cat_it_pc", "qty": 24, "placement": "desk", "note": "每机位 1 台"},
        {"itemId": "cat_media_board", "qty": 1, "placement": "front_wall", "note": "前墙"},
        {"itemId": "cat_media_sound", "qty": 1, "placement": "front_wall", "note": ""},
        {"itemId": "cat_storage_rack", "qty": 2, "placement": "side_wall", "note": "后侧设备柜"},
        {"itemId": "cat_safety_extinguisher", "qty": 2, "placement": "door", "note": ""},
    ]
    p4_cfg = {"room": p4_room, "course": "it", "grade": "六年级", "gradeBand": "g5-6",
              "studentCount": 24, "lines": p4_lines}
    cur.execute(
        "INSERT INTO plans(id,code,title,room_id,owner_id,course,grade,grade_band,student_count,room_snapshot,"
        "current_version_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pl-2026-004", "FA2026-1203-04", "六年级信息技术教室配置方案", "r3", "u_leader",
         "it", "六年级", "g5-6", 24, j(p4_room), "pv-004-v1", "submitted",
         "2026-12-03T10:00:00", "2026-12-03T10:05:00"),
    )
    cur.execute(
        "INSERT INTO versions(id,plan_id,version_no,note,status,config,capacity,author_id,created_at,submitted_at,"
        "decided_at,chosen_quote_id,review_comment) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("pv-004-v1", "pl-2026-004", 1, "24 个机位，含学生机、智慧黑板与机房安全配置",
         "submitted", j(p4_cfg), j(_capacity(p4_room, p4_lines)), "u_leader",
         "2026-12-03T10:00:00", "2026-12-03T10:05:00", None, None, None),
    )
    qitems = _quote_items(p4_lines, 1.0)
    total = _quote_total(p4_cfg, qitems)
    cur.execute(
        "INSERT INTO quotes(id,version_id,supplier_id,status,items,delivery_days,warranty_months,remark,"
        "total_amount,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        ("q-p4v1-s2", "pv-004-v1", "s2", "submitted", j(qitems), 9, 36,
         "含机房布线、网络调试、学生机系统克隆与教师端教学软件部署。",
         total, "2026-12-03T16:30:00", "2026-12-03T16:30:00"),
    )

    conn.commit()


def init_db(reset=False):
    DB_DIR.mkdir(parents=True, exist_ok=True)
    if reset and DB_PATH.exists():
        DB_PATH.unlink()
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        count = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"]
        if count == 0:
            seed(conn)
        return conn
    except Exception:
        conn.close()
        raise


def reset_and_seed():
    conn = init_db(reset=True)
    conn.close()
    return True
