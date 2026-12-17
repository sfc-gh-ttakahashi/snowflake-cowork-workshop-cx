/**
 * 対応ワークベンチの業務ルール。DB やネットワークに依存しない純粋関数だけを置く。
 * 日付は YYYY-MM-DD（UTC の暦日）で扱う。祝日は考慮しない（土日のみ除外）。
 */

export type Incident = {
  file_name: string;
  title: string;
  product_id: string;
  inquiry_category: string;
  issued_date: string;
};

export type QueueItem = {
  csat: number | null;
  resolved: boolean;
  hasIncident: boolean;
  followupDue: string | null;
  receivedAt: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcDate(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`);
}

function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** 土日を飛ばして n 営業日後の日付を返す。 */
export function addBusinessDays(ymd: string, n: number): string {
  let date = toUtcDate(ymd);
  let remaining = n;
  while (remaining > 0) {
    date = new Date(date.getTime() + DAY_MS);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return toYmd(date);
}

/** CSAT 2 以下は受付日から 3 営業日以内にフォロー電話（CS-MAN-DEF）。 */
export function followupDueDate(receivedDate: string, csat: number | null): string | null {
  if (csat === null || csat > 2) return null;
  return addBusinessDays(receivedDate, 3);
}

/** 優先度スコア。大きいほど先に対応する。 */
export function priorityScore(item: QueueItem, now: Date): number {
  let score = 0;
  if (item.csat !== null) {
    score += { 1: 50, 2: 40, 3: 10 }[item.csat] ?? 0;
  }
  if (!item.resolved) score += 20;
  if (item.hasIncident) score += 30;
  if (item.followupDue !== null) {
    const daysLeft = Math.floor(
      (toUtcDate(item.followupDue).getTime() - toUtcDate(toYmd(now)).getTime()) / DAY_MS,
    );
    if (daysLeft < 0) score += 40;
    else if (daysLeft <= 1) score += 20;
  }
  const ageHours = (now.getTime() - item.receivedAt.getTime()) / (60 * 60 * 1000);
  score += Math.min(Math.max(ageHours, 0), 72) / 72 * 10;
  return score;
}

/** 商品と分類が一致し、発行日以降の問い合わせに当てはまるインシデントを返す。 */
export function matchIncidents(
  incidents: Incident[],
  target: { productId: string | null; inquiryCategory: string; receivedDate: string },
): Incident[] {
  return incidents.filter((incident) => {
    if (incident.inquiry_category !== target.inquiryCategory) return false;
    const productMatches =
      incident.product_id === 'ALL' || incident.product_id === target.productId;
    if (!productMatches) return false;
    return target.receivedDate >= incident.issued_date;
  });
}

/** 優先度の理由を、画面に出す短いラベルで返す。 */
export function priorityReasons(item: QueueItem, now: Date): string[] {
  const reasons: string[] = [];
  if (item.csat !== null && item.csat <= 2) reasons.push(`CSAT ${item.csat}`);
  if (!item.resolved) reasons.push('未解決');
  if (item.hasIncident) reasons.push('インシデント該当');
  if (item.followupDue !== null) {
    const daysLeft = Math.floor(
      (toUtcDate(item.followupDue).getTime() - toUtcDate(toYmd(now)).getTime()) / DAY_MS,
    );
    if (daysLeft < 0) reasons.push(`フォロー期限を ${-daysLeft} 日過ぎ`);
    else if (daysLeft <= 1) reasons.push('フォロー期限が近い');
  }
  return reasons;
}
