import { describe, expect, it } from 'vitest';
import { buildDraftPrompt } from '@/lib/workbench/draft';

describe('buildDraftPrompt', () => {
  const prompt = buildDraftPrompt({
    summary: 'コードレス掃除機の充電ランプが赤く点滅する',
    inquiryCategory: '商品不良',
    csat: 2,
    manuals: [{ file_name: 'CS-MAN-DEF.pdf', chunk: 'CSAT 2 以下は 3 営業日以内にフォロー電話' }],
    incidentTitles: ['インシデント報告書 INC-2026-0915 コードレス掃除機 CV-200 のバッテリー不具合'],
  });

  it('問い合わせ内容と根拠（マニュアルとインシデント）を含める', () => {
    expect(prompt).toContain('充電ランプが赤く点滅する');
    expect(prompt).toContain('CS-MAN-DEF.pdf');
    expect(prompt).toContain('INC-2026-0915');
  });

  it('根拠にない内容を書かせない指示を含める', () => {
    expect(prompt).toContain('根拠にない');
  });

  it('根拠が 0 件でも組み立てられ、その旨を示す', () => {
    const bare = buildDraftPrompt({
      summary: '領収書を再発行したい',
      inquiryCategory: '支払い',
      csat: null,
      manuals: [],
      incidentTitles: [],
    });
    expect(bare).toContain('該当する資料は見つかりませんでした');
  });
});
