'use client';

import type { QueueFilter } from '@/lib/workbench/view';
import { shortDateTime } from '@/lib/workbench/view';
import { priorityReasons } from '@/lib/workbench/rules';
import type { QueueRow } from '@/lib/workbench/types';

const FILTER_LABELS: Record<QueueFilter, string> = {
  all: 'すべて',
  low_csat: 'CSAT 2 以下',
  followup: '要フォロー',
  incident: 'インシデント該当',
};

type Props = {
  items: QueueRow[];
  total: number;
  loading: boolean;
  error: string | null;
  filter: QueueFilter;
  onFilter: (f: QueueFilter) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
  referenceDate: string;
};

function reasonTone(reason: string): string {
  if (reason.startsWith('CSAT') || reason.includes('期限を')) return 'bg-destructive/12 text-destructive';
  if (reason.includes('期限が近い')) return 'bg-warning/15 text-warning';
  if (reason.includes('インシデント')) return 'bg-accent text-accent-foreground';
  return 'bg-muted text-muted-foreground';
}

export function QueuePane({
  items,
  total,
  loading,
  error,
  filter,
  onFilter,
  selectedId,
  onSelect,
  onRetry,
  referenceDate,
}: Props) {
  const now = new Date(`${referenceDate || '1970-01-01'}T23:59:59Z`);

  return (
    <section aria-labelledby="queue-heading" className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-border px-4 py-3">
        <div className="flex items-baseline justify-between">
          <h2 id="queue-heading" className="text-sm font-semibold">
            優先順のキュー
          </h2>
          <span className="text-xs text-muted-foreground">
            {items.length} / {total} 件
          </span>
        </div>
        <div role="group" aria-label="絞り込み" className="flex flex-wrap gap-1.5">
          {(Object.keys(FILTER_LABELS) as QueueFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => onFilter(f)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                filter === f
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-accent'
              }`}
            >
              {FILTER_LABELS[f]}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          j / k で移動、Ctrl（⌘）+ Enter で記録して次へ
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && items.length === 0 && (
          <ul className="space-y-2 p-3" aria-label="読み込み中">
            {[0, 1, 2, 3].map((n) => (
              <li key={n} className="h-16 animate-pulse rounded-md bg-muted" />
            ))}
          </ul>
        )}

        {error && (
          <div role="alert" className="m-3 rounded-md border border-destructive/40 p-3 text-sm">
            <p className="text-destructive">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 rounded-md border border-border px-3 py-1 text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              再読み込み
            </button>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            この条件に当てはまる未対応の問い合わせはありません。
          </p>
        )}

        <ul aria-label="問い合わせ一覧" className="divide-y divide-border">
          {items.map((item) => {
            const active = item.inquiry_id === selectedId;
            const reasons = priorityReasons(
              {
                csat: item.csat,
                resolved: item.resolved,
                hasIncident: item.has_incident,
                followupDue: item.followup_due,
                receivedAt: new Date(item.received_at.replace(' ', 'T') + 'Z'),
              },
              now,
            );
            return (
              <li key={item.inquiry_id}>
                <button
                  type="button"
                  onClick={() => onSelect(item.inquiry_id)}
                  aria-current={active ? "true" : undefined}
                  className={`block w-full px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
                    active ? 'bg-accent' : 'hover:bg-muted'
                  }`}
                >
                  <div className="flex flex-wrap gap-1">
                    {reasons.slice(0, 3).map((r) => (
                      <span key={r} className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${reasonTone(r)}`}>
                        {r}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-foreground">{item.summary}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.inquiry_category} · {item.inquiry_channel} · {shortDateTime(item.received_at)}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
