import type { QueueRow } from '@/lib/workbench/types';

export type QueueFilter = 'all' | 'low_csat' | 'followup' | 'incident';

export function filterQueue(items: QueueRow[], filter: QueueFilter): QueueRow[] {
  switch (filter) {
    case 'low_csat':
      return items.filter((i) => i.csat !== null && i.csat <= 2);
    case 'followup':
      return items.filter((i) => i.followup_due !== null);
    case 'incident':
      return items.filter((i) => i.has_incident);
    default:
      return items;
  }
}

/** 対応後に移動する先。次の行がなければ前の行、どちらもなければ null。 */
export function nextInQueue(items: QueueRow[], currentId: string): QueueRow | null {
  const index = items.findIndex((i) => i.inquiry_id === currentId);
  if (index === -1) return null;
  return items[index + 1] ?? items[index - 1] ?? null;
}

/** "2026-10-20 10:00:00" → "10/20 10:00"。表示用。 */
export function shortDateTime(value: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(value);
  return m ? `${m[1]}/${m[2]} ${m[3]}` : value;
}

/** 案件画面の先頭に出す「次にやること」。優先度の理由から一文で示す。 */
export function nextActionHint(item: QueueRow, referenceDay: string): string {
  if (item.followup_due !== null && item.followup_due < referenceDay) {
    return 'フォロー期限を過ぎています。まず電話でフォローしてください。';
  }
  if (item.has_incident) {
    return '関連するインシデントがあります。報告書の案内に合わせて返信してください。';
  }
  if (item.csat !== null && item.csat <= 2) {
    return 'CSAT が低い問い合わせです。返信後、3 営業日以内のフォローが登録されます。';
  }
  return '対応手順に沿って返信してください。';
}

/** AI_PARSE_DOCUMENT の本文を読みやすくする。表は「項目：内容」の行にし、空行を詰める。 */
export function formatReportBody(raw: string): string {
  const lines = raw.split('\n');
  const out: string[] = [];
  let headerSkipped = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) {
      headerSkipped = false;
      out.push(line.trimEnd());
      continue;
    }
    const cells = trimmed
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.every((c) => /^-+$/.test(c))) continue;
    if (!headerSkipped && cells.length >= 2 && out[out.length - 1]?.trim() === '') {
      headerSkipped = true;
      continue;
    }
    out.push(cells.filter((c) => c !== '').join('：'));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
