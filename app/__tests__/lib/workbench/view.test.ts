import { describe, expect, it } from 'vitest';
import { filterQueue, formatReportBody, nextActionHint, nextInQueue, type QueueFilter } from '@/lib/workbench/view';
import type { QueueRow } from '@/lib/workbench/types';

const row = (id: string, patch: Partial<QueueRow> = {}): QueueRow => ({
  inquiry_id: id,
  received_at: '2026-10-20 10:00:00',
  customer_id: 'C00001',
  product_id: 'P07',
  inquiry_category: '商品不良',
  inquiry_channel: 'チャット',
  summary: 'テスト',
  csat: null,
  resolved: false,
  handle_time_min: 10,
  status: '未対応',
  assignee: null,
  followup_due: null,
  score: 0,
  has_incident: false,
  ...patch,
});

const items = [
  row('Q1', { csat: 1, score: 90 }),
  row('Q2', { followup_due: '2026-10-18', score: 80 }),
  row('Q3', { has_incident: true, score: 70 }),
  row('Q4', { csat: 4, score: 10 }),
];

describe('filterQueue', () => {
  const cases: [QueueFilter, string[]][] = [
    ['all', ['Q1', 'Q2', 'Q3', 'Q4']],
    ['low_csat', ['Q1']],
    ['followup', ['Q2']],
    ['incident', ['Q3']],
  ];
  it.each(cases)('フィルタ %s は該当する問い合わせだけ残す', (filter, expected) => {
    expect(filterQueue(items, filter).map((i) => i.inquiry_id)).toEqual(expected);
  });
});

describe('nextInQueue', () => {
  it('選択中の次の行を返す', () => {
    expect(nextInQueue(items, 'Q2')?.inquiry_id).toBe('Q3');
  });
  it('最後の行なら前の行を返す', () => {
    expect(nextInQueue(items, 'Q4')?.inquiry_id).toBe('Q3');
  });
  it('一件だけ（または該当なし）なら null', () => {
    expect(nextInQueue([items[0]], 'Q1')).toBeNull();
    expect(nextInQueue(items, 'ZZZ')).toBeNull();
  });
});

describe('nextActionHint', () => {
  it('フォロー期限切れは電話を最優先と案内する', () => {
    expect(nextActionHint(row('Q', { followup_due: '2026-10-18' }), '2026-10-20')).toContain('電話');
  });
  it('インシデント該当は報告書の案内に合わせるよう示す', () => {
    expect(nextActionHint(row('Q', { has_incident: true }), '2026-10-20')).toContain('インシデント');
  });
  it('CSAT 2 以下は返信後のフォローを示す', () => {
    expect(nextActionHint(row('Q', { csat: 2 }), '2026-10-20')).toContain('フォロー');
  });
  it('それ以外は手順どおりの返信', () => {
    expect(nextActionHint(row('Q'), '2026-10-20')).toContain('手順');
  });
});

describe('formatReportBody', () => {
  const raw = [
    'インシデント報告書 INC-2026-0915',
    '',
    '',
    '',
    '2. 調査結果',
    '',
    '|  調査項目 | 結果  |',
    '| --- | --- |',
    '|  症状 | 充電ランプが赤く点滅し、充電されない  |',
    '|  対象の注文 | LOT-2607  |',
    '',
    '3. 対策',
  ].join('\n');

  it('表を「項目：内容」の行に直し、区切り行と見出し行を除く', () => {
    const out = formatReportBody(raw);
    expect(out).toContain('症状：充電ランプが赤く点滅し、充電されない');
    expect(out).toContain('対象の注文：LOT-2607');
    expect(out).not.toContain('---');
    expect(out).not.toContain('|');
    expect(out).not.toContain('調査項目');
  });

  it('3 行以上の空行を 1 行にまとめる', () => {
    expect(formatReportBody(raw)).not.toMatch(/\n{3,}/);
  });
});
