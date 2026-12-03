# AGENTS.md

Snowflake CoWork ハンズオン（CX 版）の資材。受講者は Snowsight の Git ワークスペースでこのリポジトリを開く。
製造業版 `snowflake-cowork-workshop` を複製し、データを通販「くらしモール」の CDP・問い合わせに差し替えたもの。共通部分（`build_notebooks.py`、`verify_on_account.sh`、Part の手順）を直したら、製造業版にも同じ修正が要るか確認する。

## 編集の規則

- Notebook（`part*.ipynb`）は直接編集しない。`labs/part*.md` を編集し、`uv run python scripts/build_notebooks.py` で生成する
- `industries/cx/search_answer.sql` も生成物。`labs/part2_cortex_search.md` を編集する
- `industries/cx/data/` と `docs/` は `scripts/generate_data.py` の出力。手で編集しない
- 演習の質問の答え（P07 の商品不良の急増、関西の配送問い合わせの集中と低 CSAT、低 CSAT 顧客の再購入率の低下、6/10 の決済障害）はデータ生成に組み込んである。傾向を変えたら `industries/cx/questions.md` の「答えの目安」、`labs/part3_agent_cowork.md` の確認表、PDF 本文の件数も直す
- PDF のファイル名は ASCII にする（日本語名は `documents.csv` の `title` に入れる）
- 全商品が対象の文書は `product_id` を `ALL` にする（Part 2 の AI_EXTRACT の指示と揃える）

## 確認

- `uv run pytest` を通す
- SQL を変更したら `bash tests/verify_on_account.sh <接続名> ...` でアカウント上で通し実行する
- Semantic View のディメンション名は、元の列名と揃える（別名にすると Cortex Analyst が元の列名で SQL を作り、エラーになった。製造業版での事例）
- `inquiries` から `customers` への結合経路は 1 本にする（`inquiries` から `orders` への関係を足すと、`orders` 経由の経路ができ、地域別・会員ランク別の集計がエラーになる）
- 埋め込みモデルを変えたら、setup.sql の `CORTEX-MODEL-ROLE-*` の付与も変える（Model RBAC が有効なトライアルでは、付与がないと Cortex Search の作成が失敗する）
