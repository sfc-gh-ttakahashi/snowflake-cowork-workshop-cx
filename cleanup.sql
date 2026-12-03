-- =============================================================
-- cleanup.sql - ハンズオンで作成したオブジェクトの削除
-- トライアルのクレジットを残したい場合に実行してください。
-- =============================================================
USE ROLE ACCOUNTADMIN;

-- CoWork から Agent を外してから削除する
ALTER SNOWFLAKE INTELLIGENCE SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT
    DROP AGENT COWORK_CX_DB.ANALYTICS.cx_agent;

DROP DATABASE IF EXISTS COWORK_CX_DB;
DROP DATABASE IF EXISTS COWORK_CX_GIT_DB;
DROP WAREHOUSE IF EXISTS COWORK_CX_WH;
DROP API INTEGRATION IF EXISTS cowork_cx_git_integration;
