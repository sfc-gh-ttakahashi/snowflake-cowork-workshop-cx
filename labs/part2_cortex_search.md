# Part 2 : Cortex Search で文書を検索できるようにする（40分）

## シナリオ

カスタマーサポート部には、対応マニュアル・インシデント報告書・商品FAQ が PDF で保管されています。
オペレーターは問い合わせのたびにこの PDF を開いて、対応方法や障害の経緯を探しています。
この Part では、PDF の本文を検索できるように **Cortex Search Service** を作ります。

Cortex Search Service を作る手順は次のとおりです。

| ステップ | 使う機能 | 出力 |
|---|---|---|
| 1. PDF を解析する | `AI_PARSE_DOCUMENT` | 文書ごとの本文（Markdown） |
| 2. 本文をチャンクに分ける | `SPLIT_TEXT_RECURSIVE_CHARACTER` | 検索の単位となる短い文章 |
| 3. 文書に属性を付ける | `AI_EXTRACT` | 文書種別・対象商品・問い合わせ分類 |
| 4. 検索サービスを作る | `CREATE CORTEX SEARCH SERVICE` | ハイブリッド検索（ベクトル＋キーワード） |

```sql
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE COWORK_CX_WH;
USE SCHEMA COWORK_CX_DB.ANALYTICS;
```

---
## 1. PDF を確認する

```sql
-- doc_stage にある PDF の一覧
SELECT relative_path, size, last_modified
FROM DIRECTORY(@doc_stage)
ORDER BY relative_path;
```

---
## 2. AI_PARSE_DOCUMENT で PDF を解析する

`LAYOUT` モードは、見出しや表の構造を Markdown として残します。

```sql
CREATE OR REPLACE TABLE parsed_docs
    COMMENT = 'PDF を AI_PARSE_DOCUMENT（LAYOUT）で解析した本文'
AS
SELECT
    relative_path AS file_name,
    AI_PARSE_DOCUMENT(
        TO_FILE('@doc_stage', relative_path),
        {'mode': 'LAYOUT'}
    ):content::VARCHAR AS content
FROM DIRECTORY(@doc_stage);

SELECT file_name, LEFT(content, 300) AS preview FROM parsed_docs ORDER BY file_name;
```

> 表が Markdown 形式で抽出されていることを確認してください。

---
## 3. 本文をチャンクに分ける

検索は文書全体ではなく、チャンク（短い文章）単位で行います。
`markdown` を指定すると、見出しの切れ目を優先して分割します。
今回の文書は短いので、チャンクの文字数を 300 文字にしています。実業務の文書では、数百〜千文字程度から試します。

```sql
CREATE OR REPLACE TABLE doc_chunks_raw
    COMMENT = '解析した本文を 300 文字単位（重なり 50 文字）に分割したチャンク'
AS
SELECT
    d.file_name,
    c.index       AS chunk_no,
    c.value::VARCHAR AS chunk
FROM parsed_docs AS d,
    LATERAL FLATTEN(
        input => SNOWFLAKE.CORTEX.SPLIT_TEXT_RECURSIVE_CHARACTER(d.content, 'markdown', 300, 50)
    ) AS c;

SELECT file_name, COUNT(*) AS chunks FROM doc_chunks_raw GROUP BY file_name ORDER BY file_name;
```

---
## 4. AI_EXTRACT で文書に属性を付ける

検索結果を「インシデント報告書だけ」「P07 の文書だけ」に絞り込めるよう、文書ごとに属性を抽出します。

```sql
CREATE OR REPLACE TABLE doc_attributes
    COMMENT = 'AI_EXTRACT で文書の本文から抽出した属性'
AS
SELECT
    file_name,
    r:response:doc_type::VARCHAR         AS doc_type,
    r:response:product_id::VARCHAR       AS product_id,
    r:response:inquiry_category::VARCHAR AS inquiry_category,
    -- LAYOUT モードの解析結果は見出しに # が付くため取り除く
    REGEXP_REPLACE(r:response:title::VARCHAR, '^#+\\s*', '') AS title
FROM (
    SELECT
        file_name,
        AI_EXTRACT(
            text => content,
            responseFormat => {
                'doc_type': '文書種別は何ですか？対応マニュアル・インシデント報告書・商品FAQのいずれかで答えてください',
                'product_id': '対象商品のID（P07 のような形式）は何ですか？全商品が対象の場合は ALL と答えてください',
                'inquiry_category': '対象の問い合わせ分類は何ですか？商品不良・配送・返品・交換・支払い・使い方・会員・アカウントのいずれかで答えてください',
                'title': '文書のタイトルは何ですか？'
            }
        ) AS r
    FROM parsed_docs
);

-- 文書台帳（documents テーブル）と照合する。一致しない行があれば、その文書の本文を確認する
SELECT
    a.file_name,
    a.doc_type, d.doc_type AS expected_doc_type,
    a.product_id, d.product_id AS expected_product_id,
    a.inquiry_category, d.inquiry_category AS expected_inquiry_category,
    (a.doc_type = d.doc_type AND a.product_id = d.product_id AND a.inquiry_category = d.inquiry_category) AS matched
FROM doc_attributes AS a
JOIN documents AS d ON d.file_name = a.file_name
ORDER BY a.file_name;
```

---
## 5. Cortex Search Service を作る

`ATTRIBUTES` に指定した列で、検索結果を絞り込めるようになります。
埋め込みモデルには、日本語に対応した `snowflake-arctic-embed-l-v2.0` を使います。

```sql
CREATE OR REPLACE TABLE doc_chunks
    COMMENT = 'Cortex Search の検索対象（チャンクと属性）'
AS
WITH labeled AS (
    SELECT
        a.*,
        REPLACE(a.file_name, '.pdf', '') AS doc_no
    FROM doc_attributes AS a
)
SELECT
    c.file_name,
    c.chunk_no,
    l.doc_no,
    -- 引用に表示する見出し。文書番号・文書種別・タイトルを並べる（タイトルに含まれる文書番号は除く）
    l.doc_no || '（' || l.doc_type || '）' || TRIM(REPLACE(REPLACE(l.title, l.doc_no, ''), 'インシデント報告書', '')) AS doc_label,
    l.doc_type,
    l.product_id,
    l.inquiry_category,
    -- 先頭に見出しを付けると、チャンク単体でも何の文書か分かる
    '【' || doc_label || '】' || CHR(10) || c.chunk AS chunk
FROM doc_chunks_raw AS c
JOIN labeled AS l ON l.file_name = c.file_name;

-- 見出しを確認する
SELECT DISTINCT doc_label FROM doc_chunks ORDER BY doc_label;

CREATE OR REPLACE CORTEX SEARCH SERVICE cx_doc_search
    ON chunk
    ATTRIBUTES doc_type, product_id, inquiry_category
    WAREHOUSE = COWORK_CX_WH
    TARGET_LAG = '1 day'
    EMBEDDING_MODEL = 'snowflake-arctic-embed-l-v2.0'
    COMMENT = '対応マニュアル・インシデント報告書・商品FAQ の検索'
AS
SELECT chunk, file_name, chunk_no, doc_no, doc_label, doc_type, product_id, inquiry_category
FROM doc_chunks;
```

> `file_name` は doc_stage 上の PDF のパスです。Part 3 で Agent に渡すと、CoWork の引用から元の PDF を開けるようになります。

---
## 6. 検索を試す

```sql
-- 自然文で検索する
SELECT PARSE_JSON(
    SNOWFLAKE.CORTEX.SEARCH_PREVIEW(
        'COWORK_CX_DB.ANALYTICS.CX_DOC_SEARCH',
        '{"query": "揃除機のバッテリーが充電できない", "columns": ["doc_label", "chunk"], "limit": 3}'
    )
):results AS results;
```

```sql
-- 属性で絞り込む（インシデント報告書だけを対象にする）
SELECT PARSE_JSON(
    SNOWFLAKE.CORTEX.SEARCH_PREVIEW(
        'COWORK_CX_DB.ANALYTICS.CX_DOC_SEARCH',
        '{"query": "荷物がなかなか届かない", "columns": ["doc_label", "doc_type", "chunk"],
          "filter": {"@eq": {"doc_type": "インシデント報告書"}}, "limit": 3}'
    )
):results AS results;
```

> **間に合わなかった場合:** `industries/cx/search_answer.sql` を「すべて実行」すると、
> この Part の手順 2〜5 を一括で実行できます。
