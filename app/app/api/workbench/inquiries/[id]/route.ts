import { loadCustomer360, loadIncidentsFor, loadInquiry, searchKnowledge } from '@/lib/workbench/data';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const inquiry = await loadInquiry(id);
    if (!inquiry) return Response.json({ error: '問い合わせが見つかりません。' }, { status: 404 });

    const [customer, incidents, manuals] = await Promise.all([
      loadCustomer360(inquiry.customer_id),
      loadIncidentsFor(inquiry, { withContent: true }),
      searchKnowledge(`${inquiry.inquiry_category} ${inquiry.summary}`),
    ]);
    return Response.json({ inquiry, customer, incidents, manuals });
  } catch (e) {
    console.error(new Date().toISOString(), '[workbench] inquiry', id, e);
    return Response.json({ error: '問い合わせの詳細を読み込めませんでした。' }, { status: 500 });
  }
}
