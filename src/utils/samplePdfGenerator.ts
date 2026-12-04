function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export interface GeneratedPageSpec {
  kicker?: string;
  heading: string;
  paragraphs: string[];
  pageLabel?: string;
}

/**
 * Generates a valid PDF 1.4 binary byte array in pure JS with zero dependencies.
 * Useful both for the bundled sample monograph and for 300/1000/2000-page virtualization tests.
 */
export function buildPdfBytes(options: {
  title: string;
  author?: string;
  pages: GeneratedPageSpec[];
  outline?: Array<{ title: string; pageIndex: number }>;
}): Uint8Array {
  const { title, author = 'Folio Press', pages, outline = [] } = options;

  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1: Catalog, 2: Pages, 3: Info, 4: Font Serif, 5: Font Sans
  const catalogId = addObj('');
  const pagesId = addObj('');
  const infoId = addObj(
    `<< /Title (${escapePdfText(title)}) /Author (${escapePdfText(author)}) /Creator (Folio) >>`
  );
  const serifFontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');
  const serifBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>');
  const sansFontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i++) {
    const spec = pages[i];
    const lines: string[] = [];

    // Warm subtle paper border rule
    lines.push('0.88 0.85 0.80 RG 0.8 w 52 52 491 738 re S');

    let y = 735;
    if (spec.kicker) {
      lines.push(`BT /F3 9 Tf 0.46 0.46 0.43 rg 72 ${y} Td (${escapePdfText(spec.kicker)}) Tj ET`);
      y -= 30;
    }

    lines.push(`BT /F2 22 Tf 0.09 0.09 0.08 rg 72 ${y} Td (${escapePdfText(spec.heading)}) Tj ET`);
    y -= 18;
    lines.push(`0.70 0.60 0.44 RG 0.9 w 72 ${y} m 210 ${y} l S`);
    y -= 28;

    for (const para of spec.paragraphs) {
      const wrapped = wrapWords(para, 72);
      for (const line of wrapped) {
        if (y < 92) break;
        lines.push(`BT /F1 11.5 Tf 0.14 0.14 0.13 rg 72 ${y} Td (${escapePdfText(line)}) Tj ET`);
        y -= 17;
      }
      y -= 10;
    }

    const footer = spec.pageLabel ?? `Page ${i + 1} of ${pages.length}`;
    lines.push(`BT /F3 9 Tf 0.46 0.46 0.43 rg 72 68 Td (${escapePdfText(footer)}) Tj ET`);

    const streamStr = lines.join('\n');
    const contentId = addObj(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${serifFontId} 0 R /F2 ${serifBoldId} 0 R /F3 ${sansFontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  let outlinesRef = '';
  if (outline.length > 0 && pageIds.length > 0) {
    const outlineRootId = addObj('');
    const itemIds: number[] = [];
    for (let i = 0; i < outline.length; i++) {
      itemIds.push(addObj(''));
    }
    for (let i = 0; i < outline.length; i++) {
      const targetPage = pageIds[Math.max(0, Math.min(pageIds.length - 1, outline[i].pageIndex))];
      const prev = i > 0 ? `/Prev ${itemIds[i - 1]} 0 R ` : '';
      const next = i < outline.length - 1 ? `/Next ${itemIds[i + 1]} 0 R ` : '';
      objects[itemIds[i] - 1] =
        `<< /Title (${escapePdfText(outline[i].title)}) /Parent ${outlineRootId} 0 R ${prev}${next}/Dest [${targetPage} 0 R /Fit] >>`;
    }
    objects[outlineRootId - 1] =
      `<< /Type /Outlines /First ${itemIds[0]} 0 R /Last ${itemIds[itemIds.length - 1]} 0 R /Count ${itemIds.length} >>`;
    outlinesRef = ` /Outlines ${outlineRootId} 0 R /PageMode /UseOutlines`;
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R${outlinesRef} >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  // Assemble PDF with exact byte offsets
  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let bytePos = chunks[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(bytePos);
    const objText = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(objText);
    bytePos += objText.length;
  }

  const xrefPos = bytePos;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${offsets[i].toString().padStart(10, '0')} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  );

  const fullText = chunks.join('');
  const out = new Uint8Array(fullText.length);
  for (let i = 0; i < fullText.length; i++) {
    out[i] = fullText.charCodeAt(i) & 0xff;
  }
  return out;
}

function wrapWords(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Creates a real, self-contained 8-page editorial monograph PDF Blob for immediate reading & verification.
 */
export function createSampleMonographPdf(): { bytes: Uint8Array; fileName: string; title: string; author: string } {
  const pages: GeneratedPageSpec[] = [
    {
      kicker: 'FOLIO EDITIONS · MONOGRAPH NO. 01',
      heading: 'On the Tactile Architecture of Reading',
      paragraphs: [
        'A fine book is a quiet instrument. Before a single sentence is read, its proportions, margins, and paper weight establish a cadence of attention that browser scrollbars rarely invite.',
        'Folio exists to restore that cadence to personal PDF documents without altering a single glyph, diagram, or footnote of the original file. Every page remains faithful to its author while resting inside a calm editorial frame.',
        'Turn this cover page by dragging a corner, tapping the right margin, or pressing the right arrow key. All processing, rendering, bookmarks, and notes stay strictly on this device.',
      ],
      pageLabel: 'Cover · Folio Editions',
    },
    {
      kicker: 'CHAPTER I · PROPORTION & LIGHT',
      heading: 'The Quiet Geometry of the Page',
      paragraphs: [
        'Renaissance typographers understood that generous margins are not wasted space. They give the reader a physical place to hold the volume and frame the text block against warm daylight.',
        'In digital reading, viewport edges often crowd the prose. Framing each PDF inside balanced spreads lets the eye traverse two pages naturally while preserving crisp vector typography.',
        'Notice how the central gutter shadow anchors the two-page spread. Switch between Single Page and Two-Page Spread at any time from the bottom reading bar.',
      ],
    },
    {
      kicker: 'CHAPTER I · PROPORTION & LIGHT',
      heading: 'Twelve Frames, One Faithful Document',
      paragraphs: [
        'Whether you are studying an academic monograph, reviewing an architectural portfolio, or reading a dense technical manual, your environment shapes concentration.',
        'Folio includes twelve visual book templates—from Classic Hardcover and Warm Ivory to Midnight Edition and Newspaper broadsheet. Templates only style the binding, shadows, and ambient desk around your PDF.',
        'Original PDF pixels, fonts, and embedded illustrations are never recolored, distorted, or rewritten.',
      ],
    },
    {
      kicker: 'CHAPTER II · SOUND & PRESENCE',
      heading: 'The Rhythm of Turning Paper',
      paragraphs: [
        'Sound is a subtle companion to memory. A light turn of thin paper carries a different tempo than opening a heavy linen-bound hardcover.',
        'Folio bundles fifteen locally synthesized paper and binding sound profiles with optional forward and backward tonal variations. Audio remains silent until you interact, and can be muted globally or tuned per volume.',
        'Open the Sound Studio from the navigation bar to preview every paper texture offline.',
      ],
    },
    {
      kicker: 'CHAPTER III · STUDY & MEMORY',
      heading: 'Bookmarks, Notes, and Local Search',
      paragraphs: [
        'Serious reading is an active dialogue. Place named bookmarks on pivotal passages, capture page-linked marginalia, and search embedded document text instantaneously on your own device.',
        'When reading a scanned volume that lacks selectable text, Folio explains the gap transparently and offers optional, opt-in on-device optical character recognition processed inside a local Web Worker.',
        'Use Quick Revision Mode in the side drawer whenever you want to review only your bookmarked pages.',
      ],
    },
    {
      kicker: 'CHAPTER IV · SOVEREIGNTY',
      heading: 'Local-First by Design',
      paragraphs: [
        'Your documents belong on your device. Folio stores original PDF bytes in browser IndexedDB alongside your reading position, templates, bookmarks, and notes.',
        'No account is required and no document upload endpoint exists. Because browser storage can be cleared or constrained by device quotas, Folio provides transparent storage estimates and versioned .folio-backup archives.',
        'You control when and where your library moves.',
      ],
    },
    {
      kicker: 'CHAPTER V · LARGE VOLUMES',
      heading: 'Built for Three-Hundred-Page Manuals',
      paragraphs: [
        'Technical specifications, textbooks, and legal filings can span hundreds or thousands of pages. Eagerly rasterizing every page would exhaust device memory within seconds.',
        'Folio renders only the visible spread and a bounded rolling neighbor window, capping canvas pixel density and releasing off-screen surfaces automatically via a least-recently-used cache.',
        'Jump directly to any page number, browse lazy-loaded thumbnails, or navigate the embedded table of contents.',
      ],
    },
    {
      kicker: 'COLOPHON',
      heading: 'Begin Your Own Bookshelf',
      paragraphs: [
        'Import any PDF from your computer, tablet, or phone using the Import PDF button in the library. Drag multiple volumes onto the bookshelf at once to organize them into collections.',
        'Every PDF deserves to feel like a book.',
      ],
      pageLabel: 'Colophon · Page 8 of 8',
    },
  ];

  const bytes = buildPdfBytes({
    title: 'On the Tactile Architecture of Reading',
    author: 'Folio Press',
    pages,
    outline: [
      { title: 'Cover — On the Tactile Architecture of Reading', pageIndex: 0 },
      { title: 'Chapter I: Proportion & Light', pageIndex: 1 },
      { title: 'Twelve Frames, One Faithful Document', pageIndex: 2 },
      { title: 'Chapter II: Sound & Presence', pageIndex: 3 },
      { title: 'Chapter III: Study & Memory', pageIndex: 4 },
      { title: 'Chapter IV: Local-First by Design', pageIndex: 5 },
      { title: 'Chapter V: Built for Large Volumes', pageIndex: 6 },
      { title: 'Colophon', pageIndex: 7 },
    ],
  });

  return {
    bytes,
    fileName: 'on-the-tactile-architecture-of-reading.pdf',
    title: 'On the Tactile Architecture of Reading',
    author: 'Folio Press',
  };
}
