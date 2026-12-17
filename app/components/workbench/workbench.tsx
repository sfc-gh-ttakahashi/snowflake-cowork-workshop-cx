'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CasePane } from '@/components/workbench/case-pane';
import { KnowledgePane } from '@/components/workbench/knowledge-pane';
import { QueuePane } from '@/components/workbench/queue-pane';
import { ACTION_STATUSES, type ActionStatus, type InquiryDetail, type QueueRow } from '@/lib/workbench/types';
import { filterQueue, nextInQueue, type QueueFilter } from '@/lib/workbench/view';

type QueueResponse = { referenceDate: string; items: QueueRow[] };
export type Pane = 'queue' | 'case' | 'knowledge';

const FILTERS: QueueFilter[] = ['all', 'low_csat', 'followup', 'incident'];

function readUrl(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

function writeUrl(updates: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === '') params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString();
  window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
}

export function Workbench() {
  const [items, setItems] = useState<QueueRow[]>([]);
  const [referenceDate, setReferenceDate] = useState('');
  const [queueError, setQueueError] = useState<string | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(true);

  const [filter, setFilter] = useState<QueueFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>('queue');

  const [detail, setDetail] = useState<InquiryDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [status, setStatus] = useState<ActionStatus>('返信済み');
  const [assignee, setAssignee] = useState('');
  const [note, setNote] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [draftSources, setDraftSources] = useState<string[]>([]);
  const [drafting, setDrafting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visible = useMemo(() => filterQueue(items, filter), [items, filter]);
  const selected = useMemo(() => items.find((i) => i.inquiry_id === selectedId) ?? null, [items, selectedId]);

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const res = await fetch('/api/workbench/queue', { cache: 'no-store' });
      const body = (await res.json()) as QueueResponse & { error?: string };
      if (!res.ok) throw new Error(body.error ?? 'キューを読み込めませんでした。');
      setItems(body.items);
      setReferenceDate(body.referenceDate);
      setQueueError(null);
    } catch (e) {
      setQueueError(e instanceof Error ? e.message : 'キューを読み込めませんでした。');
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    const f = readUrl('f');
    if (f && (FILTERS as string[]).includes(f)) setFilter(f as QueueFilter);
    setSelectedId(readUrl('id'));
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    writeUrl({ f: filter === 'all' ? null : filter, id: selectedId });
  }, [filter, selectedId]);

  // 選択中の問い合わせの詳細を読み込み、入力欄を初期化する。
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setDetailError(null);
    setStatus('返信済み');
    setAssignee('');
    setNote('');
    setReplyDraft('');
    setDraftSources([]);
    setFormError(null);
    fetch(`/api/workbench/inquiries/${encodeURIComponent(selectedId)}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = (await res.json()) as InquiryDetail & { error?: string };
        if (!res.ok) throw new Error(body.error ?? '問い合わせの詳細を読み込めませんでした。');
        if (!cancelled) setDetail(body);
      })
      .catch((e: unknown) => {
        if (!cancelled) setDetailError(e instanceof Error ? e.message : '読み込みに失敗しました。');
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setNotice(null);
    setPane('case');
  }, []);

  const move = useCallback(
    (delta: number) => {
      if (visible.length === 0) return;
      const index = visible.findIndex((i) => i.inquiry_id === selectedId);
      const target = index === -1 ? 0 : Math.min(Math.max(index + delta, 0), visible.length - 1);
      select(visible[target].inquiry_id);
    },
    [visible, selectedId, select],
  );

  const generateDraft = useCallback(async () => {
    if (!selectedId) return;
    setDrafting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/workbench/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inquiryId: selectedId }),
      });
      const body = (await res.json()) as { draft?: string; sources?: string[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? 'ドラフトを生成できませんでした。');
      setReplyDraft(body.draft ?? '');
      setDraftSources(body.sources ?? []);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'ドラフトを生成できませんでした。');
    } finally {
      setDrafting(false);
    }
  }, [selectedId]);

  const insertManual = useCallback((text: string) => {
    setReplyDraft((prev) => (prev ? `${prev}\n${text}` : text));
    setPane('case');
  }, []);

  const submit = useCallback(async () => {
    if (!selected || !detail || saving) return;
    if (status === '返信済み' && replyDraft.trim() === '') {
      setFormError('返信済みにするには返信文が必要です。');
      return;
    }
    setSaving(true);
    setFormError(null);
    const following = nextInQueue(visible, selected.inquiry_id);
    try {
      const res = await fetch('/api/workbench/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryId: selected.inquiry_id,
          status,
          assignee: assignee.trim() || null,
          note,
          replyDraft,
          csat: selected.csat,
          receivedDate: selected.received_at.slice(0, 10),
        }),
      });
      const body = (await res.json()) as { followupDue?: string | null; error?: string };
      if (!res.ok) throw new Error(body.error ?? '対応記録を保存できませんでした。');
      const followupText = body.followupDue ? `フォロー期限 ${body.followupDue} を登録しました。` : '';
      await loadQueue();
      if (following) {
        setSelectedId(following.inquiry_id);
        setNotice(`保存しました。${followupText}次の問い合わせに移動しました。`);
      } else {
        setSelectedId(null);
        setNotice(`保存しました。${followupText}表示する未対応の問い合わせはありません。`);
      }
      setPane('case');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '対応記録を保存できませんでした。入力内容は残しています。');
    } finally {
      setSaving(false);
    }
  }, [selected, detail, saving, status, replyDraft, visible, assignee, note, loadQueue]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void submit();
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'j') move(1);
      if (e.key === 'k') move(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, submit]);

  const unresolvedCount = items.length;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border px-4 py-3 sm:px-6">
        <div className="flex items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight">サポート対応ワークベンチ</h1>
          <span className="text-sm text-muted-foreground">未対応 {unresolvedCount} 件</span>
        </div>
        <p className="text-xs text-muted-foreground">
          基準日 {referenceDate || '—'}（デモデータの最終日。優先度と期限はこの日を基準に計算）
        </p>
      </header>

      <nav
        aria-label="画面の切り替え"
        className="flex gap-1 border-b border-border px-4 pt-2 lg:hidden"
      >
        {(
          [
            ['queue', 'キュー'],
            ['case', '対応'],
            ['knowledge', '根拠'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={pane === key}
            onClick={() => setPane(key)}
            className={`rounded-t-md px-4 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring ${
              pane === key ? 'bg-card font-semibold text-foreground' : 'text-muted-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(260px,320px)_minmax(0,1fr)_minmax(280px,360px)]">
        <div className={`${pane === 'queue' ? 'block' : 'hidden'} min-h-0 border-border lg:block lg:h-full lg:border-r`}>
          <QueuePane
            items={visible}
            total={items.length}
            loading={loadingQueue}
            error={queueError}
            filter={filter}
            onFilter={setFilter}
            selectedId={selectedId}
            onSelect={select}
            onRetry={loadQueue}
            referenceDate={referenceDate}
          />
        </div>

        <div className={`${pane === 'case' ? 'block' : 'hidden'} min-h-0 lg:block lg:h-full lg:overflow-hidden`}>
          <CasePane
            selected={selected}
            detail={detail}
            loading={loadingDetail}
            error={detailError}
            referenceDate={referenceDate}
            notice={notice}
            status={status}
            onStatus={setStatus}
            assignee={assignee}
            onAssignee={setAssignee}
            note={note}
            onNote={setNote}
            replyDraft={replyDraft}
            onReplyDraft={setReplyDraft}
            draftSources={draftSources}
            drafting={drafting}
            onGenerateDraft={generateDraft}
            saving={saving}
            formError={formError}
            onSubmit={submit}
          />
        </div>

        <div className={`${pane === 'knowledge' ? 'block' : 'hidden'} min-h-0 border-border lg:block lg:h-full lg:overflow-y-auto lg:border-l`}>
          <KnowledgePane
            detail={detail}
            loading={loadingDetail}
            onInsert={insertManual}
          />
        </div>
      </div>
    </div>
  );
}
