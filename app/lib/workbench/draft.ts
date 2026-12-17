export type DraftContext = {
  summary: string;
  inquiryCategory: string;
  csat: number | null;
  manuals: { file_name: string; chunk: string }[];
  incidentTitles: string[];
};

/** 返信ドラフト生成の指示文。根拠は資料の抜粋だけに限り、顧客へは人が確認してから送る前提。 */
export function buildDraftPrompt(ctx: DraftContext): string {
  const manualLines =
    ctx.manuals.length === 0
      ? '該当する資料は見つかりませんでした。'
      : ctx.manuals.map((m) => `- [${m.file_name}] ${m.chunk}`).join('\n');
  const incidentLines =
    ctx.incidentTitles.length === 0
      ? 'なし'
      : ctx.incidentTitles.map((t) => `- ${t}`).join('\n');
  return [
    'あなたはカスタマーサポートの担当者です。以下の問い合わせに対する返信文を日本語で作成してください。',
    '',
    '# 制約',
    '- 根拠にない内容（日付、金額、補償の内容など）は書かない。',
    '- 丁寧語で、結論を先に書く。200 字程度。',
    '',
    '# 問い合わせ',
    `分類: ${ctx.inquiryCategory}`,
    `内容: ${ctx.summary}`,
    `CSAT: ${ctx.csat ?? '未回答'}`,
    '',
    '# 対応マニュアルの抜粋',
    manualLines,
    '',
    '# 関連するインシデント',
    incidentLines,
  ].join('\n');
}
