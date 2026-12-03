# Part 1 : Semantic View を CoCo で作る（30分）

## シナリオ

あなたは通販会社「くらしモール」の **CX（カスタマーエクスペリエンス）推進チームのデータ担当者** です。
くらしモールは、会員・注文・Web とアプリの行動・キャンペーンの反応を、顧客 ID で結び付けて 1 か所に集めています。
顧客データを顧客 ID で統合して 1 か所に集める仕組みを、CDP（Customer Data Platform）と呼びます。
さらに、カスタマーサポートへの問い合わせ（VOC: Voice of Customer）も同じ顧客 ID で記録しています。

顧客 ID で結び付けると、次のような問いに答えられます。

- どの商品・どの地域で、問い合わせが増えているか
- 満足度（CSAT）が低かったお客様は、その後も購入を続けているか
- どのキャンペーンが、どの会員ランクの購入につながったか

一方で、「CSAT」「再購入率」「CVR」などの指標の定義は、担当者ごとの Excel の中にしかありません。
この Part では、AI がデータの意味を理解できるように **Semantic View（セマンティックビュー）** を作ります。
Semantic View は、テーブルの意味、テーブル同士の関係、指標の計算式、同義語を定義するオブジェクトです。
CoWork はこの定義をもとに、自然言語の質問を SQL に変換します。

| テーブル | 内容 | 件数 |
|---|---|---|
| `customers` / `products` | 顧客プロファイル・商品のマスタ | 3,000 / 12 |
| `orders` | 注文明細（2026-04〜10） | 19,354 |
| `web_sessions` | Web・アプリの行動データ（日・顧客・デバイス単位） | 33,994 |
| `campaigns` / `campaign_responses` | キャンペーンと、配信対象者ごとの反応 | 12 / 18,119 |
| `inquiries` | 問い合わせ（分類・要約・対応時間・CSAT・60 日以内の再購入） | 2,433 |

```sql
-- コンテキスト設定
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE COWORK_CX_WH;
USE SCHEMA COWORK_CX_DB.ANALYTICS;
```

---
## 1. データを確認する

```sql
-- 問い合わせ分類別の件数と CSAT の平均
SELECT
    inquiry_category,
    COUNT(*)            AS inquiry_count,
    ROUND(AVG(csat), 2) AS avg_csat
FROM inquiries
GROUP BY inquiry_category
ORDER BY inquiry_count DESC;
```

```sql
-- 1 人の顧客の注文と問い合わせを時系列で並べる（CDP で顧客を 1 人ずつ見る例）
WITH target AS (
    SELECT customer_id FROM inquiries WHERE csat = 1 ORDER BY received_at LIMIT 1
)
SELECT 'order' AS event, o.order_date::TIMESTAMP_NTZ AS event_at, p.product_name AS detail
FROM orders AS o JOIN products AS p ON p.product_id = o.product_id
WHERE o.customer_id = (SELECT customer_id FROM target)
UNION ALL
SELECT 'inquiry', i.received_at, i.inquiry_category || ': ' || i.summary || '（CSAT ' || COALESCE(i.csat::VARCHAR, '未回答') || '）'
FROM inquiries AS i
WHERE i.customer_id = (SELECT customer_id FROM target)
ORDER BY event_at;
```

---
## 2. CoCo に Semantic View の作成を依頼する

1. Snowsight の左メニューから **Projects » Workspaces** を開く
2. 画面右側の **CoCo** のパネルを開く
3. 次の依頼文を貼り付けて送信する

```text
COWORK_CX_DB.ANALYTICS の customers, products, orders, web_sessions, campaigns, campaign_responses, inquiries の
7 テーブルから、CX 分析に使うセマンティックビュー cx_semantic_view を作成してください。

- 指標: 売上、注文件数、問い合わせ件数、CSAT の平均、CSAT が 2 以下の割合、平均対応時間、
  60 日以内の再購入率（repurchased_within_60d が TRUE の割合。NULL は除く）、キャンペーンの開封率・クリック率・CVR
- 問い合わせ件数の指標名は inquiry_count にし、inquiries テーブルに定義する
- inquiries テーブルに、受付月のディメンション received_month（DATE_TRUNC('MONTH', received_at)）を作る
- 同義語: CX の現場用語（例: 問い合わせ = VOC、クレーム、CSAT = 満足度）を付ける
- inquiries から customers への結合経路は 1 本にする（inquiries から orders への関係は作らない）
- 作成前に定義を見せて、確認を取ってから作成する
```

> CoCo の出力は受講者ごとに少しずつ違います。CoCo が提示した定義を読み、
> 指標の計算式と、テーブル同士の関係が正しいかを確認してから作成を承認してください。

> **CoCo で作成できなかった場合:** `industries/cx/semantic_view_answer.sql` を開いて「すべて実行」すると、
> 正解例の Semantic View を作成できます。

---
## 3. Semantic Studio で定義を確認・修正する

Semantic Studio は、Semantic View を Workspaces 上の YAML ファイル（`.sv.yaml`）として作成・編集する機能です。
AI » アナリスト の一覧から Semantic View を選ぶと、Workspaces でこのファイルが開きます。CoCo との対話でもフォームでも編集できます。

1. 左メニューの **AI » アナリスト** を開く
2. 一覧の上部で、データベースとスキーマを次のように選ぶ（選ぶ前は、一覧に Semantic View が表示されません）

   | 項目 | 選ぶ値 |
   |---|---|
   | データベース | `COWORK_CX_DB` |
   | スキーマ | `ANALYTICS` |

3. 一覧に出た `CX_SEMANTIC_VIEW` を選ぶ
   （Workspaces の CoCo に「Semantic Studio で開いて」と頼んでも、CoCo は画面を開けません）
4. 「ワークスペースで開く」が表示されたら、「snowflake-cowork-workshop-cx」を選ぶ
5. 開いた YAML ファイル（`.sv.yaml`）で、次の 3 点を確認する。`Cmd + F`（Windows は `Ctrl + F`）で検索語を入れると見つけやすい

   | 確認すること | YAML の場所 | 検索語 | 正しい状態の例 |
   |---|---|---|---|
   | inquiries と customers の結合 | ファイル末尾の `relationships:` | `left_table: INQUIRIES` | `right_table: CUSTOMERS` の関係があり、`left_column` と `right_column` がどちらも `CUSTOMER_ID`。`right_table: ORDERS` の関係はない |
   | 再購入率の式 | `tables:` の `- name: INQUIRIES` の下にある `metrics:` | `再購入率` | `expr:` が、`repurchased_within_60d` が TRUE の件数を、NULL を除いた件数で割る式になっている。例: `AVG(IFF(inquiries.repurchased_within_60d, 1, 0))` |
   | 現場用語の同義語 | テーブル・ディメンション・指標ごとの `synonyms:` | `VOC` | `- name: INQUIRIES` の `synonyms:` に `- VOC` がある |

   ```yaml
   # 例: 再購入率の指標（INQUIRIES テーブルの metrics の中）
   metrics:
     - name: REPURCHASE_RATE_60D
       synonyms:
         - 再購入率
       expr: "AVG(IFF(inquiries.repurchased_within_60d, 1, 0))"

   # 例: 結合（ファイル末尾の relationships の中）
   relationships:
     - name: INQUIRIES_TO_CUSTOMERS
       left_table: INQUIRIES
       right_table: CUSTOMERS
       relationship_columns:
         - left_column: CUSTOMER_ID
           right_column: CUSTOMER_ID
   ```

   > 指標や関係の `name` は、CoCo が付けるので受講者ごとに違います。名前ではなく、`expr` と `left_table` / `right_table` の中身で判断してください。
   > `IFF(x, 1, 0)` は、x が NULL のときも 0 を返します。この書き方の場合は `IFF(x IS NULL, NULL, IFF(x, 1, 0))` に直すか、
   > `COUNT_IF(x) / NULLIF(COUNT(x), 0)` の形に直すと、判定できない問い合わせが分母から外れます。
   > `INQUIRIES` から `ORDERS` への関係（`left_table: INQUIRIES`、`right_table: ORDERS`）がある場合は、その関係を削除します。
   > この関係が残っていると、`INQUIRIES` から `CUSTOMERS` への経路が 2 本になり、地域別・会員ランク別の集計がエラーになります。

   画面で見つけられない場合は、次のセルの SQL でも確認できます。

```sql
-- 関係・指標・同義語だけを表示する
DESCRIBE SEMANTIC VIEW COWORK_CX_DB.ANALYTICS.CX_SEMANTIC_VIEW
  ->> SELECT "object_kind", "object_name", "parent_entity", "property", "property_value"
      FROM $1
      WHERE "object_kind" IN ('RELATIONSHIP', 'METRIC') OR "property" = 'SYNONYMS'
      ORDER BY "object_kind", "object_name";
```

| 確認すること | 結果の見方 |
|---|---|
| inquiries と customers の結合 | `object_kind` が `RELATIONSHIP`、`parent_entity` が `INQUIRIES` の行で、`REF_TABLE` が `CUSTOMERS`、`FOREIGN_KEY` と `REF_KEY` が `["CUSTOMER_ID"]` |
| 再購入率の式 | `object_kind` が `METRIC` の行で、`property` が `EXPRESSION` の `property_value` |
| 現場用語の同義語 | `property` が `SYNONYMS` の行の `property_value` |

続けて、Semantic Studio の画面に戻ります。

6. 足りない同義語を 1 つ手で追加する（例: `- name: INQUIRIES` の `synonyms:` に `- 苦情` を足す）
7. トップバーの **Deploy** を選び、差分を確認して Snowflake に反映する

> Snowflake のドキュメントは、同義語を AI に自動生成させず、現場の用語・略語・旧名称を人が登録することを勧めています。
> 自動生成した同義語は、回答の精度を下げることが多いためです。

> 新しい Semantic View は、Workspaces の **Add new » Semantic View** からも作れます。
> この操作で開くウィザード（Semantic View Autopilot）では、SQL クエリや Tableau・Power BI のファイルを元に定義を作れます。

---
## 4. 動作を確認する

次のセルが `invalid identifier 'INQUIRIES.RECEIVED_MONTH'` になる場合は、Semantic View に受付月のディメンションがありません。
CoCo に「cx_semantic_view の inquiries テーブルに、DATE_TRUNC('MONTH', received_at) のディメンション received_month を追加して」と依頼してから、もう一度実行してください。
`INQUIRIES.INQUIRY_COUNT` で同じエラーになる場合は、問い合わせ件数の指標名を手順 3 の SQL で確かめ、クエリの `inquiry_count` をその名前に置き換えてください。

```sql
-- コードレス掃除機 CV-200（P07）の商品不良の問い合わせ件数。9 月以降に増えていれば、定義は正しい
SELECT * FROM SEMANTIC_VIEW(
    cx_semantic_view
    DIMENSIONS inquiries.received_month, products.product_id
    METRICS inquiries.inquiry_count
    WHERE products.product_id = 'P07' AND inquiries.inquiry_category = '商品不良'
) ORDER BY received_month;
```

CoCo のパネルで、次の質問を日本語で試してください。CoCo は Semantic View を使って SQL を作ります。

- cx_semantic_view を使って、地域別・月別の配送の問い合わせ件数を教えて
- cx_semantic_view を使って、CSAT が 2 以下だった問い合わせと 4 以上だった問い合わせで、60 日以内の再購入率を比べて

> 問い合わせが 9 月に増えた **理由** と、その **対応方法** は、構造化データだけでは分かりません。
> 理由はインシデント報告書（PDF）に、対応方法は対応マニュアルと商品 FAQ（PDF）に書かれています。
> Part 2 では、この PDF を検索できるようにします。
