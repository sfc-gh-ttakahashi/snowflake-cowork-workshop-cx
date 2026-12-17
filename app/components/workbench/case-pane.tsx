'use client';

import { nextActionHint, shortDateTime } from '@/lib/workbench/view';
import { ACTION_STATUSES, type ActionStatus, type InquiryDetail, type QueueRow } from '@/lib/workbench/types';

type Props = {
  selected: QueueRow | null;
  detail: InquiryDetail | null;
  loading: boolean;
  error: string | null;
  referenceDate: string;
  notice: string | null;
  status: ActionStatus;
  onStatus: (s: ActionStatus) => void;
  assignee: string;
  onAssignee: (v: string) => void;
  note: string;
  onNote: (v: string) => void;
  replyDraft: string;
  onReplyDraft: (v: string) => void;
  draftSources: string[];
  drafting: boolean;
  onGenerateDraft: () => void;
  saving: boolean;
  formError: string | null;
  onSubmit: () => void;
};

const yen = (v: string | number) => `¥${Number(v).toLocaleString('ja-JP')}`;

export function CasePane(props: Props) {
  const { selected, detail, loading, error, referenceDate, notice } = props;

  if (!selected) {
    return (
      <section aria-label="対応" className="flex h-full items-center justify-center p-10">
        <div className="max-w-sm text-center">
          {notice && (
            <p role="status" className="mb-4 rounded-md bg-accent px-4 py-3 text-sm text-accent-foreground">
              {notice}
            </p>
          )}
          <p className="text-base font-semibold">左のキューから問い合わせを選んでください</p>
          <p className="mt-2 text-sm text-muted-foreground">
            上にあるものほど優先度が高い順です。理由は各行の札に表示されます。
          </p>
        </div>
      </section>
    );
  }

  const hint = nextActionHint(selected, referenceDate);
  const profile = detail?.customer?.profile;

  return (
    <section aria-labelledby="case-heading" className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
      {notice && (
        <p role="status" className="animate-rise rounded-md bg-accent px-4 py-2 text-sm text-accent-foreground">
          {notice}
        </p>
      )}

      <header className="animate-rise space-y-3">
        <p className="text-xs text-muted-foreground">
          {selected.inquiry_id} · {selected.inquiry_category} · {selected.inquiry_channel} ·{' '}
          {shortDateTime(selected.received_at)}
        </p>
        <h2 id="case-heading" className="text-2xl font-semibold leading-snug tracking-tight sm:text-[28px]">
          {selected.summary}
        </h2>
        <div className="border-l-4 border-primary bg-accent/60 px-4 py-3">
          <p className="text-xs font-semibold text-primary">次にやること</p>
          <p className="mt-1 text-base leading-relaxed text-foreground">{hint}</p>
        </div>
      </header>

      {loading && <p className="text-sm text-muted-foreground">顧客情報を読み込んでいます…</p>}
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {profile && (
        <dl className="animate-rise grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4" style={{ animationDelay: '60ms' }}>
          <div>
            <dt className="text-xs text-muted-foreground">会員ランク</dt>
            <dd className="font-medium">{profile.member_rank}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">地域</dt>
            <dd className="font-medium">
              {profile.prefecture}（{profile.region}）
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">累計購入</dt>
            <dd className="font-medium tabular-nums">
              {yen(profile.total_amount_jpy)}（{Number(profile.order_count)} 件）
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">最終注文</dt>
            <dd className="font-medium tabular-nums">{profile.last_order_date ?? 'なし'}</dd>
          </div>
        </dl>
      )}

      {detail?.customer && detail.customer.inquiries.length > 0 && (
        <details className="animate-rise group" style={{ animationDelay: '120ms' }}>
          <summary className="cursor-pointer text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            この顧客の問い合わせ履歴（{detail.customer.inquiries.length} 件）
          </summary>
          <ul className="mt-2 divide-y divide-border text-sm">
            {detail.customer.inquiries.map((h) => (
              <li key={h.inquiry_id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="min-w-0 truncate">{h.summary}</span>
                <span className="tabular-nums text-muted-foreground">
                  {shortDateTime(h.received_at)} · CSAT {h.csat ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      </div>

      <form
        className="shrink-0 space-y-3 border-t border-border bg-card px-4 py-3 sm:px-6"
        style={{ animationDelay: '160ms' }}
        onSubmit={(e) => {
          e.preventDefault();
          props.onSubmit();
        }}
      >
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <legend className="float-left mr-4 text-sm font-semibold">対応状況</legend>
          <div className="flex flex-wrap gap-2">
            {ACTION_STATUSES.map((s) => (
              <label
                key={s}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring ${
                  props.status === s
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card hover:bg-accent'
                }`}
              >
                <input
                  type="radio"
                  name="status"
                  value={s}
                  checked={props.status === s}
                  onChange={() => props.onStatus(s)}
                  className="sr-only"
                />
                {s}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="reply" className="text-sm font-semibold">
              返信文
            </label>
            <button
              type="button"
              onClick={props.onGenerateDraft}
              disabled={props.drafting}
              className="rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {props.drafting ? '作成中…' : 'AI で下書きを作る'}
            </button>
          </div>
          <textarea
            id="reply"
            rows={4}
            value={props.replyDraft}
            onChange={(e) => props.onReplyDraft(e.target.value)}
            placeholder="右の根拠から手順を挿入するか、AI で下書きを作成して、内容を確認してから記録してください。"
            className="w-full resize-y rounded-md border border-input bg-card p-3 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-ring"
          />
          {props.draftSources.length > 0 && (
            <p className="text-xs text-muted-foreground">下書きの根拠: {props.draftSources.join('、')}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <div className="space-y-2">
            <label htmlFor="assignee" className="text-sm font-semibold">
              担当者（任意）
            </label>
            <input
              id="assignee"
              value={props.assignee}
              onChange={(e) => props.onAssignee(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="note" className="text-sm font-semibold">
              対応メモ
            </label>
            <input
              id="note"
              value={props.note}
              onChange={(e) => props.onNote(e.target.value)}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>
        </div>

        {props.formError && (
          <p role="alert" className="text-sm text-destructive">
            {props.formError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">Ctrl（⌘）+ Enter でも記録できます</p>
          <button
            type="submit"
            disabled={props.saving}
            className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {props.saving ? '記録しています…' : '記録して次へ'}
          </button>
        </div>
      </form>
    </section>
  );
}
