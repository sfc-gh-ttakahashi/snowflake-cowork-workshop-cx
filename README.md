# Snowflake CoWork ハンズオン（CX 版）

架空の通販会社「くらしモール」の顧客データ（CDP）と問い合わせデータを使い、Semantic View と Cortex Search を作って Snowflake CoWork から使う半日（4時間）のハンズオンです。
製造業向けの [snowflake-cowork-workshop](https://github.com/sfc-gh-ttakahashi/snowflake-cowork-workshop) と同じ構成・同じ機能で、データだけを CX（カスタマーエクスペリエンス）のものに差し替えています。データはすべて合成データです。

## 対象者と前提

- 対象者: Snowflake 全般を担当するメンバー、CX 領域（CRM・CDP・コンタクトセンター）のエンジニア。Snowflake の基本操作の経験があること
- 環境: 受講者ごとの Snowflake トライアルアカウント（Enterprise / AWS / Asia Pacific (Tokyo)）
- **AI 機能の有効化**: セルフサービスのトライアルは、クレジットカードを登録するまで AI 機能が無効です
  （[Trial accounts](https://docs.snowflake.com/en/user-guide/admin-trial-account)）。
  このハンズオンでは、AI 機能が有効なトライアルを作る専用の登録リンクを講師が配布します。受講者は通常の登録ページからアカウントを作らないでください。

## 演習の題材

| データ | 内容 |
|---|---|
| 顧客プロファイル・注文・Web 行動・キャンペーン反応 | 顧客 ID で統合した CDP のデータ（2026-04〜10） |
| 問い合わせ | 分類・要約・受付チャネル・対応時間・CSAT・60 日以内の再購入 |
| PDF 文書 | 対応マニュアル 3 本、インシデント報告書 3 本、商品 FAQ 2 本 |

データには、受講者が CoWork で見つけられる次の傾向が入っています。

- 2026 年 9 月以降、コードレス掃除機 CV-200 の「バッテリーが充電されない」問い合わせが急増する（原因はインシデント報告書 INC-2026-0915）
- 2026 年 8 月以降、関西で配送の問い合わせが増え、CSAT が下がる（原因は INC-2026-1005）
- CSAT が 2 以下だったお客様は、その後 60 日の再購入率が低い（対応方法は対応マニュアル CS-MAN-DEF）

## タイムテーブル（240分）

| 区分 | 内容 | 資材 | 時間 |
|---|---|---|---|
| 準備 | トライアル作成・Git 連携・セットアップ | `load.sql` / `setup.sql` | 20分 |
| 座学 | Snowflake の AI の全体像、コンテキストレイヤーの意義、CDP と VOC 分析 | スライド | 15分 |
| Part 1 | Semantic View を CoCo で作り、Semantic Studio で確認する | `part1_semantic_view.ipynb` | 30分 |
| Part 2 | PDF を解析・チャンク化し、Cortex Search Service を作る | `part2_cortex_search.ipynb` | 40分 |
| 休憩 | | | 10分 |
| Part 3 | Cortex Agent を作り、CoWork から使う | `part3_agent_cowork.ipynb` | 25分 |
| Part 4 | 自由操作: CoWork で分析し、HTML レポートとダッシュボードを作る | `part4_free_exercise.md` | 55分 |
| デモ | Business Ontology・Cortex Sense・Cortex AI Gateway（講師） | `demo/README.md` | 25分 |
| まとめ | 成果物の共有、質疑、アンケート | | 20分 |

## 受講者の手順

1. トライアルアカウントを作り、ACCOUNTADMIN ロールでログインする
2. Workspaces で新しい SQL ファイルを作り、[`load.sql`](load.sql) の内容を貼り付けて「すべて実行」する
3. Workspaces の **From Git repository** で、このリポジトリを開く（API Integration は `COWORK_CX_GIT_INTEGRATION`）
4. `setup.sql` を開いて「すべて実行」する。最後の結果で、すべてのテーブルの件数が 0 でなければ、セットアップは成功している
5. `part1_semantic_view.ipynb` から順に進める
6. 終わったら `cleanup.sql` を実行する（任意）

遅れた場合は、次の SQL を実行すると次の Part に追いつけます。

| 追いつく Part | 実行する SQL |
|---|---|
| Part 2 の前 | `industries/cx/semantic_view_answer.sql` |
| Part 3 の前 | `industries/cx/search_answer.sql` |

## このハンズオンで作成するオブジェクト

製造業版と名前が重ならないため、同じアカウントで両方を実行できます。

| オブジェクト | 名前 |
|---|---|
| ウェアハウス | `COWORK_CX_WH`（XSMALL） |
| データベース | `COWORK_CX_DB`（演習データ）、`COWORK_CX_GIT_DB`（Git 連携） |
| Semantic View | `COWORK_CX_DB.ANALYTICS.CX_SEMANTIC_VIEW` |
| Cortex Search Service | `COWORK_CX_DB.ANALYTICS.CX_DOC_SEARCH` |
| Cortex Agent | `COWORK_CX_DB.ANALYTICS.CX_AGENT`（CoWork 上の表示名は「CX アシスタント」） |

## リポジトリの構成

```text
load.sql / setup.sql / cleanup.sql
part1_semantic_view.ipynb        # labs/part1_semantic_view.md から生成
part2_cortex_search.ipynb        # labs/part2_cortex_search.md から生成
part3_agent_cowork.ipynb         # labs/part3_agent_cowork.md から生成
part4_free_exercise.md
labs/                            # Notebook の原稿（編集はこちらで行う）
industries/cx/
  data/*.csv, docs/*.pdf         # scripts/generate_data.py で生成
  questions.md                   # CoWork で試す質問と答えの目安
  semantic_view_answer.sql       # Part 1 の正解例
  search_answer.sql              # Part 2 の一括実行（labs から生成）
  app_schema.sql                 # app/ が書き込むテーブル（COWORK_CX_DB.APP）
demo/README.md                   # 講師デモの手順
app/                             # 講師デモ用の App Runtime アプリ（サポート対応ワークベンチ。app/README.md）
scripts/                         # データと Notebook の生成スクリプト
tests/                           # 生成スクリプトのテストと、アカウントでの通し実行
```

## 講師・保守担当者向け

```bash
uv run pytest                                    # 生成スクリプトのテスト
uv run python scripts/generate_data.py           # CSV と PDF を再生成
uv run python scripts/build_notebooks.py         # labs/*.md から Notebook と search_answer.sql を再生成
bash tests/verify_on_account.sh <snow の接続名> \
  industries/cx/semantic_view_answer.sql \
  labs/part2_cortex_search.md labs/part3_agent_cowork.md   # アカウントで通し実行（Git の代わりに PUT を使う）
```
