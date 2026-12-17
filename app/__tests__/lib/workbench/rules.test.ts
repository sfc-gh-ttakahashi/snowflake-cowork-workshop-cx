import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  followupDueDate,
  matchIncidents,
  priorityReasons,
  priorityScore,
  type Incident,
} from '@/lib/workbench/rules';

const NOW = new Date('2026-10-20T00:00:00Z');

describe('followupDueDate', () => {
  it('CSAT 2 以下は受付日から 3 営業日後を期限にする', () => {
    expect(followupDueDate('2026-10-09', 2)).toBe('2026-10-14');
  });

  it('金曜受付は月曜ではなく翌週の水曜になる（週末を飛ばす）', () => {
    expect(followupDueDate('2026-10-09', 1)).toBe('2026-10-14');
    expect(followupDueDate('2026-10-16', 2)).toBe('2026-10-21');
  });

  it('CSAT 3 以上と未回答はフォロー期限を付けない', () => {
    expect(followupDueDate('2026-10-09', 3)).toBeNull();
    expect(followupDueDate('2026-10-09', null)).toBeNull();
  });
});

describe('addBusinessDays', () => {
  it('土日を数えない', () => {
    expect(addBusinessDays('2026-10-16', 1)).toBe('2026-10-19');
    expect(addBusinessDays('2026-10-14', 0)).toBe('2026-10-14');
  });
});

describe('priorityScore', () => {
  const base = {
    csat: null,
    resolved: true,
    hasIncident: false,
    followupDue: null,
    receivedAt: new Date('2026-10-19T00:00:00Z'),
  };

  it('CSAT が低いほど優先度が高い', () => {
    const low = priorityScore({ ...base, csat: 1 }, NOW);
    const mid = priorityScore({ ...base, csat: 3 }, NOW);
    const high = priorityScore({ ...base, csat: 5 }, NOW);
    expect(low).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(high);
  });

  it('未解決は解決済みより優先する', () => {
    expect(priorityScore({ ...base, resolved: false }, NOW)).toBeGreaterThan(
      priorityScore(base, NOW),
    );
  });

  it('インシデントに該当する問い合わせは優先する', () => {
    expect(priorityScore({ ...base, hasIncident: true }, NOW)).toBeGreaterThan(
      priorityScore(base, NOW),
    );
  });

  it('フォロー期限を過ぎたものは最優先になる', () => {
    const overdue = priorityScore({ ...base, followupDue: '2026-10-18' }, NOW);
    const soon = priorityScore({ ...base, followupDue: '2026-10-21' }, NOW);
    expect(overdue).toBeGreaterThan(soon);
    expect(soon).toBeGreaterThan(priorityScore(base, NOW));
  });
});

describe('matchIncidents', () => {
  const incidents: Incident[] = [
    {
      file_name: 'INC-2026-0915.pdf',
      title: 'インシデント報告書 INC-2026-0915 コードレス掃除機 CV-200 のバッテリー不具合',
      product_id: 'P07',
      inquiry_category: '商品不良',
      issued_date: '2026-09-15',
    },
    {
      file_name: 'INC-2026-1005.pdf',
      title: 'インシデント報告書 INC-2026-1005 関西エリアの配送遅延',
      product_id: 'ALL',
      inquiry_category: '配送',
      issued_date: '2026-10-05',
    },
  ];

  it('商品と分類が一致するインシデントを返す', () => {
    const hits = matchIncidents(incidents, {
      productId: 'P07',
      inquiryCategory: '商品不良',
      receivedDate: '2026-09-20',
    });
    expect(hits.map((i) => i.file_name)).toEqual(['INC-2026-0915.pdf']);
  });

  it('全商品対象（ALL）は商品に関係なく分類で一致する', () => {
    const hits = matchIncidents(incidents, {
      productId: null,
      inquiryCategory: '配送',
      receivedDate: '2026-10-06',
    });
    expect(hits.map((i) => i.file_name)).toEqual(['INC-2026-1005.pdf']);
  });

  it('発行日より前の問い合わせには当てはめない', () => {
    const hits = matchIncidents(incidents, {
      productId: 'P07',
      inquiryCategory: '商品不良',
      receivedDate: '2026-09-01',
    });
    expect(hits).toEqual([]);
  });
});

describe('priorityReasons', () => {
  const NOW2 = new Date('2026-10-20T00:00:00Z');
  it('優先の理由を日本語の短いラベルで返す', () => {
    const reasons = priorityReasons(
      {
        csat: 1,
        resolved: false,
        hasIncident: true,
        followupDue: '2026-10-18',
        receivedAt: new Date('2026-10-19T00:00:00Z'),
      },
      NOW2,
    );
    expect(reasons).toEqual(['CSAT 1', '未解決', 'インシデント該当', 'フォロー期限を 2 日過ぎ']);
  });

  it('該当がなければ空配列', () => {
    expect(
      priorityReasons(
        { csat: 5, resolved: true, hasIncident: false, followupDue: null, receivedAt: NOW2 },
        NOW2,
      ),
    ).toEqual([]);
  });
});
