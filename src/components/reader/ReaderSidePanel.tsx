import React, { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bookmark as BookmarkIcon,
  FileSearch,
  ListTree,
  LayoutGrid,
  StickyNote,
  Trash2,
  X,
  ScanText,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  createBookmark,
  savePageNote,
} from '../../services/storage/libraryService';
import { db } from '../../services/storage/db';
import { extractPageText, type PdfPageRenderer } from '../../services/pdf/pdfDocumentService';
import { normalizeSearchText, searchLocalPages } from '../../services/search/searchLogic';
import { OCR_LANGUAGES, runLocalOcr, type OcrRunProgress } from '../../services/ocr/ocrService';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import type {
  Bookmark,
  OcrPageRecord,
  PageNote,
  PdfOutlineItem,
  PdfTextIndexEntry,
  SearchMatch,
  TextHighlight,
} from '../../types/folio';

export type ReaderPanelTab = 'thumbnails' | 'toc' | 'bookmarks' | 'notes' | 'search';

interface ReaderSidePanelProps {
  open: boolean;
  activeTab: ReaderPanelTab;
  onTabChange: (tab: ReaderPanelTab) => void;
  onClose: () => void;
  bookId: string;
  currentPage: number;
  totalPages: number;
  proxy: PDFDocumentProxy | null;
  renderer: PdfPageRenderer | null;
  outline: PdfOutlineItem[];
  onGoToPage: (page: number) => void;
  bookmarks: Bookmark[];
  notes: PageNote[];
  highlights: TextHighlight[];
  onRefreshAnnotations: () => Promise<void>;
}

export const ReaderSidePanel: React.FC<ReaderSidePanelProps> = ({
  open,
  activeTab,
  onTabChange,
  onClose,
  bookId,
  currentPage,
  totalPages,
  proxy,
  renderer,
  outline,
  onGoToPage,
  bookmarks,
  notes,
  highlights,
  onRefreshAnnotations,
}) => {
  const { prefs, updatePrefs } = useFolioPreferences();

  // Thumbnails lazy cache
  const [thumbUrls, setThumbUrls] = useState<Map<number, string>>(new Map());
  const [thumbRangeStart, setThumbRangeStart] = useState(1);
  const [revisionMode, setRevisionMode] = useState(false);

  // Bookmarks form
  const [bmLabel, setBmLabel] = useState('');
  const [bmNote, setBmNote] = useState('');

  // Notes form & filter
  const [noteInput, setNoteInput] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteFilter, setNoteFilter] = useState('');

  // Search & OCR
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [indexedCount, setIndexedCount] = useState(0);
  const [hasEmbeddedText, setHasEmbeddedText] = useState<boolean | null>(null);
  const [ocrProgress, setOcrProgress] = useState<OcrRunProgress | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrScope, setOcrScope] = useState<'current' | 'range' | 'all'>('current');
  const [ocrAbort, setOcrAbort] = useState<AbortController | null>(null);

  useEffect(() => {
    setThumbRangeStart(Math.max(1, currentPage - 6));
  }, [currentPage]);

  // Lazy-render up to 16 thumbnails around thumbRangeStart or bookmarked pages in Revision mode
  useEffect(() => {
    if (!open || activeTab !== 'thumbnails' || !renderer) return;
    let cancelled = false;

    const targetPages = revisionMode
      ? Array.from(new Set(bookmarks.map((b) => b.pageNumber))).sort((a, b) => a - b)
      : Array.from(
          { length: Math.min(16, totalPages - thumbRangeStart + 1) },
          (_, i) => thumbRangeStart + i
        );

    (async () => {
      for (const p of targetPages) {
        if (cancelled) break;
        if (thumbUrls.has(p)) continue;
        try {
          const url = await renderer.renderThumbnail(p, 140);
          if (!cancelled && url) {
            setThumbUrls((prev) => {
              const next = new Map(prev);
              next.set(p, url);
              return next;
            });
          }
        } catch {
          // ignore single thumbnail error
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, activeTab, renderer, thumbRangeStart, totalPages, revisionMode, bookmarks, thumbUrls]);

  // Check search index status
  useEffect(() => {
    if (!open || activeTab !== 'search') return;
    let active = true;
    db.pdfTextIndex
      .where('bookId')
      .equals(bookId)
      .toArray()
      .then((entries) => {
        if (!active) return;
        setIndexedCount(entries.length);
        setHasEmbeddedText(entries.some((e) => e.text.trim().length > 0));
      });
    return () => {
      active = false;
    };
  }, [open, activeTab, bookId]);

  // Debounced local search
  useEffect(() => {
    if (!open || activeTab !== 'search') return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        let embedded: PdfTextIndexEntry[] = await db.pdfTextIndex
          .where('bookId')
          .equals(bookId)
          .toArray();

        // If user searches a large PDF beyond the initial 60 indexed pages, index remaining pages locally
        if (proxy && embedded.length < totalPages) {
          const existingNums = new Set(embedded.map((e) => e.pageNumber));
          const toAdd: PdfTextIndexEntry[] = [];
          for (let p = 1; p <= totalPages; p++) {
            if (existingNums.has(p)) continue;
            const txt = await extractPageText(proxy, p);
            toAdd.push({
              bookId,
              pageNumber: p,
              text: txt,
              normalizedText: normalizeSearchText(txt),
            });
          }
          if (toAdd.length > 0) {
            await db.pdfTextIndex.bulkPut(toAdd);
            embedded = embedded.concat(toAdd);
            setIndexedCount(embedded.length);
            setHasEmbeddedText(embedded.some((e) => e.text.trim().length > 0));
          }
        }

        const ocr: OcrPageRecord[] = await db.ocrPages.where('bookId').equals(bookId).toArray();
        setSearchResults(searchLocalPages(trimmed, embedded, ocr));
      } finally {
        setSearching(false);
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [searchQuery, open, activeTab, bookId, proxy, totalPages]);

  if (!open) return null;

  const handleAddBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    await createBookmark(bookId, currentPage, bmLabel || `Page ${currentPage}`, bmNote);
    setBmLabel('');
    setBmNote('');
    await onRefreshAnnotations();
  };

  const handleDeleteBookmark = async (id: string) => {
    await db.bookmarks.delete(id);
    await onRefreshAnnotations();
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    await savePageNote(bookId, currentPage, noteInput, editingNoteId ?? undefined);
    setNoteInput('');
    setEditingNoteId(null);
    await onRefreshAnnotations();
  };

  const handleDeleteNote = async (id: string) => {
    await db.notes.delete(id);
    if (editingNoteId === id) {
      setEditingNoteId(null);
      setNoteInput('');
    }
    await onRefreshAnnotations();
  };

  const handleDeleteHighlight = async (id: string) => {
    await db.highlights.delete(id);
    await onRefreshAnnotations();
  };

  const handleStartOcr = async () => {
    if (!proxy) return;
    setOcrError(null);
    const controller = new AbortController();
    setOcrAbort(controller);

    const pagesToRun =
      ocrScope === 'current'
        ? [currentPage]
        : ocrScope === 'range'
        ? Array.from(
            { length: Math.min(5, totalPages - currentPage + 1) },
            (_, i) => currentPage + i
          )
        : Array.from({ length: totalPages }, (_, i) => i + 1);

    try {
      await runLocalOcr({
        bookId,
        proxy,
        pageNumbers: pagesToRun,
        language: prefs.ocrLanguage,
        signal: controller.signal,
        onProgress: (p) => setOcrProgress(p),
      });
      setOcrProgress(null);
      setHasEmbeddedText(true);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOcrError('OCR processing was cancelled.');
      } else {
        setOcrError(
          'Local OCR could not initialize. Language pack download may be unavailable offline.'
        );
      }
      setOcrProgress(null);
    } finally {
      setOcrAbort(null);
    }
  };

  const filteredNotes = notes.filter((n) =>
    noteFilter.trim()
      ? n.content.toLowerCase().includes(noteFilter.trim().toLowerCase()) ||
        `page ${n.pageNumber}`.includes(noteFilter.trim().toLowerCase())
      : true
  );

  const visibleThumbPages = revisionMode
    ? Array.from(new Set(bookmarks.map((b) => b.pageNumber))).sort((a, b) => a - b)
    : Array.from(
        { length: Math.min(16, totalPages - thumbRangeStart + 1) },
        (_, i) => thumbRangeStart + i
      );

  const renderOutlineItems = (items: PdfOutlineItem[], depth = 0) => (
    <ul className={depth > 0 ? 'ml-3 mt-1 border-l border-[var(--folio-border)] pl-2.5 space-y-1' : 'space-y-1'}>
      {items.map((item, i) => (
        <li key={`${item.title}-${item.pageNumber}-${i}`}>
          <button
            type="button"
            onClick={() => onGoToPage(item.pageNumber)}
            className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition hover:bg-[var(--folio-surface-muted)] ${
              item.pageNumber === currentPage
                ? 'bg-[var(--folio-surface-muted)] font-medium text-[var(--folio-ink)]'
                : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
            }`}
          >
            <span className="truncate">{item.title}</span>
            <span className="font-mono text-[11px] tabular-nums shrink-0">{item.pageNumber}</span>
          </button>
          {item.items && item.items.length > 0 && renderOutlineItems(item.items, depth + 1)}
        </li>
      ))}
    </ul>
  );

  const tabs: Array<{ id: ReaderPanelTab; label: string; icon: React.ReactNode }> = [
    { id: 'thumbnails', label: 'Pages', icon: <LayoutGrid className="h-3.5 w-3.5" /> },
    { id: 'toc', label: 'Contents', icon: <ListTree className="h-3.5 w-3.5" /> },
    { id: 'bookmarks', label: 'Bookmarks', icon: <BookmarkIcon className="h-3.5 w-3.5" /> },
    { id: 'notes', label: 'Notes', icon: <StickyNote className="h-3.5 w-3.5" /> },
    { id: 'search', label: 'Search', icon: <FileSearch className="h-3.5 w-3.5" /> },
  ];

  return (
    <aside
      aria-label="Reading tools"
      className="fixed inset-x-0 bottom-0 z-40 flex max-h-[76vh] flex-col rounded-t-2xl border-t border-[var(--folio-border-strong)] bg-[var(--folio-surface)] shadow-2xl lg:static lg:inset-auto lg:h-full lg:max-h-none lg:w-[376px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-r lg:shadow-none"
    >
      {/* Header & Tabs */}
      <div className="flex items-center justify-between gap-1 border-b border-[var(--folio-border)] px-2.5 py-2">
        <div className="grid flex-1 grid-cols-5 gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition ${
                activeTab === tab.id
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close reading tools panel"
          onClick={onClose}
          className="ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'thumbnails' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setRevisionMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition ${
                  revisionMode
                    ? 'border-[var(--folio-bronze)] bg-[var(--folio-bronze)]/15 text-[var(--folio-ink)]'
                    : 'border-[var(--folio-border)] text-[var(--folio-stone)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Quick Revision ({bookmarks.length})
              </button>
              {!revisionMode && totalPages > 16 && (
                <div className="flex items-center gap-1 text-xs">
                  <button
                    type="button"
                    disabled={thumbRangeStart <= 1}
                    onClick={() => setThumbRangeStart((s) => Math.max(1, s - 16))}
                    className="rounded border border-[var(--folio-border)] px-2 py-1 disabled:opacity-40"
                  >
                    Prev 16
                  </button>
                  <button
                    type="button"
                    disabled={thumbRangeStart + 16 > totalPages}
                    onClick={() => setThumbRangeStart((s) => Math.min(totalPages, s + 16))}
                    className="rounded border border-[var(--folio-border)] px-2 py-1 disabled:opacity-40"
                  >
                    Next 16
                  </button>
                </div>
              )}
            </div>

            {visibleThumbPages.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--folio-stone)]">
                {revisionMode
                  ? 'No bookmarked pages yet. Bookmark key pages to build a quick revision deck.'
                  : 'No pages available.'}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {visibleThumbPages.map((p) => {
                  const thumb = thumbUrls.get(p);
                  const active = p === currentPage;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onGoToPage(p)}
                      className={`group rounded-lg border p-1.5 text-center transition ${
                        active
                          ? 'border-[var(--folio-bronze)] bg-[var(--folio-surface-muted)]'
                          : 'border-[var(--folio-border)] hover:border-[var(--folio-border-strong)]'
                      }`}
                    >
                      <div className="aspect-[3/4] w-full overflow-hidden rounded bg-white flex items-center justify-center">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={`Thumbnail page ${p}`}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-stone-400">{p}</span>
                        )}
                      </div>
                      <span className="mt-1 block font-mono text-[11px] text-[var(--folio-stone)] tabular-nums">
                        Page {p}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'toc' && (
          <div>
            {outline.length > 0 ? (
              renderOutlineItems(outline)
            ) : (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[var(--folio-ink)]">
                  No embedded table of contents
                </p>
                <p className="mt-1.5 text-xs text-[var(--folio-stone)]">
                  This PDF file does not contain an internal outline. Use Pages or Search to jump
                  directly.
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'bookmarks' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddBookmark}
              className="space-y-2.5 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3"
            >
              <p className="text-xs font-medium text-[var(--folio-ink)]">
                Bookmark Page {currentPage}
              </p>
              <input
                type="text"
                value={bmLabel}
                onChange={(e) => setBmLabel(e.target.value)}
                placeholder={`Label (default: Page ${currentPage})`}
                className="w-full rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)]"
              />
              <input
                type="text"
                value={bmNote}
                onChange={(e) => setBmNote(e.target.value)}
                placeholder="Optional short note…"
                className="w-full rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)]"
              />
              <button
                type="submit"
                className="w-full rounded-md bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-bg)]"
              >
                Save Bookmark
              </button>
            </form>

            {bookmarks.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--folio-stone)]">
                No bookmarks saved for this book yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {bookmarks.map((bm) => (
                  <li
                    key={bm.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3"
                  >
                    <button
                      type="button"
                      onClick={() => onGoToPage(bm.pageNumber)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-medium text-[var(--folio-ink)]">
                        {bm.label || `Page ${bm.pageNumber}`}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--folio-bronze-deep)] tabular-nums">
                        Page {bm.pageNumber}
                      </p>
                      {bm.note && (
                        <p className="mt-1 text-xs text-[var(--folio-stone)]">{bm.note}</p>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete bookmark ${bm.label || bm.pageNumber}`}
                      onClick={() => handleDeleteBookmark(bm.id)}
                      className="text-[var(--folio-stone)] hover:text-[var(--folio-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveNote}
              className="space-y-2.5 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3"
            >
              <p className="text-xs font-medium text-[var(--folio-ink)]">
                {editingNoteId ? 'Edit Note' : `Add Note for Page ${currentPage}`}
              </p>
              <textarea
                rows={3}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Write a page-linked study note…"
                className="w-full rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-2.5 py-2 text-xs text-[var(--folio-ink)]"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 rounded-md bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-bg)]"
                >
                  {editingNoteId ? 'Update Note' : 'Save Note'}
                </button>
                {editingNoteId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNoteId(null);
                      setNoteInput('');
                    }}
                    className="rounded-md border border-[var(--folio-border)] px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>

            {notes.length > 0 && (
              <input
                type="search"
                value={noteFilter}
                onChange={(e) => setNoteFilter(e.target.value)}
                placeholder="Filter notes…"
                aria-label="Filter notes"
                className="w-full rounded-md border border-[var(--folio-border)] bg-[var(--folio-bg)] px-2.5 py-1.5 text-xs text-[var(--folio-ink)]"
              />
            )}

            {filteredNotes.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--folio-stone)]">
                No notes yet. Notes remain private on this device.
              </p>
            ) : (
              <ul className="space-y-2">
                {filteredNotes.map((n) => (
                  <li
                    key={n.id}
                    className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onGoToPage(n.pageNumber)}
                        className="font-mono text-[11px] font-medium text-[var(--folio-bronze-deep)] hover:underline tabular-nums"
                      >
                        Page {n.pageNumber}
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(n.id);
                            setNoteInput(n.content);
                          }}
                          className="text-[11px] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete note on page ${n.pageNumber}`}
                          onClick={() => handleDeleteNote(n.id)}
                          className="text-[var(--folio-stone)] hover:text-[var(--folio-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[var(--folio-ink)]">
                      {n.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {highlights.length > 0 && (
              <div className="border-t border-[var(--folio-border)] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
                  Highlights ({highlights.length})
                </p>
                <ul className="mt-2 space-y-2">
                  {highlights.map((hl) => (
                    <li
                      key={hl.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onGoToPage(hl.pageNumber)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="font-mono text-[10px] text-[var(--folio-bronze-deep)]">
                          Page {hl.pageNumber}
                        </span>
                        <p className="mt-0.5 line-clamp-2 text-[var(--folio-ink)]">
                          &ldquo;{hl.text}&rdquo;
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete highlight"
                        onClick={() => handleDeleteHighlight(hl.id)}
                        className="text-[var(--folio-stone)] hover:text-[var(--folio-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {activeTab === 'search' && (
          <div className="space-y-4">
            <div>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search embedded PDF text…"
                aria-label="Search PDF text"
                className="w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-xs text-[var(--folio-ink)]"
              />
              <p className="mt-1.5 text-[11px] text-[var(--folio-stone)] tabular-nums">
                {indexedCount} of {totalPages} pages indexed locally
              </p>
            </div>

            {hasEmbeddedText === false && (
              <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3.5 text-xs">
                <p className="font-medium text-[var(--folio-ink)]">
                  No embedded text detected
                </p>
                <p className="mt-1 leading-relaxed text-[var(--folio-stone)]">
                  This appears to be a scanned PDF. Text search and highlighting require running
                  optional on-device OCR first.
                </p>
              </div>
            )}

            {searching ? (
              <p className="text-xs text-[var(--folio-stone)]">Searching local index…</p>
            ) : searchQuery.trim() && searchResults.length === 0 ? (
              <p className="text-xs text-[var(--folio-stone)]">
                No matches found for &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              <ul className="space-y-2">
                {searchResults.map((match) => (
                  <li key={`${match.source}-${match.pageNumber}`}>
                    <button
                      type="button"
                      onClick={() => onGoToPage(match.pageNumber)}
                      className="w-full rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3 text-left transition hover:border-[var(--folio-bronze)]"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono font-medium text-[var(--folio-bronze-deep)] tabular-nums">
                          Page {match.pageNumber}
                        </span>
                        <span className="text-[var(--folio-stone)] tabular-nums">
                          {match.matchCount} {match.matchCount === 1 ? 'match' : 'matches'} ·{' '}
                          {match.source}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--folio-ink)]">
                        {match.snippet}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* S18 Optional On-Device OCR Opt-In */}
            <div className="border-t border-[var(--folio-border)] pt-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--folio-ink)]">
                  <ScanText className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
                  On-Device OCR (Optional)
                </span>
                <button
                  type="button"
                  onClick={() => void updatePrefs({ ocrOptIn: !prefs.ocrOptIn })}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                    prefs.ocrOptIn
                      ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                      : 'border border-[var(--folio-border)] text-[var(--folio-stone)]'
                  }`}
                >
                  {prefs.ocrOptIn && <Check className="h-3 w-3" />}
                  {prefs.ocrOptIn ? 'Enabled' : 'Enable OCR'}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--folio-stone)]">
                Runs inside a local Web Worker on your device. Language packs (~4 MB) download once
                and OCR output stays strictly in IndexedDB.
              </p>

              {prefs.ocrOptIn && (
                <div className="mt-3 space-y-2.5 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3">
                  <div>
                    <label
                      htmlFor="ocr-lang"
                      className="block text-[11px] text-[var(--folio-stone)]"
                    >
                      Language Pack
                    </label>
                    <select
                      id="ocr-lang"
                      value={prefs.ocrLanguage}
                      onChange={(e) => void updatePrefs({ ocrLanguage: e.target.value })}
                      className="mt-1 w-full rounded-md border border-[var(--folio-border)] bg-[var(--folio-surface)] px-2 py-1.5 text-xs text-[var(--folio-ink)]"
                    >
                      {OCR_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label} ({l.estimatedPackSize})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="ocr-scope"
                      className="block text-[11px] text-[var(--folio-stone)]"
                    >
                      Pages to Process
                    </label>
                    <select
                      id="ocr-scope"
                      value={ocrScope}
                      onChange={(e) =>
                        setOcrScope(e.target.value as 'current' | 'range' | 'all')
                      }
                      className="mt-1 w-full rounded-md border border-[var(--folio-border)] bg-[var(--folio-surface)] px-2 py-1.5 text-xs text-[var(--folio-ink)]"
                    >
                      <option value="current">Current page (Page {currentPage})</option>
                      <option value="range">Next 5 pages</option>
                      <option value="all">Whole document ({totalPages} pages)</option>
                    </select>
                  </div>

                  {ocrProgress ? (
                    <div className="space-y-2">
                      <div className="flex justify-between text-[11px] text-[var(--folio-stone)] tabular-nums">
                        <span>{ocrProgress.statusMessage}</span>
                        <span>
                          {ocrProgress.completedCount}/{ocrProgress.totalToProcess}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--folio-surface-muted)]">
                        <div
                          className="h-full bg-[var(--folio-bronze)] transition-all"
                          style={{ width: `${ocrProgress.pageProgress}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => ocrAbort?.abort()}
                        className="text-xs font-medium text-[var(--folio-danger)] underline"
                      >
                        Cancel OCR
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartOcr}
                      className="w-full rounded-md bg-[var(--folio-ink)] px-3 py-1.5 text-xs font-medium text-[var(--folio-bg)]"
                    >
                      Run Local OCR
                    </button>
                  )}

                  {ocrError && (
                    <p className="text-[11px] text-[var(--folio-danger)]">{ocrError}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
