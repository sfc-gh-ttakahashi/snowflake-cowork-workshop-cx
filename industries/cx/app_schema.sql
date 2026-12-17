-- app_schema.sql - サポート対応ワークベンチ（App Runtime アプリ）用の書き込みテーブル
-- 既存の分析テーブル（COWORK_CX_DB.ANALYTICS）は変更しない。アプリが書くものは APP スキーマに分ける。

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE COWORK_CX_WH;

CREATE SCHEMA IF NOT EXISTS COWORK_CX_DB.APP
    COMMENT = 'サポート対応ワークベンチ（App Runtime）が読み書きするテーブル';
USE SCHEMA COWORK_CX_DB.APP;

CREATE TABLE IF NOT EXISTS case_actions (
    action_id    NUMBER AUTOINCREMENT COMMENT '対応記録ID',
    inquiry_id   VARCHAR       COMMENT '問い合わせID（ANALYTICS.inquiries.inquiry_id）',
    status       VARCHAR       COMMENT '対応状況（対応中・返信済み・エスカレーション・完了）',
    assignee     VARCHAR       COMMENT '担当者（Snowflake のユーザー名）',
    note         VARCHAR       COMMENT '対応メモ',
    reply_draft  VARCHAR       COMMENT '送信した返信文',
    created_at   TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP() COMMENT '記録日時'
) COMMENT = '問い合わせごとの対応記録。追記のみで、最新の行がその問い合わせの現在の状態';

CREATE TABLE IF NOT EXISTS followups (
    followup_id  NUMBER AUTOINCREMENT COMMENT 'フォローID',
    inquiry_id   VARCHAR       COMMENT '問い合わせID（ANALYTICS.inquiries.inquiry_id）',
    due_date     DATE          COMMENT 'フォロー期限',
    reason       VARCHAR       COMMENT 'フォローが必要な理由（例: CSAT 2 以下）',
    done         BOOLEAN DEFAULT FALSE COMMENT 'フォロー完了',
    done_at      TIMESTAMP_NTZ COMMENT '完了日時',
    created_at   TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP() COMMENT '作成日時'
) COMMENT = '低 CSAT などで必要になったフォロー連絡のタスク';
