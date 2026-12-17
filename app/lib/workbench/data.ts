/**
 * 対応ワークベンチのデータアクセス。サーバー専用（lib/snowflake を読むため）。
 * 分析テーブルは COWORK_CX_DB.ANALYTICS、書き込みは COWORK_CX_DB.APP（app_schema.sql）。
 */

import { snowflake } from '@/lib/snowflake';
import { followupDueDate, matchIncidents, priorityScore, type Incident } from '@/lib/workbench/rules';
import {
  ACTION_STATUSES,
  type ActionStatus,
  type CustomerProfile,
  type HistoryLine,
  type ManualHit,
  type OrderLine,
  type QueueRow,
} from '@/lib/workbench/types';

export { ACTION_STATUSES, type ActionStatus, type ManualHit, type QueueRow };

const ANALYTICS = 'COWORK_CX_DB.ANALYTICS';
const APP = 'COWORK_CX_DB.APP';
export const CX_DOC_SEARCH = 'COWORK_CX_DB.ANALYTICS.CX_DOC_SEARCH';
export const DRAFT_MODEL = 'claude-sonnet-4-5';
type Row = Record<string, unknown>;

/** SDK の行はキーの大文字・小文字が揃わないことがあるため、キーを小文字に統一する。 */
function lowerKeys(rows: Row[]): Row[] {
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v])),
  );
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toDateString(value: unknown): string {
  return String(value ?? '').slice(0, 10);
}

/** 基準日。デモデータは 2026-10-31 までなので、実行日ではなくデータの最終日を使う。 */
export async function referenceDate(): Promise<string> {
  const { rows } = await snowflake.query(`SELECT MAX(received_at) AS max_at FROM ${ANALYTICS}.inquiries`);
  return toDateString(lowerKeys(rows as Row[])[0]?.max_at);
}

async function loadIncidents(): Promise<Incident[]> {
  const { rows } = await snowflake.query(
    `SELECT file_name, title, product_id, inquiry_category, TO_VARCHAR(issued_date) AS issued_date
     FROM ${ANALYTICS}.documents WHERE doc_type = 'インシデント報告書'`,
  );
  return lowerKeys(rows as Row[]).map((r) => ({
    file_name: String(r.file_name),
    title: String(r.title),
    product_id: String(r.product_id),
    inquiry_category: String(r.inquiry_category),
    issued_date: toDateString(r.issued_date),
  }));
}

/** 未完了の問い合わせを優先度順に返す。優先度は基準日時点で計算する。 */
export async function loadQueue(limit = 100): Promise<{ referenceDate: string; items: QueueRow[] }> {
  const refDate = await referenceDate();
  const now = new Date(`${refDate}T23:59:59Z`);
  const incidents = await loadIncidents();
  const { rows } = await snowflake.query(
    `WITH latest AS (
       SELECT inquiry_id, status, assignee
       FROM ${APP}.case_actions
       QUALIFY ROW_NUMBER() OVER (PARTITION BY inquiry_id ORDER BY created_at DESC, action_id DESC) = 1
     ),
     open_followup AS (
       SELECT inquiry_id, MIN(due_date) AS followup_due
       FROM ${APP}.followups
       WHERE NOT done
       GROUP BY inquiry_id
     )
     SELECT i.inquiry_id, TO_VARCHAR(i.received_at) AS received_at, i.customer_id, i.product_id,
            i.inquiry_category, i.inquiry_channel, i.summary, i.csat, i.resolved, i.handle_time_min,
            COALESCE(l.status, '未対応') AS status, l.assignee,
            TO_VARCHAR(f.followup_due) AS followup_due
     FROM ${ANALYTICS}.inquiries i
     LEFT JOIN latest l ON l.inquiry_id = i.inquiry_id
     LEFT JOIN open_followup f ON f.inquiry_id = i.inquiry_id
     WHERE COALESCE(l.status, '未対応') <> '完了'
       AND (NOT i.resolved OR i.csat <= 2 OR f.followup_due IS NOT NULL)`,
  );

  const items: QueueRow[] = lowerKeys(rows as Row[]).map((r) => {
    const receivedAt = new Date(String(r.received_at).replace(' ', 'T') + 'Z');
    const csat = toNumberOrNull(r.csat);
    const followupDue = r.followup_due ? toDateString(r.followup_due) : null;
    const productId = r.product_id ? String(r.product_id) : null;
    const hasIncident =
      matchIncidents(incidents, {
        productId,
        inquiryCategory: String(r.inquiry_category),
        receivedDate: toDateString(r.received_at),
      }).length > 0;
    const resolved = r.resolved === true || r.resolved === 'true';
    return {
      inquiry_id: String(r.inquiry_id),
      received_at: String(r.received_at),
      customer_id: String(r.customer_id),
      product_id: productId,
      inquiry_category: String(r.inquiry_category),
      inquiry_channel: String(r.inquiry_channel),
      summary: String(r.summary),
      csat,
      resolved,
      handle_time_min: toNumberOrNull(r.handle_time_min),
      status: String(r.status),
      assignee: r.assignee ? String(r.assignee) : null,
      followup_due: followupDue,
      has_incident: hasIncident,
      score: priorityScore(
        { csat, resolved, hasIncident, followupDue, receivedAt },
        now,
      ),
    };
  });

  items.sort((a, b) => b.score - a.score);
  return { referenceDate: refDate, items: items.slice(0, limit) };
}

export async function loadInquiry(inquiryId: string): Promise<QueueRow | null> {
  const { items } = await loadQueue(10_000);
  return items.find((item) => item.inquiry_id === inquiryId) ?? null;
}

export async function loadCustomer360(customerId: string) {
  const { rows } = await snowflake.query(
    `SELECT c.customer_id, c.prefecture, c.region, c.age_group, c.member_rank,
            TO_VARCHAR(c.signup_date) AS signup_date, c.acquisition_channel,
            COUNT(o.order_id) AS order_count,
            COALESCE(SUM(o.amount_jpy), 0) AS total_amount_jpy,
            TO_VARCHAR(MAX(o.order_date)) AS last_order_date
     FROM ${ANALYTICS}.customers c
     LEFT JOIN ${ANALYTICS}.orders o ON o.customer_id = c.customer_id
     WHERE c.customer_id = ?
     GROUP BY ALL`,
    { binds: [customerId] },
  );
  const customer = lowerKeys(rows as Row[])[0] ?? null;
  if (!customer) return null;

  const [orders, inquiries] = await Promise.all([
    snowflake.query(
      `SELECT o.order_id, TO_VARCHAR(o.order_date) AS order_date, o.product_id, p.product_name,
              o.amount_jpy
       FROM ${ANALYTICS}.orders o
       LEFT JOIN ${ANALYTICS}.products p ON p.product_id = o.product_id
       WHERE o.customer_id = ?
       ORDER BY o.order_date DESC LIMIT 5`,
      { binds: [customerId] },
    ),
    snowflake.query(
      `SELECT i.inquiry_id, TO_VARCHAR(i.received_at) AS received_at, i.inquiry_category,
              i.summary, i.csat, i.resolved
       FROM ${ANALYTICS}.inquiries i
       WHERE i.customer_id = ?
       ORDER BY i.received_at DESC LIMIT 10`,
      { binds: [customerId] },
    ),
  ]);

  return {
    profile: customer as unknown as CustomerProfile,
    recentOrders: lowerKeys(orders.rows as Row[]) as unknown as OrderLine[],
    inquiries: lowerKeys(inquiries.rows as Row[]) as unknown as HistoryLine[],
  };
}


/** 問い合わせ内容で Cortex Search を引き、マニュアル・インシデント・FAQ の該当箇所を返す。 */
export async function searchKnowledge(query: string, limit = 6): Promise<ManualHit[]> {
  const payload = JSON.stringify({
    query,
    columns: ['file_name', 'doc_label', 'doc_type', 'chunk'],
    limit,
  });
  const { rows } = await snowflake.query(
    `SELECT PARSE_JSON(SNOWFLAKE.CORTEX.SEARCH_PREVIEW(?, ?)):results AS results`,
    { binds: [CX_DOC_SEARCH, payload] },
  );
  const raw = lowerKeys(rows as Row[])[0]?.results;
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return ((parsed ?? []) as Row[]).map((r) => ({
    file_name: String(r.file_name),
    doc_label: String(r.doc_label),
    doc_type: String(r.doc_type),
    chunk: String(r.chunk),
  }));
}

export async function loadIncidentsFor(
  item: Pick<QueueRow, 'product_id' | 'inquiry_category' | 'received_at'>,
  options: { withContent?: boolean } = {},
): Promise<(Incident & { content?: string })[]> {
  const incidents = await loadIncidents();
  const hits = matchIncidents(incidents, {
    productId: item.product_id,
    inquiryCategory: item.inquiry_category,
    receivedDate: toDateString(item.received_at),
  });
  if (!options.withContent || hits.length === 0) return hits;

  const placeholders = hits.map(() => '?').join(', ');
  const { rows } = await snowflake.query(
    `SELECT file_name, content FROM ${ANALYTICS}.parsed_docs WHERE file_name IN (${placeholders})`,
    { binds: hits.map((h) => h.file_name) },
  );
  const bodies = new Map(
    lowerKeys(rows as Row[]).map((r) => [String(r.file_name), String(r.content ?? '')]),
  );
  return hits.map((h) => ({ ...h, content: bodies.get(h.file_name) }));
}

export type ActionInput = {
  inquiryId: string;
  status: ActionStatus;
  assignee: string | null;
  note: string;
  replyDraft: string;
  csat: number | null;
  receivedDate: string;
};

/** 対応記録を追記する。CSAT 2 以下なら、未完了のフォローがない場合に期限付きで登録する。 */
export async function recordAction(input: ActionInput): Promise<{ followupDue: string | null }> {
  await snowflake.query(
    `INSERT INTO ${APP}.case_actions (inquiry_id, status, assignee, note, reply_draft)
     VALUES (?, ?, ?, ?, ?)`,
    { binds: [input.inquiryId, input.status, input.assignee, input.note, input.replyDraft] },
  );

  const due = followupDueDate(input.receivedDate, input.csat);
  if (due !== null) {
    await snowflake.query(
      `INSERT INTO ${APP}.followups (inquiry_id, due_date, reason)
       SELECT ?, TO_DATE(?), ?
       WHERE NOT EXISTS (SELECT 1 FROM ${APP}.followups WHERE inquiry_id = ? AND NOT done)`,
      {
        binds: [input.inquiryId, due, `CSAT ${input.csat} のフォロー電話`, input.inquiryId],
      },
    );
  }
  return { followupDue: due };
}
