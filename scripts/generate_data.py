"""通販「くらしモール」の CX 架空データ（CSV）と文書（PDF）を生成する。

    uv run python scripts/generate_data.py            # industries/cx に出力
    uv run python scripts/generate_data.py <出力先>

演習の質問に答えが出るよう、次の傾向を意図的に入れている。
- コードレス掃除機 CV-200（P07）は 2026-09 以降の注文で「バッテリーが充電されない」商品不良の問い合わせが急増する
- 2026-08 以降、関西の顧客から配送の問い合わせが集中し、その CSAT が低い
- CSAT が 2 以下の問い合わせをした顧客は、その後 60 日の注文が減る（再購入率が下がる）
- 2026-06-10 に決済障害があり、支払いの問い合わせがその日に集中する
"""
from __future__ import annotations

import csv
import datetime as dt
import random
import sys
from pathlib import Path

from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

SEED = 20261203
START = dt.date(2026, 4, 1)
END = dt.date(2026, 10, 31)
N_CUSTOMERS = 3000
FONT = "HeiseiKakuGo-W5"

# 地域と都道府県（重みは顧客数の比率）
REGIONS = {
    "北海道・東北": (["北海道", "宮城県", "福島県"], 8),
    "関東": (["東京都", "神奈川県", "埼玉県", "千葉県"], 36),
    "中部": (["愛知県", "静岡県", "新潟県"], 16),
    "関西": (["大阪府", "兵庫県", "京都府"], 18),
    "中国・四国": (["広島県", "岡山県", "愛媛県"], 8),
    "九州・沖縄": (["福岡県", "熊本県", "沖縄県"], 14),
}
AGE_GROUPS = (["20代", "30代", "40代", "50代", "60代以上"], [14, 24, 26, 21, 15])
# 会員ランクと、期間中（7 か月）の平均注文回数
RANKS = {"ブロンズ": (45, 4), "シルバー": (30, 7), "ゴールド": (18, 11), "プラチナ": (7, 16)}
ACQUISITION = (["検索広告", "SNS広告", "紹介", "アプリストア", "テレビCM"], [30, 25, 15, 20, 10])

# 商品ID, 商品名, カテゴリ, 単価（円）, 注文の重み
PRODUCTS = [
    ("P01", "天然水 2L×9本", "食品・飲料", 1580, 14),
    ("P02", "有機コーヒー豆 500g", "食品・飲料", 1980, 10),
    ("P03", "ふわふわバスタオル 2枚組", "日用品", 2980, 7),
    ("P04", "詰め替え洗剤セット", "日用品", 1280, 13),
    ("P05", "ステンレス電気ケトル KT-10", "キッチン家電", 4980, 6),
    ("P06", "電気圧力鍋 PC-30", "キッチン家電", 12800, 5),
    ("P07", "コードレス掃除機 CV-200", "生活家電", 29800, 9),
    ("P08", "空気清浄機 AP-100", "生活家電", 24800, 6),
    ("P09", "布団乾燥機 FD-50", "生活家電", 13800, 4),
    ("P10", "ワイヤレスイヤホン EB-5", "デジタル", 9800, 8),
    ("P11", "モバイルバッテリー MB-10", "デジタル", 3980, 9),
    ("P12", "ヨガマット", "スポーツ", 2480, 9),
]
APPLIANCE = {"キッチン家電", "生活家電", "デジタル"}
CONSUMABLE = {"食品・飲料", "日用品"}
ORDER_CHANNELS = (["スマホアプリ", "Webサイト", "電話注文"], [55, 40, 5])
INQUIRY_CHANNELS = (["電話", "メール", "チャット", "問い合わせフォーム"], [30, 25, 30, 15])
HANDLE_MIN = {"電話": (5, 25), "メール": (10, 40), "チャット": (5, 20), "問い合わせフォーム": (10, 40)}

SUMMARIES = {
    "商品不良_家電": ["電源が入らない", "異音がする", "初期不良で動かない"],
    "商品不良_その他": ["破損して届いた", "中身が漏れていた"],
    "配送": ["注文した商品が届かない", "配達予定日を過ぎても届かない", "配達時間帯の指定が守られなかった"],
    "返品・交換": ["イメージと違うので返品したい", "交換の手続き方法を知りたい"],
    "支払い": ["クレジットカード決済ができない", "二重に請求されている"],
    "使い方": ["使い方を知りたい", "お手入れの方法を知りたい", "フィルターの交換時期を知りたい"],
    "会員・アカウント": ["パスワードを再設定したい", "ポイントが反映されていない", "メールアドレスを変更したい"],
}
BATTERY = "バッテリーが充電されない"
# CSAT（1〜5）の出現の重み
CSAT_NORMAL = [5, 8, 20, 37, 30]
CSAT_DEFECT = [10, 14, 26, 30, 20]
CSAT_BAD = [30, 35, 20, 10, 5]
CSAT_KANSAI = [50, 35, 10, 5, 0]
CHURN_DROP = 0.75  # CSAT 2 以下の問い合わせから 60 日以内の注文を取りやめる確率

CAMPAIGNS = [
    ("C01", "新生活応援セール", "メール", "2026-04-03", "全会員"),
    ("C02", "GW まとめ買いキャンペーン", "アプリ通知", "2026-04-24", "全会員"),
    ("C03", "ゴールド会員限定 ポイント5倍", "メール", "2026-05-15", "ゴールド以上"),
    ("C04", "梅雨の家電フェア", "LINE", "2026-06-05", "全会員"),
    ("C05", "夏のボーナスセール", "メール", "2026-06-26", "全会員"),
    ("C06", "久しぶりのお客様へ 500円クーポン", "メール", "2026-07-10", "ブロンズ"),
    ("C07", "お盆前の日用品まとめ買い", "アプリ通知", "2026-07-31", "全会員"),
    ("C08", "秋の新商品のお知らせ", "LINE", "2026-08-28", "全会員"),
    ("C09", "シルバーウィーク セール", "アプリ通知", "2026-09-11", "全会員"),
    ("C10", "プラチナ会員 先行販売", "メール", "2026-09-25", "ゴールド以上"),
    ("C11", "大掃除準備フェア", "LINE", "2026-10-09", "全会員"),
    ("C12", "ブラックフライデー予告", "メール", "2026-10-23", "全会員"),
]
OPEN_RATE = {"メール": 0.25, "アプリ通知": 0.40, "LINE": 0.55}
CLICK_RATE = {"メール": 0.20, "アプリ通知": 0.25, "LINE": 0.30}


def _write_csv(path: Path, header: list[str], rows: list[list]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def _flag(value: bool) -> str:
    return "TRUE" if value else "FALSE"


def _rand_date(rng: random.Random, start: dt.date, end: dt.date) -> dt.date:
    return start + dt.timedelta(days=rng.randint(0, (end - start).days))


def _csat(rng: random.Random, weights: list[int]) -> str:
    # 約 30% の顧客はアンケートに回答しない
    if rng.random() < 0.3:
        return ""
    return str(rng.choices([1, 2, 3, 4, 5], weights)[0])


def build_customers(rng: random.Random) -> list[list]:
    region_names = list(REGIONS)
    region_weights = [REGIONS[r][1] for r in region_names]
    rows = []
    for i in range(1, N_CUSTOMERS + 1):
        region = rng.choices(region_names, region_weights)[0]
        rank = rng.choices(list(RANKS), [w for w, _ in RANKS.values()])[0]
        signup = _rand_date(rng, dt.date(2022, 1, 1), dt.date(2026, 9, 30))
        rows.append([
            f"C{i:05d}", rng.choice(REGIONS[region][0]), region, rng.choices(*AGE_GROUPS)[0], rank,
            signup.isoformat(), rng.choices(*ACQUISITION)[0],
        ])
    return rows


class _Inquiry:
    """問い合わせ 1 件。ID は全件を受付日時順に並べてから振る。"""

    def __init__(self, at: dt.datetime, customer_id: str, order: dict | None, product_id: str,
                 channel: str, category: str, summary: str, handle: int, resolved: bool, csat: str):
        self.at, self.customer_id, self.order, self.product_id = at, customer_id, order, product_id
        self.channel, self.category, self.summary = channel, category, summary
        self.handle, self.resolved, self.csat = handle, resolved, csat


def _at(rng: random.Random, day: dt.date) -> dt.datetime:
    return dt.datetime.combine(day, dt.time(9)) + dt.timedelta(minutes=rng.randrange(0, 12 * 60))


def _make_inquiry(rng: random.Random, day: dt.date, customer_id: str, order: dict | None, product_id: str,
                  category: str, summary: str, csat_weights: list[int], resolve_p: float = 0.9) -> _Inquiry:
    channel = rng.choices(*INQUIRY_CHANNELS)[0]
    lo, hi = HANDLE_MIN[channel]
    handle = rng.randint(lo, hi) + (10 if category == "商品不良" else 0)
    return _Inquiry(_at(rng, day), customer_id, order, product_id, channel, category, summary, handle,
                    rng.random() < resolve_p, _csat(rng, csat_weights))


def _order_inquiry(rng: random.Random, order: dict, region: str) -> _Inquiry | None:
    """注文に対する問い合わせを 0 件か 1 件作る。受付日がデータ期間を過ぎる場合は作らない。"""
    pid, day = order["product_id"], order["date"]
    category = PRODUCT_BY_ID[pid][2]
    late_kansai = region == "関西" and day >= dt.date(2026, 8, 1)
    kansai_p = 0.0 if not late_kansai else (0.15 if day < dt.date(2026, 10, 1) else 0.08)
    surge = pid == "P07" and day >= dt.date(2026, 9, 1)
    r = rng.random()
    if surge and r < 0.35:
        delay, cat, summary, weights, res = rng.randint(3, 25), "商品不良", BATTERY, CSAT_BAD, 0.8
    elif r < kansai_p:
        delay, cat, weights, res = rng.randint(2, 6), "配送", CSAT_KANSAI, 0.7
        summary = "配達予定日を過ぎても届かない"
    elif (r := rng.random()) < 0.03:
        delay, cat, weights, res = rng.randint(1, 5), "配送", CSAT_NORMAL, 0.9
        summary = rng.choice(SUMMARIES["配送"])
    elif r < 0.03 + (0.025 if category in APPLIANCE else 0.01):
        delay, cat, weights, res = rng.randint(3, 30), "商品不良", CSAT_DEFECT, 0.9
        key = "商品不良_家電" if category in APPLIANCE else "商品不良_その他"
        summary = rng.choice(SUMMARIES[key] + ([BATTERY] if pid in ("P07", "P11") else []))
    elif r < 0.07:
        delay, cat, weights, res = rng.randint(2, 14), "返品・交換", CSAT_NORMAL, 0.9
        summary = rng.choice(SUMMARIES["返品・交換"])
    elif r < 0.075:
        delay, cat, weights, res = rng.randint(0, 3), "支払い", CSAT_NORMAL, 0.9
        summary = rng.choice(SUMMARIES["支払い"])
    elif category not in CONSUMABLE and r < 0.11:
        delay, cat, weights, res = rng.randint(1, 20), "使い方", CSAT_NORMAL, 0.95
        summary = rng.choice(SUMMARIES["使い方"])
    else:
        return None
    received = day + dt.timedelta(days=delay)
    if received > END:
        return None
    return _make_inquiry(rng, received, order["customer_id"], order, pid, cat, summary, weights, res)


def _standalone_inquiries(rng: random.Random, customers: list[list]) -> list[_Inquiry]:
    """注文に紐付かない問い合わせ（会員・アカウント、6/10 の決済障害）。"""
    rows = []
    for c in customers:
        start = max(START, dt.date.fromisoformat(c[5]))
        if rng.random() < 0.12:
            rows.append(_make_inquiry(rng, _rand_date(rng, start, END), c[0], None, "", "会員・アカウント",
                                      rng.choice(SUMMARIES["会員・アカウント"]), CSAT_NORMAL, 0.95))
    outage = dt.date(2026, 6, 10)
    for c in rng.sample([c for c in customers if c[5] <= outage.isoformat()], 60):
        q = _make_inquiry(rng, outage, c[0], None, "", "支払い", "決済エラーで注文できない", CSAT_BAD, 0.95)
        q.at = dt.datetime.combine(outage, dt.time(10, 5)) + dt.timedelta(minutes=rng.randrange(0, 260))
        rows.append(q)
    return rows


PRODUCT_BY_ID = {p[0]: p for p in PRODUCTS}


def build_orders_and_inquiries(rng: random.Random, customers: list[list]) -> tuple[list[dict], list[_Inquiry]]:
    """注文と問い合わせを作る。CSAT 2 以下の問い合わせのあと 60 日間は、注文の一部を取りやめる。"""
    standalone = _standalone_inquiries(rng, customers)
    by_customer: dict[str, list[_Inquiry]] = {}
    for q in standalone:
        by_customer.setdefault(q.customer_id, []).append(q)
    pids, weights = [p[0] for p in PRODUCTS], [p[4] for p in PRODUCTS]
    orders: list[dict] = []
    inquiries: list[_Inquiry] = list(standalone)
    for c in customers:
        cid, region, rank = c[0], c[2], c[4]
        start = max(START, dt.date.fromisoformat(c[5]))
        n = max(1, round(RANKS[rank][1] * rng.uniform(0.5, 1.5) * ((END - start).days + 1) / ((END - START).days + 1)))
        days = sorted(_rand_date(rng, start, END) for _ in range(n))
        windows = [q.at.date() for q in by_customer.get(cid, []) if q.csat in ("1", "2")]
        for day in days:
            if any(w < day <= w + dt.timedelta(days=60) for w in windows) and rng.random() < CHURN_DROP:
                continue
            pid = rng.choices(pids, weights)[0]
            qty = rng.randint(1, 3) if PRODUCT_BY_ID[pid][2] in CONSUMABLE else 1
            order = {"customer_id": cid, "product_id": pid, "date": day, "quantity": qty,
                     "channel": rng.choices(*ORDER_CHANNELS)[0]}
            orders.append(order)
            q = _order_inquiry(rng, order, region)
            if q:
                inquiries.append(q)
                if q.csat in ("1", "2"):
                    windows.append(q.at.date())
    orders.sort(key=lambda o: (o["date"], o["customer_id"], o["product_id"]))
    for i, o in enumerate(orders, 1):
        o["order_id"] = f"O{i:06d}"
    inquiries.sort(key=lambda q: (q.at, q.customer_id))
    return orders, inquiries


def order_rows(orders: list[dict]) -> list[list]:
    return [[o["order_id"], o["customer_id"], o["product_id"], o["date"].isoformat(), o["quantity"],
             PRODUCT_BY_ID[o["product_id"]][3] * o["quantity"], o["channel"]] for o in orders]


def inquiry_rows(orders: list[dict], inquiries: list[_Inquiry]) -> list[list]:
    by_customer: dict[str, list[dt.date]] = {}
    for o in orders:
        by_customer.setdefault(o["customer_id"], []).append(o["date"])
    rows = []
    for i, q in enumerate(inquiries, 1):
        day = q.at.date()
        limit = day + dt.timedelta(days=60)
        if limit > END:
            repurchased = ""
        else:
            repurchased = _flag(any(day < d <= limit for d in by_customer.get(q.customer_id, [])))
        rows.append([f"Q{i:06d}", q.at.isoformat(sep=" "), q.customer_id, q.order["order_id"] if q.order else "",
                     q.product_id, q.channel, q.category, q.summary, q.handle, _flag(q.resolved), q.csat, repurchased])
    return rows


def build_web_sessions(rng: random.Random, customers: list[list], orders: list[dict]) -> list[list]:
    """日・顧客・デバイス単位の閲覧数とカート投入数。注文日には必ず閲覧がある。"""
    sessions: dict[tuple[str, str, str], list[int]] = {}

    def add(day: dt.date, cid: str, views: int, carts: int) -> None:
        device = rng.choices(["スマホ", "PC", "タブレット"], [65, 28, 7])[0]
        s = sessions.setdefault((day.isoformat(), cid, device), [0, 0])
        s[0] += views
        s[1] += carts

    for o in orders:
        add(o["date"], o["customer_id"], rng.randint(3, 20), rng.randint(1, 4))
    for c in customers:
        start = max(START, dt.date.fromisoformat(c[5]))
        for _ in range(rng.randint(2, 8)):
            add(_rand_date(rng, start, END), c[0], rng.randint(1, 12), rng.choice([0, 0, 0, 1, 2]))
    return [[d, cid, dev, v, k] for (d, cid, dev), (v, k) in sorted(sessions.items())]


def build_campaign_responses(rng: random.Random, customers: list[list], orders: list[dict]) -> list[list]:
    """配信対象者ごとの反応。purchased はクリックし、かつ配信から 7 日以内に注文した場合に TRUE。"""
    order_days: dict[str, list[dt.date]] = {}
    for o in orders:
        order_days.setdefault(o["customer_id"], []).append(o["date"])
    rows = []
    for cid_, _, channel, sent, segment in CAMPAIGNS:
        sent_day = dt.date.fromisoformat(sent)
        for c in customers:
            if c[5] > sent:
                continue
            if segment == "ゴールド以上" and c[4] not in ("ゴールド", "プラチナ"):
                continue
            if segment == "ブロンズ" and c[4] != "ブロンズ":
                continue
            if segment == "全会員" and rng.random() >= 0.6:
                continue
            opened = rng.random() < OPEN_RATE[channel]
            clicked = opened and rng.random() < CLICK_RATE[channel]
            bought = clicked and any(sent_day < d <= sent_day + dt.timedelta(days=7) for d in order_days.get(c[0], []))
            rows.append([cid_, c[0], _flag(opened), _flag(clicked), _flag(bought)])
    return rows


# ---------------------------------------------------------------- PDF

def _styles() -> dict[str, ParagraphStyle]:
    base = ParagraphStyle("base", fontName=FONT, fontSize=10.5, leading=16)
    return {
        "title": ParagraphStyle("title", parent=base, fontSize=18, leading=26, spaceAfter=6),
        "h2": ParagraphStyle("h2", parent=base, fontSize=13, leading=20, spaceBefore=10, spaceAfter=4),
        "body": base,
        "meta": ParagraphStyle("meta", parent=base, fontSize=9, textColor=colors.grey),
    }


def _table(rows: list[list[str]], widths: list[float]) -> Table:
    t = Table(rows, colWidths=[w * mm for w in widths])
    t.setStyle(TableStyle([
        ("FONT", (0, 0), (-1, -1), FONT, 9.5),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#DDEBF7")),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return t


def _render(path: Path, title: str, meta: str, sections: list) -> None:
    s = _styles()
    story = [Paragraph(title, s["title"]), Paragraph(meta, s["meta"]), Spacer(1, 6 * mm)]
    for item in sections:
        if item == "PAGE":
            story.append(PageBreak())
        elif isinstance(item, tuple) and item[0] == "h2":
            story.append(Paragraph(item[1], s["h2"]))
        elif isinstance(item, tuple) and item[0] == "table":
            story.append(_table(item[1], item[2]))
            story.append(Spacer(1, 3 * mm))
        else:
            story.append(Paragraph(item, s["body"]))
    SimpleDocTemplate(str(path), pagesize=A4, title=title, author="くらしモール株式会社 カスタマーサポート部").build(story)


def _documents() -> list[dict]:
    """文書の定義。sections の要素は段落の文字列、("h2", 見出し)、("table", 行, 列幅mm)、"PAGE"。
    product_id は対象商品の ID。全商品が対象の文書は ALL にする。"""
    return [
        {
            "file_name": "CS-MAN-RET.pdf", "doc_type": "対応マニュアル", "title": "返品・交換 対応マニュアル",
            "product_id": "ALL", "inquiry_category": "返品・交換", "issued_date": "2025-04-01",
            "sections": [
                ("h2", "1. 目的と適用範囲"),
                "本書は、くらしモールで購入された商品の返品・交換の問い合わせに対応する手順を定める。全商品を対象とする。",
                ("h2", "2. 返品・交換の条件"),
                ("table", [["区分", "受付期間", "送料の負担", "条件"],
                           ["お客様都合の返品", "商品到着後30日以内", "お客様", "未開封・未使用に限る。食品・飲料は対象外"],
                           ["初期不良の交換", "商品到着後1年以内", "当社", "家電は保証書の提示を求めない（注文番号で確認する）"],
                           ["配送中の破損", "商品到着後7日以内", "当社", "破損箇所の写真を受け取ってから交換品を発送する"]],
                 [32, 32, 22, 84]),
                ("h2", "3. 対応手順"),
                "(1) 注文番号と商品を確認する。(2) 上の表で区分を判断する。(3) 返送用の伝票をメールで送る。"
                "(4) 交換品は返送を待たずに発送してよい（初期不良と配送中の破損の場合）。",
                ("h2", "4. 記録"),
                "問い合わせ分類は「返品・交換」とし、初期不良の場合は「商品不良」とする。",
            ],
        },
        {
            "file_name": "CS-MAN-DLV.pdf", "doc_type": "対応マニュアル", "title": "配送に関する問い合わせ 対応マニュアル",
            "product_id": "ALL", "inquiry_category": "配送", "issued_date": "2025-06-01",
            "sections": [
                ("h2", "1. 目的と適用範囲"),
                "本書は、商品が届かない、配達が遅れているなど、配送に関する問い合わせに対応する手順を定める。",
                ("h2", "2. 一次対応"),
                ("table", [["状況", "対応"],
                           ["配達予定日を過ぎていない", "配送状況の確認方法（注文履歴の追跡番号）を案内する"],
                           ["配達予定日を1日過ぎた", "配送委託先に状況を照会し、当日中に折り返す"],
                           ["配達予定日を2日以上過ぎた", "配送委託先に調査を依頼し、再発送を提案する。お詫びとして300ポイントを付与する"]],
                 [55, 115]),
                ("h2", "3. エスカレーション"),
                "同じ地域から配達遅延の問い合わせが1日10件を超えた場合は、物流部に報告する。",
            ],
        },
        {
            "file_name": "CS-MAN-DEF.pdf", "doc_type": "対応マニュアル", "title": "商品不良の一次対応とエスカレーション基準",
            "product_id": "ALL", "inquiry_category": "商品不良", "issued_date": "2025-10-01",
            "sections": [
                ("h2", "1. 目的と適用範囲"),
                "本書は、商品不良（初期不良、故障、破損）の問い合わせへの一次対応と、品質管理部への報告の基準を定める。",
                ("h2", "2. 一次対応"),
                "症状、使用期間、注文番号を確認する。家電は商品FAQの「故障かなと思ったら」の確認手順を案内し、"
                "改善しない場合は返品・交換 対応マニュアル（CS-MAN-RET）に従って交換する。",
                ("h2", "3. エスカレーション基準"),
                ("table", [["条件", "報告先", "期限"],
                           ["同じ商品・同じ症状の問い合わせが1週間で20件以上", "品質管理部", "当日中"],
                           ["発煙・発火・けがのおそれがある", "品質管理部と法務部", "直ちに"],
                           ["CSAT が 2 以下の回答があった", "スーパーバイザー", "3営業日以内にお客様へフォロー電話"]],
                 [80, 45, 45]),
                ("h2", "4. 背景"),
                "CSAT が 2 以下のお客様は、その後の購入が減る傾向がある。フォロー電話は、離反を防ぐために行う。",
            ],
        },
        {
            "file_name": "INC-2026-0915.pdf", "doc_type": "インシデント報告書",
            "title": "インシデント報告書 INC-2026-0915 コードレス掃除機 CV-200 のバッテリー不具合",
            "product_id": "P07", "inquiry_category": "商品不良", "issued_date": "2026-09-15",
            "sections": [
                ("h2", "1. 事象"),
                "2026年9月に入り、コードレス掃除機 CV-200（P07）について「バッテリーが充電されない」という商品不良の問い合わせが急増している。"
                "8月までは月数件だったが、9月は1〜14日だけで12件に達し、その後も増え続けている。",
                ("h2", "2. 調査結果"),
                ("table", [["調査項目", "結果"],
                           ["対象の注文", "2026年9月以降に出荷した CV-200。製造ロット LOT-2607（2026年7月製造）"],
                           ["症状", "充電台に置いても充電ランプが赤く点滅し、充電されない"],
                           ["メーカーの解析", "バッテリー保護回路の部品の不良。発煙・発火のおそれはない"]], [40, 130]),
                ("h2", "3. 対策"),
                "暫定対策: 問い合わせがあったお客様には、返送を待たずに交換品（LOT-2606 以前）を発送する。"
                "恒久対策: LOT-2607 の在庫を出荷停止にし、2026年11月中旬から対象のお客様へ自主交換の案内を送る。",
                ("h2", "4. お客様対応の注意"),
                "対象のお客様の CSAT が下がっている。交換品の発送時に 1,000 ポイントを付与し、"
                "商品不良の一次対応とエスカレーション基準（CS-MAN-DEF）に従ってフォロー電話を行う。",
            ],
        },
        {
            "file_name": "INC-2026-1005.pdf", "doc_type": "インシデント報告書",
            "title": "インシデント報告書 INC-2026-1005 関西エリアの配送遅延",
            "product_id": "ALL", "inquiry_category": "配送", "issued_date": "2026-10-05",
            "sections": [
                ("h2", "1. 事象"),
                "2026年8月以降、関西（大阪府・兵庫県・京都府）のお客様から「配達予定日を過ぎても届かない」という配送の問い合わせが増えている。"
                "関西の配送の問い合わせは、7月までの月10件前後から、8月は約70件、9月は約80件に増えた。",
                ("h2", "2. 原因"),
                "2026年8月1日に関西エリアの配送委託先を切り替えた。新しい委託先の仕分け拠点の処理能力が不足し、"
                "出荷から配達までの日数が平均1.5日から3.8日に延びた。",
                ("h2", "3. 対策"),
                "9月から仕分け拠点に応援人員を配置した。10月からは旧委託先を一部の地域で併用している。"
                "配送の問い合わせが7月までの水準に戻るまで、関西のお客様の配送の問い合わせには配送対応マニュアル（CS-MAN-DLV）の「2日以上過ぎた」場合の対応を適用する。",
                ("h2", "4. 影響"),
                "8〜9月の関西の配送の問い合わせの CSAT は平均2点未満で、ほかの地域（平均約4点）より大きく低い。"
                "問い合わせから60日以内に再び注文したお客様の割合も、ほかの地域より低い。",
            ],
        },
        {
            "file_name": "INC-2026-0610.pdf", "doc_type": "インシデント報告書",
            "title": "インシデント報告書 INC-2026-0610 クレジットカード決済の障害",
            "product_id": "ALL", "inquiry_category": "支払い", "issued_date": "2026-06-10",
            "sections": [
                ("h2", "1. 事象"),
                "2026年6月10日 10:05〜14:30 の間、クレジットカード決済がエラーになり、注文できない状態が続いた。"
                "同日に支払いの問い合わせが約60件寄せられた。",
                ("h2", "2. 原因"),
                "決済代行会社のシステム障害。当社のシステムに異常はなかった。",
                ("h2", "3. 対策"),
                "影響を受けたお客様に500円分のクーポンを配布した。決済代行会社の障害を5分以内に検知する監視を追加した。",
            ],
        },
        {
            "file_name": "FAQ-CV200.pdf", "doc_type": "商品FAQ", "title": "コードレス掃除機 CV-200 よくある質問",
            "product_id": "P07", "inquiry_category": "使い方", "issued_date": "2025-09-01",
            "sections": [
                ("h2", "1. 仕様"),
                ("table", [["項目", "値"], ["連続使用時間", "標準モード 40分、強モード 12分"],
                           ["充電時間", "約4時間"], ["バッテリー交換の目安", "約2年"]], [60, 80]),
                ("h2", "2. 故障かなと思ったら"),
                ("table", [["症状", "確認すること"],
                           ["充電されない（充電ランプが赤く点滅する）", "充電台の接点を乾いた布で拭く。改善しない場合はバッテリーの異常のため、交換を受け付ける"],
                           ["吸引力が弱い", "ダストカップとフィルターのごみを取り除く"],
                           ["途中で止まる", "強モードでは12分で止まる。標準モードに切り替える"]], [60, 110]),
                "PAGE",
                ("h2", "3. お手入れ"),
                "フィルターは月に1回、水洗いして24時間以上乾かす。",
            ],
        },
        {
            "file_name": "FAQ-AP100.pdf", "doc_type": "商品FAQ", "title": "空気清浄機 AP-100 よくある質問",
            "product_id": "P08", "inquiry_category": "使い方", "issued_date": "2025-09-01",
            "sections": [
                ("h2", "1. フィルターの交換時期"),
                ("table", [["フィルター", "交換の目安"], ["集じんフィルター", "約10年"], ["脱臭フィルター", "約5年"],
                           ["プレフィルター", "交換不要（2週間に1回掃除する）"]], [60, 80]),
                ("h2", "2. 故障かなと思ったら"),
                ("table", [["症状", "確認すること"],
                           ["フィルターサインが消えない", "フィルターを交換したあと、リセットボタンを3秒押す"],
                           ["においが取れない", "脱臭フィルターを日陰で干す"],
                           ["異音がする", "プレフィルターのごみを取り除く。改善しない場合は交換を受け付ける"]], [60, 110]),
            ],
        },
    ]


def build_pdfs(docs_dir: Path) -> list[list]:
    rl_config.invariant = 1  # PDF に作成日時や乱数 ID を埋め込まない
    pdfmetrics.registerFont(UnicodeCIDFont(FONT))
    docs_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for d in _documents():
        meta = (f"文書種別: {d['doc_type']}　対象商品: {d['product_id']}　"
                f"問い合わせ分類: {d['inquiry_category']}　発行日: {d['issued_date']}")
        _render(docs_dir / d["file_name"], d["title"], meta, d["sections"])
        rows.append([d["file_name"], d["doc_type"], d["title"], d["product_id"], d["inquiry_category"], d["issued_date"]])
    return rows


def generate(out_dir: Path) -> None:
    """out_dir/data に CSV、out_dir/docs に PDF を出力する。同じ入力なら同じ CSV を出力する。"""
    rng = random.Random(SEED)
    data = out_dir / "data"
    customers = build_customers(rng)
    orders, inquiries = build_orders_and_inquiries(rng, customers)
    _write_csv(data / "customers.csv", ["customer_id", "prefecture", "region", "age_group", "member_rank",
                                        "signup_date", "acquisition_channel"], customers)
    _write_csv(data / "products.csv", ["product_id", "product_name", "category", "unit_price_jpy"],
               [list(p[:4]) for p in PRODUCTS])
    _write_csv(data / "orders.csv", ["order_id", "customer_id", "product_id", "order_date", "quantity", "amount_jpy",
                                     "order_channel"], order_rows(orders))
    _write_csv(data / "web_sessions.csv", ["session_date", "customer_id", "device", "page_views", "cart_adds"],
               build_web_sessions(rng, customers, orders))
    _write_csv(data / "campaigns.csv", ["campaign_id", "campaign_name", "campaign_channel", "sent_date",
                                        "target_segment"], [list(c) for c in CAMPAIGNS])
    _write_csv(data / "campaign_responses.csv", ["campaign_id", "customer_id", "opened", "clicked", "purchased"],
               build_campaign_responses(rng, customers, orders))
    _write_csv(data / "inquiries.csv", ["inquiry_id", "received_at", "customer_id", "order_id", "product_id",
                                        "inquiry_channel", "inquiry_category", "summary", "handle_time_min",
                                        "resolved", "csat", "repurchased_within_60d"], inquiry_rows(orders, inquiries))
    _write_csv(data / "documents.csv", ["file_name", "doc_type", "title", "product_id", "inquiry_category",
                                        "issued_date"], build_pdfs(out_dir / "docs"))


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    generate(Path(sys.argv[1]) if len(sys.argv) > 1 else root / "industries" / "cx")
