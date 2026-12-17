import { ACTION_STATUSES, recordAction, type ActionStatus } from '@/lib/workbench/data';

export const dynamic = 'force-dynamic';

type Body = {
  inquiryId?: unknown;
  status?: unknown;
  assignee?: unknown;
  note?: unknown;
  replyDraft?: unknown;
  csat?: unknown;
  receivedDate?: unknown;
};

const isStatus = (v: unknown): v is ActionStatus =>
  typeof v === 'string' && (ACTION_STATUSES as readonly string[]).includes(v);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body.inquiryId !== 'string' || !body.inquiryId) {
    return Response.json({ error: 'inquiryId が必要です。' }, { status: 400 });
  }
  if (!isStatus(body.status)) {
    return Response.json({ error: '対応状況が不正です。' }, { status: 400 });
  }
  if (typeof body.receivedDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.receivedDate)) {
    return Response.json({ error: '受付日が不正です。' }, { status: 400 });
  }
  const replyDraft = typeof body.replyDraft === 'string' ? body.replyDraft : '';
  if (body.status === '返信済み' && replyDraft.trim() === '') {
    return Response.json({ error: '返信済みにするには返信文が必要です。' }, { status: 400 });
  }
  try {
    const result = await recordAction({
      inquiryId: body.inquiryId,
      status: body.status,
      assignee: typeof body.assignee === 'string' && body.assignee ? body.assignee : null,
      note: typeof body.note === 'string' ? body.note : '',
      replyDraft,
      csat: typeof body.csat === 'number' ? body.csat : null,
      receivedDate: body.receivedDate,
    });
    return Response.json(result);
  } catch (e) {
    console.error(new Date().toISOString(), '[workbench] action', body.inquiryId, e);
    return Response.json({ error: '対応記録を保存できませんでした。入力内容は残しています。' }, { status: 500 });
  }
}
