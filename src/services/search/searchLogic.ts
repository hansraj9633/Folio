import type { OcrPageRecord, PdfTextIndexEntry, SearchMatch } from '../../types/folio';

export function normalizeSearchText(input: string): string {
  return input.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function searchLocalPages(
  query: string,
  embeddedPages: PdfTextIndexEntry[],
  ocrPages: OcrPageRecord[]
): SearchMatch[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [];

  const matches: SearchMatch[] = [];
  const seenPages = new Set<number>();

  const collectFrom = (
    pageNumber: number,
    rawText: string,
    source: 'embedded' | 'ocr'
  ) => {
    const lower = rawText.toLowerCase();
    const idx = lower.indexOf(normalizedQuery);
    if (idx === -1) return;

    let count = 0;
    let searchPos = 0;
    while (true) {
      const found = lower.indexOf(normalizedQuery, searchPos);
      if (found === -1) break;
      count++;
      searchPos = found + normalizedQuery.length;
    }

    const start = Math.max(0, idx - 42);
    const end = Math.min(rawText.length, idx + normalizedQuery.length + 72);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < rawText.length ? '…' : '';
    const snippet = `${prefix}${rawText.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;

    seenPages.add(pageNumber);
    matches.push({ pageNumber, snippet, matchCount: count, source });
  };

  for (const entry of embeddedPages) {
    if (entry.text.trim()) {
      collectFrom(entry.pageNumber, entry.text, 'embedded');
    }
  }

  for (const ocr of ocrPages) {
    if (!seenPages.has(ocr.pageNumber) && ocr.text.trim()) {
      collectFrom(ocr.pageNumber, ocr.text, 'ocr');
    }
  }

  return matches.sort((a, b) => a.pageNumber - b.pageNumber);
}
