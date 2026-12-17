import { loadQueue } from '@/lib/workbench/data';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { referenceDate, items } = await loadQueue();
    return Response.json({ referenceDate, items });
  } catch (e) {
    console.error(new Date().toISOString(), '[workbench] queue', e);
    return Response.json({ error: 'キューを読み込めませんでした。サーバーログを確認してください。' }, { status: 500 });
  }
}
