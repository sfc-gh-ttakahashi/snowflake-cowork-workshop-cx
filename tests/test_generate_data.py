"""generate_data.py のテスト。

演習の質問（商品不良の急増、関西の配送問い合わせの集中、低 CSAT 顧客の再購入率の低下）に
答えられるデータになっているかを確認する。
"""
from __future__ import annotations

import csv
import datetime as dt
from collections import Counter
from pathlib import Path

import pytest

import generate_data

CSV_FILES = {
    "customers.csv": [
        "customer_id", "prefecture", "region", "age_group", "member_rank", "signup_date", "acquisition_channel",
    ],
    "products.csv": ["product_id", "product_name", "category", "unit_price_jpy"],
    "orders.csv": ["order_id", "customer_id", "product_id", "order_date", "quantity", "amount_jpy", "order_channel"],
    "web_sessions.csv": ["session_date", "customer_id", "device", "page_views", "cart_adds"],
    "campaigns.csv": ["campaign_id", "campaign_name", "campaign_channel", "sent_date", "target_segment"],
    "campaign_responses.csv": ["campaign_id", "customer_id", "opened", "clicked", "purchased"],
    "inquiries.csv": [
        "inquiry_id", "received_at", "customer_id", "order_id", "product_id", "inquiry_channel",
        "inquiry_category", "summary", "handle_time_min", "resolved", "csat", "repurchased_within_60d",
    ],
    "documents.csv": ["file_name", "doc_type", "title", "product_id", "inquiry_category", "issued_date"],
}


@pytest.fixture(scope="module")
def out_dir(tmp_path_factory) -> Path:
    path = tmp_path_factory.mktemp("cx")
    generate_data.generate(path)
    return path


def read_rows(out_dir: Path, name: str) -> list[dict[str, str]]:
    with (out_dir / "data" / name).open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


@pytest.mark.parametrize("name,header", CSV_FILES.items())
def test_csv_has_expected_header(out_dir, name, header):
    with (out_dir / "data" / name).open(encoding="utf-8") as f:
        assert next(csv.reader(f)) == header


def test_foreign_keys_resolve(out_dir):
    customers = {r["customer_id"] for r in read_rows(out_dir, "customers.csv")}
    products = {r["product_id"] for r in read_rows(out_dir, "products.csv")}
    orders = {r["order_id"]: r for r in read_rows(out_dir, "orders.csv")}
    assert orders
    assert all(o["customer_id"] in customers and o["product_id"] in products for o in orders.values())
    for q in read_rows(out_dir, "inquiries.csv"):
        assert q["customer_id"] in customers
        assert q["product_id"] == "" or q["product_id"] in products
        if q["order_id"]:
            # 問い合わせは、その顧客の注文で、注文日以降に受け付けたもの
            o = orders[q["order_id"]]
            assert o["customer_id"] == q["customer_id"]
            assert q["received_at"][:10] >= o["order_date"]


def test_amount_is_price_times_quantity(out_dir):
    price = {r["product_id"]: int(r["unit_price_jpy"]) for r in read_rows(out_dir, "products.csv")}
    for o in read_rows(out_dir, "orders.csv"):
        assert int(o["amount_jpy"]) == price[o["product_id"]] * int(o["quantity"])


def test_rows_are_within_period(out_dir):
    start, end = generate_data.START.isoformat(), generate_data.END.isoformat()
    assert all(start <= o["order_date"] <= end for o in read_rows(out_dir, "orders.csv"))
    assert all(start <= q["received_at"][:10] <= end for q in read_rows(out_dir, "inquiries.csv"))


def _monthly_defects(out_dir: Path, product_id: str, months: list[str]) -> float:
    c = Counter(
        q["received_at"][:7] for q in read_rows(out_dir, "inquiries.csv")
        if q["product_id"] == product_id and q["inquiry_category"] == "商品不良"
    )
    return sum(c[m] for m in months) / len(months)


def test_cordless_vacuum_defects_surge_from_september(out_dir):
    before = _monthly_defects(out_dir, "P07", ["2026-04", "2026-05", "2026-06", "2026-07"])
    after = _monthly_defects(out_dir, "P07", ["2026-09", "2026-10"])
    assert after > before * 3


def test_battery_is_top_complaint_for_vacuum_after_september(out_dir):
    c = Counter(
        q["summary"] for q in read_rows(out_dir, "inquiries.csv")
        if q["product_id"] == "P07" and q["inquiry_category"] == "商品不良" and q["received_at"] >= "2026-09-01"
    )
    assert "バッテリー" in c.most_common(1)[0][0]


def _delivery(out_dir: Path, since: str) -> tuple[Counter, dict[str, list[int]]]:
    region = {r["customer_id"]: r["region"] for r in read_rows(out_dir, "customers.csv")}
    count: Counter = Counter()
    csat: dict[str, list[int]] = {}
    for q in read_rows(out_dir, "inquiries.csv"):
        if q["inquiry_category"] == "配送" and q["received_at"] >= since:
            r = region[q["customer_id"]]
            count[r] += 1
            if q["csat"]:
                csat.setdefault(r, []).append(int(q["csat"]))
    return count, csat


def test_kansai_delivery_inquiries_concentrate_from_august(out_dir):
    count, csat = _delivery(out_dir, "2026-08-01")
    assert count.most_common(1)[0][0] == "関西"
    kansai = sum(csat["関西"]) / len(csat["関西"])
    others = [v for r, vs in csat.items() if r != "関西" for v in vs]
    assert kansai < sum(others) / len(others) - 1.0


def test_low_csat_customers_repurchase_less(out_dir):
    def rate(pred) -> float:
        flags = [q["repurchased_within_60d"] == "TRUE" for q in read_rows(out_dir, "inquiries.csv")
                 if q["csat"] and q["repurchased_within_60d"] and pred(int(q["csat"]))]
        return sum(flags) / len(flags)

    assert rate(lambda c: c <= 2) < rate(lambda c: c >= 4) * 0.7


def test_repurchase_flag_matches_orders(out_dir):
    by_customer: dict[str, list[str]] = {}
    for o in read_rows(out_dir, "orders.csv"):
        by_customer.setdefault(o["customer_id"], []).append(o["order_date"])
    for q in read_rows(out_dir, "inquiries.csv"):
        day = dt.date.fromisoformat(q["received_at"][:10])
        limit = day + dt.timedelta(days=60)
        if limit > generate_data.END:
            # 60 日後がデータ期間を超える問い合わせは判定できないので空にする
            assert q["repurchased_within_60d"] == ""
            continue
        bought = any(day.isoformat() < d <= limit.isoformat() for d in by_customer.get(q["customer_id"], []))
        assert q["repurchased_within_60d"] == ("TRUE" if bought else "FALSE")


def test_payment_outage_spike_on_june_10(out_dir):
    c = Counter(q["received_at"][:10] for q in read_rows(out_dir, "inquiries.csv") if q["inquiry_category"] == "支払い")
    assert c.most_common(1)[0][0] == "2026-06-10"


def test_every_document_is_a_pdf(out_dir):
    docs = read_rows(out_dir, "documents.csv")
    assert {d["doc_type"] for d in docs} == {"対応マニュアル", "インシデント報告書", "商品FAQ"}
    for d in docs:
        assert d["file_name"].isascii()
        assert (out_dir / "docs" / d["file_name"]).read_bytes()[:5] == b"%PDF-"


def test_generation_is_deterministic(out_dir, tmp_path):
    generate_data.generate(tmp_path)
    for name in CSV_FILES:
        assert (tmp_path / "data" / name).read_bytes() == (out_dir / "data" / name).read_bytes()
