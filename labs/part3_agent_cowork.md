# Part 3 : Cortex Agent を作り CoWork で使う（25分）

## シナリオ

Part 1 で作った Semantic View（構造化データ）と、Part 2 で作った Cortex Search（文書）を
1 つの Agent にまとめ、CoWork から質問できるようにします。
CX 推進チーム・カスタマーサポートの責任者・マーケティング担当者が、同じ Agent に質問する想定です。

| ツール | 種類 | 答えられること |
|---|---|---|
| `cx_analyst` | Cortex Analyst（Semantic View） | 問い合わせ件数・CSAT・再購入率・売上・キャンペーンの CVR などの数値 |
| `document_search` | Cortex Search | 対応手順、障害や不具合の原因と対策、商品の使い方 |
| `code_execution` | コード実行 | HTML レポートの作成、グラフの加工 |

```sql
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE COWORK_CX_WH;
USE SCHEMA COWORK_CX_DB.ANALYTICS;
```

---
## 1. Agent を作成する

```sql
CREATE OR REPLACE AGENT cx_agent
    COMMENT = 'CX ハンズオン: 顧客・購買・問い合わせのデータとサポート文書をもとに質問に答えるエージェント'
    PROFILE = '{"display_name": "CX アシスタント"}'
FROM SPECIFICATION
$$
models:
  orchestration: auto

instructions:
  response: |
    日本語で回答してください。数値の比較や推移は、できるだけグラフで示してください。
    率の指標（CSAT が 2 以下の割合、一次解決率、再購入率、開封率、クリック率、CVR）は百分率で示してください。CSAT の平均は 1〜5 の値のまま示してください。
    文書を根拠にした場合は、文書番号と文書種別（例: INC-2026-0915 インシデント報告書）を本文に明記してください。
    複数の文書を使った場合は、回答の最後に「参照した文書」として、文書番号・文書種別・タイトルを箇条書きで並べてください。
    商品は「コードレス掃除機 CV-200（P07）」のように、名前と ID を並べて書いてください。
    個々の顧客 ID を回答に並べるのは、ユーザーが明示的に求めた場合だけにしてください。
  orchestration: |
    数値（問い合わせ件数・CSAT・対応時間・再購入率・売上・注文件数・キャンペーンの反応）の質問には cx_analyst を使ってください。
    対応手順・原因・対策・商品の使い方の質問には document_search を使ってください。
    「なぜ」「原因は」を含む質問では、まず cx_analyst で数値の変化を確かめ、
    次に document_search で該当する商品・問い合わせ分類のインシデント報告書を探してください。
    「どう対応すればよいか」を含む質問では、document_search で対応マニュアルと商品FAQを探してください。
    HTML レポートの作成を頼まれた場合は code_execution を使ってください。
  sample_questions:
    - question: "問い合わせ分類別の月次の問い合わせ件数をグラフで見せて"
    - question: "9月にコードレス掃除機の問い合わせが増えた原因は？"
    - question: "CSAT が低かったお客様は、その後も購入している？"

tools:
  - tool_spec:
      type: "cortex_analyst_text_to_sql"
      name: "cx_analyst"
      description: "顧客プロファイル・注文・Web 行動・キャンペーン反応・問い合わせを、地域・会員ランク・商品・問い合わせ分類などで集計する"
  - tool_spec:
      type: "cortex_search"
      name: "document_search"
      description: "対応マニュアル・インシデント報告書・商品FAQの本文を検索する"
  - tool_spec:
      type: "code_execution"
      name: "code_execution"

tool_resources:
  cx_analyst:
    semantic_view: "COWORK_CX_DB.ANALYTICS.CX_SEMANTIC_VIEW"
    execution_environment:
      type: "warehouse"
      warehouse: "COWORK_CX_WH"
  document_search:
    search_service: "COWORK_CX_DB.ANALYTICS.CX_DOC_SEARCH"
    max_results: 5
    title_column: "doc_label"
    id_column: "file_name"
    # CoWork の回答の引用から元の PDF を開けるようにする
    stage_path: "@COWORK_CX_DB.ANALYTICS.DOC_STAGE"
    relative_path_column: "file_name"
    columns_and_descriptions:
      chunk:
        description: "文書の本文の一部。先頭の【】に文書番号・文書種別・タイトルが入っている"
        type: "string"
        searchable: true
        filterable: false
      doc_no:
        description: "文書番号（例: INC-2026-0915、CS-MAN-DLV、FAQ-CV200）。回答で文書を示すときに使う"
        type: "string"
        searchable: false
        filterable: true
      doc_type:
        description: "文書種別。値は 対応マニュアル・インシデント報告書・商品FAQ のいずれか"
        type: "string"
        searchable: false
        filterable: true
      product_id:
        description: "対象商品ID（P01〜P12）。全商品が対象の文書は ALL"
        type: "string"
        searchable: false
        filterable: true
      inquiry_category:
        description: "対象の問い合わせ分類（商品不良・配送・返品・交換・支払い・使い方・会員・アカウント）"
        type: "string"
        searchable: false
        filterable: true
  code_execution: {}
$$;
```

---
## 2. CoWork に Agent を追加する

CoWork に表示する Agent は、アカウントに 1 つある CoWork オブジェクトに登録します。

```sql
-- CoWork オブジェクトがなければ作成する（すでにあれば何もしない）
CREATE SNOWFLAKE INTELLIGENCE IF NOT EXISTS SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT;
```

```sql
ALTER SNOWFLAKE INTELLIGENCE SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT
    ADD AGENT COWORK_CX_DB.ANALYTICS.cx_agent;
```

作成した Cortex Agent を確認してみましょう。
1. Snowsight の左メニューから **AI » Agent Studio** を開く（別タブで開きます）
2. **CX アシスタント** を選ぶ
3. **Configuration** タブで設定内容を確認する

---
## 3. CoWork で動作を確認する

1. Snowsight の左メニューから **AI » Snowflake CoWork** を開く（ログインが求められた場合は、最初に設定したユーザー、パスワードを入力してください）
2. Agent の選択欄で **CX アシスタント** を選ぶ
3. 次の 3 つを順に質問する

| 質問 | 確認すること |
|---|---|
| 問い合わせ分類別の月次の問い合わせ件数をグラフで見せて | Agent が `cx_analyst` を使い、グラフを表示する。配送が 8 月から、商品不良が 9 月から増えている |
| 9月にコードレス掃除機の問い合わせが増えた原因は？ | Agent が数値を確認したあとに `document_search` を使う。本文に「INC-2026-0915 インシデント報告書」と書き、原因（製造ロット LOT-2607 のバッテリー保護回路の不良）と対策（交換品の先行発送、11 月中旬からの自主交換の案内）を示す |
| CSAT が低かったお客様は、その後も購入している？ | `cx_analyst` で、CSAT 2 以下の問い合わせの 60 日以内の再購入率（約 42%）が、4 以上（約 85%）より低いことを示す。対応マニュアル CS-MAN-DEF のフォロー電話の基準に触れることもある |

> 引用の見出しは「INC-2026-0915（インシデント報告書）コードレス掃除機 CV-200 のバッテリー不具合」の形式です。
> 見出しを選ぶと、元の PDF が CoWork の中で開きます。これは Agent の `stage_path` と `relative_path_column` の設定によるものです。

> 回答の下にある **思考過程（Thinking）** を開くと、Agent がどのツールをどの順で使ったかを確認できます。
> Agent が期待どおりのツールを使わない場合は、Agent の `instructions.orchestration` を見直します。

Part 4 では、この Agent を使って自由に分析し、HTML レポートとダッシュボードを作ります。
