import { snowflake } from '@/lib/snowflake';
import { buildDraftPrompt } from '@/lib/workbench/draft';
import { DRAFT_MODEL, loadInquiry, loadIncidentsFor, searchKnowledge } from '@/lib/workbench/data';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { inquiryId?: unknown } | null;
  if (typeof body?.inquiryId !== 'string' || body.inquiryId.length === 0) {
    return Response.json({ error: 'inquiryId が必要です。' }, { status: 400 });
  }
  try {
    const inquiry = await loadInquiry(body.inquiryId);
    if (!inquiry) return Response.json({ error: '問い合わせが見つかりません。' }, { status: 404 });

    const [manuals, incidents] = await Promise.all([
      searchKnowledge(`${inquiry.inquiry_category} ${inquiry.summary}`, 3),
      loadIncidentsFor(inquiry),
    ]);
    const prompt = buildDraftPrompt({
      summary: inquiry.summary,
      inquiryCategory: inquiry.inquiry_category,
      csat: inquiry.csat,
      manuals: manuals.map((m) => ({ file_name: m.file_name, chunk: m.chunk })),
      incidentTitles: incidents.map((i) => i.title),
    });
    const { rows } = await snowflake.query(`SELECT SNOWFLAKE.CORTEX.COMPLETE(?, ?) AS draft`, {
      binds: [DRAFT_MODEL, prompt],
    });
    const draft = String(Object.values((rows as Record<string, unknown>[])[0] ?? {})[0] ?? '');
    return Response.json({ draft, sources: manuals.map((m) => m.file_name) });
  } catch (e) {
    console.error(new Date().toISOString(), '[workbench] draft', body.inquiryId, e);
    return Response.json({ error: 'ドラフトを生成できませんでした。' }, { status: 500 });
  }
}
