-- =============================================================
-- setup.sql - ハンズオン共通の事前セットアップ
-- 前提: load.sql を実行済みであること
-- =============================================================

-- -----------------------------------------------
-- Step 1. クロスリージョン推論・ウェアハウス
-- -----------------------------------------------
USE ROLE ACCOUNTADMIN;

-- 東京リージョンで未提供のモデル・機能を使えるようにする
ALTER ACCOUNT SET CORTEX_ENABLED_CROSS_REGION = 'ANY_REGION';

-- Model RBAC が有効なアカウントでは、Cortex Search の埋め込みモデルに権限が要る
-- （2026-11-24 にトライアルで "Not authorized to access model" になったため付与する）
GRANT APPLICATION ROLE SNOWFLAKE."CORTEX-MODEL-ROLE-SNOWFLAKE-ARCTIC-EMBED-L-V2.0" TO ROLE ACCOUNTADMIN;

CREATE WAREHOUSE IF NOT EXISTS COWORK_CX_WH
    WAREHOUSE_SIZE      = 'XSMALL'
    AUTO_SUSPEND        = 60
    AUTO_RESUME         = TRUE
    INITIALLY_SUSPENDED = TRUE
    COMMENT             = 'CoWork CX ハンズオン用ウェアハウス';
USE WAREHOUSE COWORK_CX_WH;

-- -----------------------------------------------
-- Step 2. データベース・スキーマ・ステージ
-- -----------------------------------------------
CREATE OR REPLACE DATABASE COWORK_CX_DB
    COMMENT = 'CoWork CX ハンズオン: 演習データ';
CREATE OR REPLACE SCHEMA COWORK_CX_DB.ANALYTICS
    COMMENT = 'CoWork CX ハンズオン: 顧客データ・問い合わせと文書';
USE SCHEMA COWORK_CX_DB.ANALYTICS;

CREATE OR REPLACE STAGE data_stage
    ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE')
    DIRECTORY  = (ENABLE = TRUE)
    COMMENT    = 'CSV 用ステージ';

-- AI_PARSE_DOCUMENT はサーバー側暗号化（SNOWFLAKE_SSE）のステージを推奨
CREATE OR REPLACE STAGE doc_stage
    ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE')
    DIRECTORY  = (ENABLE = TRUE)
    COMMENT    = '対応マニュアル・インシデント報告書・商品FAQ の PDF';

-- -----------------------------------------------
-- Step 3. Git リポジトリからステージへファイルをコピー
-- -----------------------------------------------
-- BEGIN GIT COPY（tests/verify_on_account.sh はこの範囲を PUT に置き換える）
COPY FILES INTO @data_stage
FROM @COWORK_CX_GIT_DB.GIT.cowork_cx_git_repo/branches/main/
PATTERN = 'industries/cx/data/.*[.]csv';

COPY FILES INTO @doc_stage
FROM @COWORK_CX_GIT_DB.GIT.cowork_cx_git_repo/branches/main/industries/cx/docs/;
-- END GIT COPY

ALTER STAGE data_stage REFRESH;
ALTER STAGE doc_stage REFRESH;

-- -----------------------------------------------
-- Step 4. テーブル作成とデータ投入
-- -----------------------------------------------
CREATE OR REPLACE FILE FORMAT csv_format
    TYPE                         = 'CSV'
    SKIP_HEADER                  = 1
    FIELD_OPTIONALLY_ENCLOSED_BY = '"'
    EMPTY_FIELD_AS_NULL          = TRUE
    ENCODING                     = 'UTF8'
    COMMENT                      = 'ヘッダー付き UTF-8 CSV（空欄は NULL）';

CREATE OR REPLACE TABLE customers (
    customer_id         VARCHAR COMMENT '顧客ID（会員ID）',
    prefecture          VARCHAR COMMENT '都道府県',
    region              VARCHAR COMMENT '地域（北海道・東北、関東、中部、関西、中国・四国、九州・沖縄）',
    age_group           VARCHAR COMMENT '年代（20代〜60代以上）',
    member_rank         VARCHAR COMMENT '会員ランク（ブロンズ・シルバー・ゴールド・プラチナ）',
    signup_date         DATE    COMMENT '入会日',
    acquisition_channel VARCHAR COMMENT '獲得チャネル（検索広告・SNS広告・紹介・アプリストア・テレビCM）'
) COMMENT = '顧客プロファイル（CDP の統合顧客マスタ）';

CREATE OR REPLACE TABLE products (
    product_id     VARCHAR COMMENT '商品ID（P01〜P12）',
    product_name   VARCHAR COMMENT '商品名',
    category       VARCHAR COMMENT '商品カテゴリ',
    unit_price_jpy NUMBER  COMMENT '販売単価（円）'
) COMMENT = '商品マスタ';

CREATE OR REPLACE TABLE orders (
    order_id      VARCHAR COMMENT '注文ID',
    customer_id   VARCHAR COMMENT '顧客ID',
    product_id    VARCHAR COMMENT '商品ID',
    order_date    DATE    COMMENT '注文日',
    quantity      NUMBER  COMMENT '数量',
    amount_jpy    NUMBER  COMMENT '注文金額（円）= 単価 × 数量',
    order_channel VARCHAR COMMENT '注文チャネル（スマホアプリ・Webサイト・電話注文）'
) COMMENT = '注文明細（1 注文 1 商品）';

CREATE OR REPLACE TABLE web_sessions (
    session_date DATE    COMMENT '閲覧日',
    customer_id  VARCHAR COMMENT '顧客ID',
    device       VARCHAR COMMENT 'デバイス（スマホ・PC・タブレット）',
    page_views   NUMBER  COMMENT 'ページ閲覧数',
    cart_adds    NUMBER  COMMENT 'カート投入数'
) COMMENT = 'Web・アプリの行動データ（日・顧客・デバイス単位）';

CREATE OR REPLACE TABLE campaigns (
    campaign_id      VARCHAR COMMENT 'キャンペーンID',
    campaign_name    VARCHAR COMMENT 'キャンペーン名',
    campaign_channel VARCHAR COMMENT '配信チャネル（メール・アプリ通知・LINE）',
    sent_date        DATE    COMMENT '配信日',
    target_segment   VARCHAR COMMENT '配信対象（全会員・ゴールド以上・ブロンズ）'
) COMMENT = 'マーケティング施策（キャンペーン）マスタ';

CREATE OR REPLACE TABLE campaign_responses (
    campaign_id VARCHAR COMMENT 'キャンペーンID',
    customer_id VARCHAR COMMENT '顧客ID',
    opened      BOOLEAN COMMENT '開封した',
    clicked     BOOLEAN COMMENT 'クリックした',
    purchased   BOOLEAN COMMENT 'クリックし、配信から 7 日以内に注文した'
) COMMENT = 'キャンペーンの配信対象者ごとの反応';

CREATE OR REPLACE TABLE inquiries (
    inquiry_id             VARCHAR       COMMENT '問い合わせID',
    received_at            TIMESTAMP_NTZ COMMENT '受付日時',
    customer_id            VARCHAR       COMMENT '顧客ID',
    order_id               VARCHAR       COMMENT '関連する注文ID（注文に関係しない問い合わせは NULL）',
    product_id             VARCHAR       COMMENT '関連する商品ID（商品に関係しない問い合わせは NULL）',
    inquiry_channel        VARCHAR       COMMENT '受付チャネル（電話・メール・チャット・問い合わせフォーム）',
    inquiry_category       VARCHAR       COMMENT '問い合わせ分類（商品不良・配送・返品・交換・支払い・使い方・会員・アカウント）',
    summary                VARCHAR       COMMENT '問い合わせ内容の要約',
    handle_time_min        NUMBER        COMMENT '対応時間（分）',
    resolved               BOOLEAN       COMMENT '一次対応で解決した',
    csat                   NUMBER        COMMENT '顧客満足度アンケートの回答（1〜5。未回答は NULL）',
    repurchased_within_60d BOOLEAN       COMMENT '受付日の翌日から 60 日以内に注文した（60 日後がデータ期間を超える場合は NULL）'
) COMMENT = 'カスタマーサポートへの問い合わせ（VOC）';

CREATE OR REPLACE TABLE documents (
    file_name        VARCHAR COMMENT 'PDF のファイル名（doc_stage 上のパス）',
    doc_type         VARCHAR COMMENT '文書種別（対応マニュアル・インシデント報告書・商品FAQ）',
    title            VARCHAR COMMENT '文書タイトル',
    product_id       VARCHAR COMMENT '対象商品ID（全商品が対象の文書は ALL）',
    inquiry_category VARCHAR COMMENT '対象の問い合わせ分類',
    issued_date      DATE    COMMENT '発行日'
) COMMENT = '文書台帳（Part 2 で AI_EXTRACT の結果と照合する正解データ）';

COPY INTO customers          FROM @data_stage/industries/cx/data/customers.csv          FILE_FORMAT = csv_format;
COPY INTO products           FROM @data_stage/industries/cx/data/products.csv           FILE_FORMAT = csv_format;
COPY INTO orders             FROM @data_stage/industries/cx/data/orders.csv             FILE_FORMAT = csv_format;
COPY INTO web_sessions       FROM @data_stage/industries/cx/data/web_sessions.csv       FILE_FORMAT = csv_format;
COPY INTO campaigns          FROM @data_stage/industries/cx/data/campaigns.csv          FILE_FORMAT = csv_format;
COPY INTO campaign_responses FROM @data_stage/industries/cx/data/campaign_responses.csv FILE_FORMAT = csv_format;
COPY INTO inquiries          FROM @data_stage/industries/cx/data/inquiries.csv          FILE_FORMAT = csv_format;
COPY INTO documents          FROM @data_stage/industries/cx/data/documents.csv          FILE_FORMAT = csv_format;

-- -----------------------------------------------
-- Step 5. 確認（件数が 0 のテーブルがなければ成功）
-- -----------------------------------------------
SELECT 'customers' AS table_name, COUNT(*) AS row_count FROM customers
UNION ALL SELECT 'products', COUNT(*) FROM products
UNION ALL SELECT 'orders', COUNT(*) FROM orders
UNION ALL SELECT 'web_sessions', COUNT(*) FROM web_sessions
UNION ALL SELECT 'campaigns', COUNT(*) FROM campaigns
UNION ALL SELECT 'campaign_responses', COUNT(*) FROM campaign_responses
UNION ALL SELECT 'inquiries', COUNT(*) FROM inquiries
UNION ALL SELECT 'documents', COUNT(*) FROM documents
UNION ALL SELECT 'doc_stage (PDF)', COUNT(*) FROM DIRECTORY(@doc_stage);
