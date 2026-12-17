# サポート対応ワークベンチ

CX 担当者が、問い合わせの優先順・顧客の状況・対応手順を 1 画面で確認し、返信と記録を連続して行うための App Runtime アプリです。データは `COWORK_CX_DB` の分析テーブル（`ANALYTICS`）と、アプリ用の書き込みテーブル（`APP`）を使います。

## Design brief

- **Who and when:** 電話・チャットの一次対応担当。未対応の問い合わせを 1 件ずつ処理している最中。
- **The one question:** 「次にどの問い合わせから、何をすればよいか」。案件の見出しの下に「次にやること」を一文で出す。
- **Focal element:** 中央の案件ヘッダーと「次にやること」欄。左のキューは優先順と理由の札で判断を助ける。
- **Direction:** 紙の作業台。地色は温かい紙色（#f4f1ea）、文字はインク色、強調は深い青緑（#0e5f5b）の 1 色だけ。ダークも同じ構造で切り替える。装飾用の色や影は使わない。
- **Signature detail:** 優先度の理由を札で表示する（「CSAT 1」「フォロー期限を 2 日過ぎ」「インシデント該当」）。「なぜこの順か」が一目で分かる。
- **Next step:** 返信文を作成（AI 下書きか、根拠からの挿入）→ 状況を選ぶ → 「記録して次へ」で次の問い合わせへ自動移動。キーボードは j / k と Ctrl（⌘）+ Enter。
- **Trust:** 数値の基準日は画面上部に表示（デモデータの最終日 2026-10-31）。根拠は資料名・発行日つきで示す。AI の下書きは根拠の抜粋だけを使うよう指示し、送信前に人が編集する。

## 画面構成

| 領域 | 内容 |
|---|---|
| 左: キュー | 未対応の問い合わせを優先順に表示。絞り込み（すべて / CSAT 2 以下 / 要フォロー / インシデント該当） |
| 中央: 対応 | 次にやること、顧客の状況（会員ランク・累計購入）、履歴。返信フォーム（対応状況、返信文、担当者、メモ）は下部に固定 |
| 右: 根拠 | 関連するインシデント報告書（本文つき。1 件目は展開）と、Cortex Search で引いた対応マニュアル・FAQ（返信文に挿入できる） |

広い画面では画面の高さに収め、ペインごとにスクロールします。狭い画面では「キュー / 対応 / 根拠」の切り替えタブになります。

## 業務ルール（`lib/workbench/rules.ts`）

- 優先度: CSAT が低いほど高い。未解決、インシデント該当、フォロー期限の超過・接近、受付からの経過時間を加点。
- フォロー期限: CSAT 2 以下は受付日から 3 営業日後（土日を除く。祝日は未考慮）。記録時に未完了のフォローがなければ `APP.followups` に登録。
- インシデント該当: 商品（または全商品対象 `ALL`）と分類が一致し、受付日が発行日以降のもの。

## データ

- 読み取り（owner's rights）: `COWORK_CX_DB.ANALYTICS` の `inquiries`、`customers`、`orders`、`products`、`documents`、`parsed_docs`（インシデント本文）、Cortex Search サービス `CX_DOC_SEARCH`
- 書き込み: `COWORK_CX_DB.APP.case_actions`（追記のみ。最新行がその問い合わせの状態）、`COWORK_CX_DB.APP.followups`（DDL は `industries/cx/app_schema.sql`）
- 基準日は `MAX(inquiries.received_at)`。実行日ではなくデータの最終日を使う。

## API

| ルート | メソッド | 内容 |
|---|---|---|
| `/api/workbench/queue` | GET | 未対応の問い合わせを優先順で返す（上位 100 件） |
| `/api/workbench/inquiries/[id]` | GET | 詳細（顧客、インシデント、マニュアル検索結果） |
| `/api/workbench/draft` | POST | `SNOWFLAKE.CORTEX.COMPLETE`（`claude-sonnet-4-5`）で返信文の下書きを作成 |
| `/api/workbench/actions` | POST | 対応記録の追記と、必要なフォロー期限の登録 |

書き込みは owner's rights で行うため、対応者（`assignee`）は入力欄の値をそのまま記録する。呼び出し元ユーザーの特定は未対応。

## 開発

```bash
npm install
npx vitest run     # 業務ルール・表示ロジック・API 周辺のテスト
npm run build      # デプロイと同じ型チェックとビルド
```

ローカルの `next dev` では Snowflake への接続に CLI の既定プロファイルを使う（`lib/snowflake.ts`）。

## デプロイ

```bash
snow app deploy --connection <接続名>
```

`app.yml` は `version: 2`。`health_check: /status` は `app/status/route.ts` を指す。

## テスト

- `__tests__/lib/workbench/rules.test.ts`: フォロー期限（週末をまたぐ場合を含む）、優先度、インシデント該当、理由ラベル
- `__tests__/lib/workbench/view.test.ts`: キューの絞り込み、記録後の移動先、「次にやること」
- `__tests__/lib/workbench/draft.test.ts`: 下書きの指示文（根拠の有無を含む）

## 既知の制限

- 管理者向けの集計タブは未実装（計画に含むが、今回の範囲外）。
- 対応者の自動特定は未実装。担当者は手入力。
- 書き込みは owner's rights。行アクセスの制御が必要になった場合は caller's rights への切り替えを検討する。
- 祝日はフォロー期限の計算に含めていない。
