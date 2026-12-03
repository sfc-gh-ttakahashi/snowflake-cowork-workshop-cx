-- =============================================================
-- semantic_view_answer.sql - Part 1 の正解例
-- CoCo で作成できなかった場合、または Part 2 以降に追いつく場合に実行する
-- =============================================================
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE COWORK_CX_WH;
USE SCHEMA COWORK_CX_DB.ANALYTICS;

CREATE OR REPLACE SEMANTIC VIEW cx_semantic_view
  TABLES (
    customers AS COWORK_CX_DB.ANALYTICS.CUSTOMERS
      PRIMARY KEY (customer_id)
      WITH SYNONYMS = ('顧客', '会員', 'お客様')
      COMMENT = '顧客プロファイル（CDP の統合顧客マスタ）',
    products AS COWORK_CX_DB.ANALYTICS.PRODUCTS
      PRIMARY KEY (product_id)
      WITH SYNONYMS = ('商品', '品目', 'SKU')
      COMMENT = '商品マスタ',
    orders AS COWORK_CX_DB.ANALYTICS.ORDERS
      PRIMARY KEY (order_id)
      WITH SYNONYMS = ('注文', '購買', '売上')
      COMMENT = '注文明細（1 注文 1 商品）',
    web_sessions AS COWORK_CX_DB.ANALYTICS.WEB_SESSIONS
      WITH SYNONYMS = ('行動データ', 'アクセスログ', '閲覧')
      COMMENT = 'Web・アプリの行動データ（日・顧客・デバイス単位）',
    campaigns AS COWORK_CX_DB.ANALYTICS.CAMPAIGNS
      PRIMARY KEY (campaign_id)
      WITH SYNONYMS = ('キャンペーン', '施策', '配信')
      COMMENT = 'マーケティング施策（キャンペーン）マスタ',
    campaign_responses AS COWORK_CX_DB.ANALYTICS.CAMPAIGN_RESPONSES
      WITH SYNONYMS = ('キャンペーン反応', '配信結果')
      COMMENT = 'キャンペーンの配信対象者ごとの反応',
    inquiries AS COWORK_CX_DB.ANALYTICS.INQUIRIES
      PRIMARY KEY (inquiry_id)
      WITH SYNONYMS = ('問い合わせ', 'VOC', 'お客様の声', 'クレーム', 'コンタクト')
      COMMENT = 'カスタマーサポートへの問い合わせ'
  )
  -- inquiries (order_id) から orders への関係は定義しない。
  -- inquiries から customers への経路が 2 本になり、地域別・ランク別の集計がエラーになるため
  RELATIONSHIPS (
    orders_to_customers       AS orders (customer_id)             REFERENCES customers,
    orders_to_products        AS orders (product_id)              REFERENCES products,
    inquiries_to_customers    AS inquiries (customer_id)          REFERENCES customers,
    inquiries_to_products     AS inquiries (product_id)           REFERENCES products,
    web_sessions_to_customers AS web_sessions (customer_id)       REFERENCES customers,
    responses_to_campaigns    AS campaign_responses (campaign_id) REFERENCES campaigns,
    responses_to_customers    AS campaign_responses (customer_id) REFERENCES customers
  )
  FACTS (
    orders.amount_jpy        AS amount_jpy COMMENT = '注文金額（円）',
    orders.quantity          AS quantity   COMMENT = '数量',
    web_sessions.page_views  AS page_views COMMENT = 'ページ閲覧数',
    web_sessions.cart_adds   AS cart_adds  COMMENT = 'カート投入数',
    inquiries.handle_time_min AS handle_time_min COMMENT = '対応時間（分）',
    inquiries.csat_score     AS csat COMMENT = 'CSAT（1〜5。未回答は NULL）',
    inquiries.low_csat_flag  AS IFF(csat IS NULL, NULL, IFF(csat <= 2, 1, 0)) COMMENT = 'CSAT が 2 以下なら 1（未回答は NULL）',
    inquiries.resolved_flag  AS IFF(resolved, 1, 0) COMMENT = '一次対応で解決したら 1',
    inquiries.repurchase_flag AS IFF(repurchased_within_60d IS NULL, NULL, IFF(repurchased_within_60d, 1, 0))
      COMMENT = '60 日以内に再購入したら 1（判定できない場合は NULL）',
    campaign_responses.opened_flag    AS IFF(opened, 1, 0)    COMMENT = '開封したら 1',
    campaign_responses.clicked_flag   AS IFF(clicked, 1, 0)   COMMENT = 'クリックしたら 1',
    campaign_responses.purchased_flag AS IFF(purchased, 1, 0) COMMENT = '購入したら 1'
  )
  DIMENSIONS (
    -- ディメンション名は列名と揃える。別名にすると Cortex Analyst が元の列名で SQL を作り、エラーになる
    customers.customer_id   AS customer_id   COMMENT = '顧客ID',
    customers.prefecture    AS prefecture    WITH SYNONYMS = ('都道府県') COMMENT = '都道府県',
    customers.region        AS region        WITH SYNONYMS = ('地域', 'エリア') COMMENT = '地域（北海道・東北、関東、中部、関西、中国・四国、九州・沖縄）',
    customers.age_group     AS age_group     WITH SYNONYMS = ('年代', '年齢層') COMMENT = '年代',
    customers.member_rank   AS member_rank   WITH SYNONYMS = ('会員ランク', 'ロイヤルティランク') COMMENT = '会員ランク（ブロンズ・シルバー・ゴールド・プラチナ）',
    customers.signup_date   AS signup_date   WITH SYNONYMS = ('入会日') COMMENT = '入会日',
    customers.acquisition_channel AS acquisition_channel WITH SYNONYMS = ('獲得チャネル', '流入元') COMMENT = '獲得チャネル',
    products.product_id     AS product_id    COMMENT = '商品ID（P01〜P12）',
    products.product_name   AS product_name  WITH SYNONYMS = ('商品名') COMMENT = '商品名',
    products.category       AS category      WITH SYNONYMS = ('商品カテゴリ') COMMENT = '商品カテゴリ',
    orders.order_date       AS order_date    WITH SYNONYMS = ('注文日', '購入日') COMMENT = '注文日',
    orders.order_month      AS DATE_TRUNC('MONTH', order_date) WITH SYNONYMS = ('注文月', '購入月') COMMENT = '注文月',
    orders.order_channel    AS order_channel WITH SYNONYMS = ('注文チャネル', '購入チャネル') COMMENT = '注文チャネル（スマホアプリ・Webサイト・電話注文）',
    web_sessions.session_date  AS session_date WITH SYNONYMS = ('閲覧日') COMMENT = '閲覧日',
    web_sessions.session_month AS DATE_TRUNC('MONTH', session_date) COMMENT = '閲覧月',
    web_sessions.device     AS device        WITH SYNONYMS = ('デバイス', '端末') COMMENT = 'デバイス（スマホ・PC・タブレット）',
    campaigns.campaign_name AS campaign_name WITH SYNONYMS = ('キャンペーン名', '施策名') COMMENT = 'キャンペーン名',
    campaigns.campaign_channel AS campaign_channel WITH SYNONYMS = ('配信チャネル') COMMENT = '配信チャネル（メール・アプリ通知・LINE）',
    campaigns.sent_date     AS sent_date     WITH SYNONYMS = ('配信日') COMMENT = '配信日',
    campaigns.target_segment AS target_segment WITH SYNONYMS = ('配信対象', 'セグメント') COMMENT = '配信対象（全会員・ゴールド以上・ブロンズ）',
    inquiries.received_at   AS received_at   WITH SYNONYMS = ('受付日時') COMMENT = '問い合わせの受付日時',
    inquiries.received_date AS DATE(received_at) WITH SYNONYMS = ('受付日') COMMENT = '問い合わせの受付日',
    inquiries.received_month AS DATE_TRUNC('MONTH', received_at) WITH SYNONYMS = ('受付月') COMMENT = '問い合わせの受付月',
    inquiries.inquiry_channel AS inquiry_channel WITH SYNONYMS = ('受付チャネル', '問い合わせチャネル') COMMENT = '受付チャネル（電話・メール・チャット・問い合わせフォーム）',
    inquiries.inquiry_category AS inquiry_category WITH SYNONYMS = ('問い合わせ分類', '問い合わせ種別', 'カテゴリ')
      COMMENT = '問い合わせ分類（商品不良・配送・返品・交換・支払い・使い方・会員・アカウント）',
    inquiries.summary       AS summary       WITH SYNONYMS = ('問い合わせ内容', '用件') COMMENT = '問い合わせ内容の要約',
    inquiries.csat          AS csat          WITH SYNONYMS = ('満足度', '顧客満足度') COMMENT = 'CSAT の回答値（1〜5）'
  )
  METRICS (
    customers.customer_count AS COUNT(customers.customer_id) WITH SYNONYMS = ('会員数', '顧客数') COMMENT = '顧客数',
    orders.total_sales     AS SUM(orders.amount_jpy) WITH SYNONYMS = ('売上', '売上高', '購入金額') COMMENT = '売上（円）',
    orders.order_count     AS COUNT(orders.order_id) WITH SYNONYMS = ('注文数', '注文件数') COMMENT = '注文件数',
    orders.buyer_count     AS COUNT(DISTINCT orders.customer_id) WITH SYNONYMS = ('購入者数') COMMENT = '購入した顧客の数',
    orders.avg_order_value AS SUM(orders.amount_jpy) / NULLIF(COUNT(orders.order_id), 0) WITH SYNONYMS = ('客単価', '平均注文金額') COMMENT = '1 注文あたりの平均金額（円）',
    web_sessions.total_page_views AS SUM(web_sessions.page_views) WITH SYNONYMS = ('PV', '閲覧数') COMMENT = 'ページ閲覧数の合計',
    web_sessions.total_cart_adds  AS SUM(web_sessions.cart_adds) WITH SYNONYMS = ('カート投入数') COMMENT = 'カート投入数の合計',
    inquiries.inquiry_count     AS COUNT(inquiries.inquiry_id) WITH SYNONYMS = ('問い合わせ件数', '入電数', 'コンタクト数') COMMENT = '問い合わせ件数',
    inquiries.avg_csat          AS AVG(inquiries.csat_score) WITH SYNONYMS = ('CSAT', '平均満足度') COMMENT = 'CSAT の平均（1〜5。未回答を除く）',
    inquiries.low_csat_rate     AS AVG(inquiries.low_csat_flag) WITH SYNONYMS = ('不満率', '低評価率') COMMENT = 'CSAT が 2 以下の回答の割合（0〜1）',
    inquiries.avg_handle_time   AS AVG(inquiries.handle_time_min) WITH SYNONYMS = ('平均対応時間', 'AHT') COMMENT = '平均対応時間（分）',
    inquiries.resolution_rate   AS AVG(inquiries.resolved_flag) WITH SYNONYMS = ('一次解決率', 'FCR') COMMENT = '一次対応で解決した割合（0〜1）',
    inquiries.repurchase_rate_60d AS AVG(inquiries.repurchase_flag) WITH SYNONYMS = ('再購入率', 'リピート率')
      COMMENT = '問い合わせから 60 日以内に再購入した割合（0〜1。判定できない問い合わせを除く）',
    campaign_responses.delivered_count AS COUNT(campaign_responses.customer_id) WITH SYNONYMS = ('配信数') COMMENT = '配信数',
    campaign_responses.open_rate  AS AVG(campaign_responses.opened_flag) WITH SYNONYMS = ('開封率') COMMENT = '開封率（0〜1）',
    campaign_responses.click_rate AS AVG(campaign_responses.clicked_flag) WITH SYNONYMS = ('クリック率', 'CTR') COMMENT = 'クリック率（0〜1）',
    campaign_responses.cvr        AS AVG(campaign_responses.purchased_flag) WITH SYNONYMS = ('コンバージョン率', '購入率', 'CVR') COMMENT = '配信数に対する購入の割合（0〜1）'
  )
  COMMENT = 'CX ハンズオン: 顧客・購買・行動・施策・問い合わせの分析用セマンティックビュー'
  AI_SQL_GENERATION '日本語で質問されることを前提とする。率の指標（low_csat_rate、resolution_rate、repurchase_rate_60d、open_rate、click_rate、cvr）は 0〜1 の比率なので、回答では百分率に直して示す。CSAT は 1〜5 の平均で示す。期間の指定がない場合は 2026-04-01〜2026-10-31 の全期間を対象にする。'
  AI_VERIFIED_QUERIES (
    monthly_inquiries_by_category AS (
      QUESTION '問い合わせ分類別の月次の問い合わせ件数を教えて'
      SQL 'SELECT DATE_TRUNC(''MONTH'', i.received_at) AS received_month, i.inquiry_category,
             COUNT(i.inquiry_id) AS inquiry_count
           FROM __inquiries AS i
           GROUP BY 1, 2
           ORDER BY 1, 2'
    )
  );

-- 動作確認: コードレス掃除機 CV-200（P07）の商品不良の問い合わせ件数（9 月以降に増えていれば正しい）
SELECT * FROM SEMANTIC_VIEW(
    cx_semantic_view
    DIMENSIONS inquiries.received_month, products.product_id
    METRICS inquiries.inquiry_count
    WHERE products.product_id = 'P07' AND inquiries.inquiry_category = '商品不良'
) ORDER BY received_month;
