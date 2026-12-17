/** 画面（クライアント）と API で共有する型。サーバー専用の依存を持たない。 */

export const ACTION_STATUSES = ['対応中', '返信済み', 'エスカレーション', '完了'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export type QueueRow = {
  inquiry_id: string;
  received_at: string;
  customer_id: string;
  product_id: string | null;
  inquiry_category: string;
  inquiry_channel: string;
  summary: string;
  csat: number | null;
  resolved: boolean;
  handle_time_min: number | null;
  status: string;
  assignee: string | null;
  followup_due: string | null;
  score: number;
  has_incident: boolean;
};

export type ManualHit = { file_name: string; doc_label: string; doc_type: string; chunk: string };

export type CustomerProfile = {
  customer_id: string;
  prefecture: string;
  region: string;
  age_group: string;
  member_rank: string;
  signup_date: string;
  acquisition_channel: string;
  order_count: string | number;
  total_amount_jpy: string | number;
  last_order_date: string | null;
};

export type OrderLine = {
  order_id: string;
  order_date: string;
  product_id: string;
  product_name: string | null;
  amount_jpy: string | number;
};

export type HistoryLine = {
  inquiry_id: string;
  received_at: string;
  inquiry_category: string;
  summary: string;
  csat: string | number | null;
  resolved: boolean;
};

export type IncidentHit = {
  file_name: string;
  title: string;
  product_id: string;
  inquiry_category: string;
  issued_date: string;
  content?: string;
};

export type InquiryDetail = {
  inquiry: QueueRow;
  customer: { profile: CustomerProfile; recentOrders: OrderLine[]; inquiries: HistoryLine[] } | null;
  incidents: IncidentHit[];
  manuals: ManualHit[];
};
