'use client';

import type { InquiryDetail } from '@/lib/workbench/types';
import { formatReportBody } from '@/lib/workbench/view';

type Props = {
  detail: InquiryDetail | null;
  loading: boolean;
  onInsert: (text: string) => void;
};

export function KnowledgePane({ detail, loading, onInsert }: Props) {
  if (!detail) {
    return (
      <section aria-label="根拠" className="p-4 text-sm text-muted-foreground sm:p-6">
        {loading ? '根拠を検索しています…' : '問い合わせを選ぶと、関連する資料がここに出ます。'}
      </section>
    );
  }

  return (
    <section aria-labelledby="knowledge-heading" className="animate-rise space-y-6 p-4 sm:p-6">
      <h2 id="knowledge-heading" className="text-sm font-semibold">
        根拠と手順
      </h2>

      {detail.incidents.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-destructive">関連するインシデント</p>
          <ul className="space-y-2">
            {detail.incidents.map((inc, index) => (
              <li key={inc.file_name} className="rounded-md border border-destructive/40 bg-card">
                <details open={index === 0} className="group">
                  <summary className="cursor-pointer list-none p-3 focus-visible:outline-2 focus-visible:outline-ring">
                    <p className="text-sm font-medium leading-snug">{inc.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {inc.file_name} · 発行 {inc.issued_date} ·{' '}
                      <span className="text-primary group-open:hidden">本文を開く</span>
                      <span className="hidden text-primary group-open:inline">本文を閉じる</span>
                    </p>
                  </summary>
                  <div className="max-h-72 overflow-y-auto border-t border-border px-3 py-3 text-sm leading-relaxed whitespace-pre-line">
                    {inc.content ? formatReportBody(inc.content) : '本文を取得できませんでした。'}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">対応マニュアル・FAQ（検索順）</p>
        {detail.manuals.length === 0 && (
          <p className="text-sm text-muted-foreground">一致する資料は見つかりませんでした。</p>
        )}
        <ul className="space-y-3">
          {detail.manuals.map((m, i) => (
            <li key={`${m.file_name}-${i}`} className="rounded-md border border-border bg-card p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="min-w-0 truncate text-xs font-medium text-primary">{m.doc_label}</p>
                <p className="shrink-0 text-[11px] text-muted-foreground">{m.file_name}</p>
              </div>
              <p className="mt-2 line-clamp-5 whitespace-pre-line text-sm leading-relaxed">{m.chunk}</p>
              <button
                type="button"
                onClick={() => onInsert(m.chunk)}
                className="mt-2 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                返信文に挿入
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
