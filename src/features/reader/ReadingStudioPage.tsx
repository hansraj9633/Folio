import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  ChevronLeft,
  ChevronRight,
  Columns2,
  EyeOff,
  FileText,
  Highlighter,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeft,
  Search,
  Square,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { db } from '../../services/storage/db';
import {
  addTextHighlight,
  createBookmark,
  updateBookSettings,
  updateReadingPosition,
} from '../../services/storage/libraryService';
import {
  extractPageTextBoxes,
  extractPdfOutline,
  InvalidPdfError,
  openPdfProxy,
  PasswordRequiredError,
  PdfPageRenderer,
  type RenderedPageResult,
  type TextSpanBox,
} from '../../services/pdf/pdfDocumentService';
import {
  computePageWindow,
  computeRenderScale,
  computeVisibleSpreadPages,
  resolveEffectiveLayout,
} from '../../services/pdf/pageWindowPlanner';
import { StPageFlipAdapter } from '../../services/flip/StPageFlipAdapter';
import { getTemplateById } from '../../services/templates/templatesCatalog';
import { audioService } from '../../services/audio/audioService';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import {
  ReaderSidePanel,
  type ReaderPanelTab,
} from '../../components/reader/ReaderSidePanel';
import { ReaderAppearanceSheet } from '../../components/reader/ReaderAppearanceSheet';
import type {
  Book,
  Bookmark,
  BookSettings,
  LayoutMode,
  PageNote,
  PdfOutlineItem,
  TextHighlight,
} from '../../types/folio';

export const ReadingStudioPage: React.FC = () => {
  const { bookId } = useParams<{ bookId: string }>();
  const navigate = useNavigate();
  const { prefs, resolvedTheme, updatePrefs } = useFolioPreferences();

  const [book, setBook] = useState<Book | null>(null);
  const [settings, setSettings] = useState<BookSettings | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notes, setNotes] = useState<PageNote[]>([]);
  const [highlights, setHighlights] = useState<TextHighlight[]>([]);
  const [outline, setOutline] = useState<PdfOutlineItem[]>([]);

  const [proxy, setProxy] = useState<PDFDocumentProxy | null>(null);
  const [renderer, setRenderer] = useState<PdfPageRenderer | null>(null);
  const [loadingState, setLoadingState] = useState<'loading' | 'password' | 'error' | 'ready'>(
    'loading'
  );
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordWrong, setPasswordWrong] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageJumpInput, setPageJumpInput] = useState('1');
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number }>({
    width: 595,
    height: 842,
  });

  // UI & Panels
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<ReaderPanelTab>('thumbnails');
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [highlightToolActive, setHighlightToolActive] = useState(false);
  const [textBoxesByPage, setTextBoxesByPage] = useState<Map<number, TextSpanBox[]>>(new Map());
  const [renderedPages, setRenderedPages] = useState<Map<number, RenderedPageResult>>(new Map());

  const stageRef = useRef<HTMLDivElement>(null);
  const flipHostRef = useRef<HTMLDivElement>(null);
  const flipAdapterRef = useRef<StPageFlipAdapter | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastPositionSaveRef = useRef<number>(Date.now());
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 680,
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mql) return;
    setPrefersReducedMotion(mql.matches);
    const onChange = () => setPrefersReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const refreshAnnotations = useCallback(async () => {
    if (!bookId) return;
    const [bms, nts, hls] = await Promise.all([
      db.bookmarks.where('bookId').equals(bookId).sortBy('pageNumber'),
      db.notes.where('bookId').equals(bookId).sortBy('pageNumber'),
      db.highlights.where('bookId').equals(bookId).toArray(),
    ]);
    setBookmarks(bms);
    setNotes(nts);
    setHighlights(hls);
  }, [bookId]);

  const loadDocument = useCallback(
    async (password?: string) => {
      if (!bookId) return;
      setLoadingState('loading');
      setErrorDetail('');

      const foundBook = await db.books.get(bookId);
      if (!foundBook) {
        setLoadingState('error');
        setErrorDetail('This book could not be found in your local library.');
        return;
      }

      const foundSettings =
        (await db.bookSettings.get(bookId)) ?? {
          bookId,
          templateId: prefs.defaultTemplateId,
          soundProfileId: prefs.defaultSoundProfileId,
          volume: prefs.defaultVolume,
          layoutMode: prefs.defaultLayoutMode,
          zoom: prefs.defaultZoom,
          fitMode: 'fit-page' as const,
          lastPage: 1,
          flipMode: prefs.defaultFlipMode,
        };

      setBook(foundBook);
      setSettings(foundSettings);
      const startPage = Math.max(1, Math.min(foundBook.pageCount, foundSettings.lastPage || 1));
      setCurrentPage(startPage);
      setPageJumpInput(String(startPage));
      await refreshAnnotations();

      try {
        const pdfProxy = await openPdfProxy(foundBook.fileBlob, password);
        const pageRenderer = new PdfPageRenderer(pdfProxy, 16);
        const dims = await pageRenderer.getPageDimensions(startPage);
        const toc = await extractPdfOutline(pdfProxy);

        setProxy(pdfProxy);
        setRenderer(pageRenderer);
        setPageDimensions(dims);
        setOutline(toc);
        setLoadingState('ready');
      } catch (err: unknown) {
        if (err instanceof PasswordRequiredError) {
          setPasswordWrong(err.incorrectPassword);
          setLoadingState('password');
          return;
        }
        setLoadingState('error');
        setErrorDetail(
          err instanceof InvalidPdfError
            ? err.message
            : 'Unable to open this PDF locally. The file may be damaged.'
        );
      }
    },
    [
      bookId,
      prefs.defaultFlipMode,
      prefs.defaultLayoutMode,
      prefs.defaultSoundProfileId,
      prefs.defaultTemplateId,
      prefs.defaultVolume,
      prefs.defaultZoom,
      refreshAnnotations,
    ]
  );

  useEffect(() => {
    void loadDocument();
    return () => {
      flipAdapterRef.current?.destroy();
      flipAdapterRef.current = null;
    };
  }, [loadDocument]);

  useEffect(() => {
    return () => {
      renderer?.destroy();
      void proxy?.cleanup();
    };
  }, [renderer, proxy]);

  // Measure available stage size cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loadingState]);

  const effectiveLayout = useMemo<'single' | 'double'>(() => {
    return resolveEffectiveLayout(settings?.layoutMode ?? 'auto', stageSize.width);
  }, [settings?.layoutMode, stageSize.width]);

  const useRealisticCurl = useMemo(() => {
    if (!settings) return false;
    if (prefersReducedMotion || prefs.reducedMotionOverride) return false;
    if (settings.flipMode !== 'realistic') return false;
    if (Math.abs(settings.zoom - 1) > 0.05) return false;
    if (highlightToolActive) return false;
    return true;
  }, [settings, prefersReducedMotion, prefs.reducedMotionOverride, highlightToolActive]);

  const template = useMemo(
    () => getTemplateById(settings?.templateId || 'classic-hardcover'),
    [settings?.templateId]
  );

  // Compute CSS & render dimensions for a single page inside the book frame
  const pageGeometry = useMemo(() => {
    const padX = template.framePaddingPx * 2 + 28;
    const padY = template.framePaddingPx * 2 + 24;
    const availW = Math.max(200, stageSize.width - padX);
    const availH = Math.max(260, stageSize.height - padY);
    const perPageTargetW = effectiveLayout === 'double' ? availW / 2 : availW;

    return computeRenderScale({
      pageWidthPts: pageDimensions.width,
      pageHeightPts: pageDimensions.height,
      targetWidthPx: perPageTargetW,
      targetHeightPx: availH,
      zoom: settings?.zoom ?? 1,
      fitMode: settings?.fitMode ?? 'fit-page',
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      maxDpr: 2,
    });
  }, [
    template.framePaddingPx,
    stageSize.width,
    stageSize.height,
    effectiveLayout,
    pageDimensions.width,
    pageDimensions.height,
    settings?.zoom,
    settings?.fitMode,
  ]);

  const scaleKey = `${Math.round(pageGeometry.renderScale * 100)}`;

  // Persist reading position on page change
  useEffect(() => {
    if (!book || loadingState !== 'ready') return;
    setPageJumpInput(String(currentPage));
    const now = Date.now();
    const delta = Math.min(60000, now - lastPositionSaveRef.current);
    lastPositionSaveRef.current = now;
    void updateReadingPosition(book.id, currentPage, book.pageCount, delta);
  }, [book, currentPage, loadingState]);

  const playTurnAudio = useCallback(
    (direction: 'next' | 'prev') => {
      if (!settings) return;
      void audioService.playTurn({
        profileId: settings.soundProfileId,
        volume: settings.volume,
        muted: prefs.globalMute,
        direction,
        useDirectionVariation: prefs.soundDirectionVariation,
      });
    },
    [settings, prefs.globalMute, prefs.soundDirectionVariation]
  );

  // Initialize / update StPageFlipAdapter when in realistic curl mode
  useEffect(() => {
    if (!useRealisticCurl || loadingState !== 'ready' || !book || !flipHostRef.current) {
      flipAdapterRef.current?.destroy();
      flipAdapterRef.current = null;
      return;
    }

    const adapter = new StPageFlipAdapter();
    adapter.initialize(flipHostRef.current, {
      totalPages: book.pageCount,
      startPage: currentPage,
      pageWidth: pageGeometry.cssWidth,
      pageHeight: pageGeometry.cssHeight,
      mode: effectiveLayout,
      showCover: true,
      drawShadow: true,
      flippingTimeMs: 520,
      paperTint: template.paperTint,
      pageRadiusPx: template.pageRadiusPx,
    });

    const unsubChange = adapter.onPageChange((newPage) => {
      setCurrentPage(newPage);
    });
    const unsubStart = adapter.onFlipStart((dir) => {
      playTurnAudio(dir);
    });

    flipAdapterRef.current = adapter;

    // Immediately hydrate any already rendered pages
    renderedPages.forEach((res, pNum) => {
      adapter.setPageBitmap(pNum, res.dataUrl);
    });

    return () => {
      unsubChange();
      unsubStart();
      adapter.destroy();
      if (flipAdapterRef.current === adapter) {
        flipAdapterRef.current = null;
      }
    };
    // Re-init only on structural mode/template/book change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useRealisticCurl, loadingState, book?.id, effectiveLayout, template.id]);

  // Resize adapter cleanly when viewport changes
  useEffect(() => {
    if (useRealisticCurl && flipAdapterRef.current) {
      flipAdapterRef.current.setSize(pageGeometry.cssWidth, pageGeometry.cssHeight);
    }
  }, [useRealisticCurl, pageGeometry.cssWidth, pageGeometry.cssHeight]);

  // Rolling window page render scheduler (visible first, then small neighbor window, prune off-window)
  useEffect(() => {
    if (!renderer || !book || loadingState !== 'ready') return;
    let cancelled = false;

    const plan = computePageWindow({
      currentPage,
      totalPages: book.pageCount,
      layoutMode: effectiveLayout,
      showCover: true,
      prefetchBefore: 2,
      prefetchAfter: 3,
    });

    const orderedToRender = [...plan.visiblePages, ...plan.prefetchPages];

    (async () => {
      for (const pageNum of orderedToRender) {
        if (cancelled) break;
        const cached = renderer.getCached(pageNum, scaleKey);
        if (cached) {
          setRenderedPages((prev) => {
            if (prev.get(pageNum)?.scaleKey === scaleKey) return prev;
            const next = new Map(prev);
            next.set(pageNum, cached);
            return next;
          });
          flipAdapterRef.current?.setPageBitmap(pageNum, cached.dataUrl);
          continue;
        }
        try {
          const result = await renderer.renderPage(pageNum, pageGeometry.renderScale, scaleKey);
          if (cancelled) break;
          setRenderedPages((prev) => {
            const next = new Map(prev);
            next.set(pageNum, result);
            // Bound state map to rolling window
            for (const existingPage of next.keys()) {
              if (!plan.retainPages.includes(existingPage)) {
                next.delete(existingPage);
                flipAdapterRef.current?.setPageBitmap(existingPage, null);
              }
            }
            return next;
          });
          flipAdapterRef.current?.setPageBitmap(pageNum, result.dataUrl);
        } catch {
          // Ignore cancelled render task
        }
      }
      renderer.pruneOutsidePages(plan.retainPages, scaleKey);
    })();

    return () => {
      cancelled = true;
    };
  }, [renderer, book, loadingState, currentPage, effectiveLayout, pageGeometry.renderScale, scaleKey]);

  // Fetch selectable text boxes when highlight tool is active
  useEffect(() => {
    if (!highlightToolActive || !proxy || !book) return;
    const spread = computeVisibleSpreadPages(currentPage, book.pageCount, effectiveLayout, true);
    let cancelled = false;
    (async () => {
      for (const p of spread) {
        if (textBoxesByPage.has(p)) continue;
        try {
          const boxes = await extractPageTextBoxes(proxy, p);
          if (!cancelled) {
            setTextBoxesByPage((prev) => {
              const next = new Map(prev);
              next.set(p, boxes);
              return next;
            });
          }
        } catch {
          // ignore
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [highlightToolActive, proxy, book, currentPage, effectiveLayout, textBoxesByPage]);

  const navigateToPage = useCallback(
    (targetPage: number, animate = false) => {
      if (!book) return;
      const clamped = Math.max(1, Math.min(book.pageCount, targetPage));
      if (clamped === currentPage) return;

      if (useRealisticCurl && flipAdapterRef.current) {
        flipAdapterRef.current.goToPage(clamped, animate);
      } else {
        playTurnAudio(clamped > currentPage ? 'next' : 'prev');
        setCurrentPage(clamped);
      }
    },
    [book, currentPage, useRealisticCurl, playTurnAudio]
  );

  const handleNext = useCallback(() => {
    if (!book || currentPage >= book.pageCount) return;
    if (useRealisticCurl && flipAdapterRef.current) {
      flipAdapterRef.current.next();
    } else {
      const step = effectiveLayout === 'double' && currentPage > 1 ? 2 : 1;
      navigateToPage(Math.min(book.pageCount, currentPage + step), true);
    }
  }, [book, currentPage, useRealisticCurl, effectiveLayout, navigateToPage]);

  const handlePrev = useCallback(() => {
    if (!book || currentPage <= 1) return;
    if (useRealisticCurl && flipAdapterRef.current) {
      flipAdapterRef.current.previous();
    } else {
      const step = effectiveLayout === 'double' && currentPage > 2 ? 2 : 1;
      navigateToPage(Math.max(1, currentPage - step), true);
    }
  }, [book, currentPage, useRealisticCurl, effectiveLayout, navigateToPage]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Home' && book) {
        e.preventDefault();
        navigateToPage(1);
      } else if (e.key === 'End' && book) {
        e.preventDefault();
        navigateToPage(book.pageCount);
      } else if (e.key === 'Escape') {
        if (focusMode) setFocusMode(false);
        else if (appearanceOpen) setAppearanceOpen(false);
        else if (panelOpen) setPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNext, handlePrev, book, navigateToPage, focusMode, appearanceOpen, panelOpen]);

  const handleUpdateBookSettings = async (patch: Partial<BookSettings>) => {
    if (!book || !settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    await updateBookSettings(book.id, patch);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleToggleQuickBookmark = async () => {
    if (!book) return;
    const existing = bookmarks.find((b) => b.pageNumber === currentPage);
    if (existing) {
      await db.bookmarks.delete(existing.id);
    } else {
      await createBookmark(book.id, currentPage, `Page ${currentPage}`);
    }
    await refreshAnnotations();
  };

  const handleCycleLayout = () => {
    if (!settings) return;
    const order: LayoutMode[] = ['auto', 'double', 'single'];
    const idx = order.indexOf(settings.layoutMode);
    const next = order[(idx + 1) % order.length];
    void handleUpdateBookSettings({ layoutMode: next });
  };

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(pageJumpInput, 10);
    if (!Number.isNaN(num)) {
      navigateToPage(num, false);
    }
  };

  const handleHighlightSpan = async (pageNumber: number, box: TextSpanBox) => {
    if (!book) return;
    await addTextHighlight({
      bookId: book.id,
      pageNumber,
      text: box.str,
      color: 'amber',
      rectangles: [{ x: box.xPct, y: box.yPct, width: box.wPct, height: box.hPct }],
    });
    await refreshAnnotations();
  };

  const isBookmarked = bookmarks.some((b) => b.pageNumber === currentPage);
  const progressPct =
    book && book.pageCount > 0 ? Math.min(100, Math.round((currentPage / book.pageCount) * 100)) : 0;

  const visibleSpread = book
    ? computeVisibleSpreadPages(currentPage, book.pageCount, effectiveLayout, true)
    : [1];

  const deskBackground =
    resolvedTheme === 'dark' ? template.studioBgDark : template.studioBg;

  if (loadingState === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--folio-bg)] text-[var(--folio-ink)] p-6">
        <FileText className="h-8 w-8 text-[var(--folio-bronze-deep)]" />
        <p className="mt-3 font-display text-lg">Preparing your volume…</p>
      </div>
    );
  }

  if (loadingState === 'password') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--folio-bg)] p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadDocument(passwordInput);
          }}
          className="w-full max-w-md rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 shadow-xl"
        >
          <div className="flex items-center gap-2 text-[var(--folio-bronze-deep)]">
            <Lock className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Protected Document
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[var(--folio-ink)]">
            {book?.title || 'Enter PDF Password'}
          </h1>
          <p className="mt-2 text-sm text-[var(--folio-stone)]">
            This password is verified locally in your browser and is not saved to disk.
          </p>
          {passwordWrong && (
            <p className="mt-2 text-xs font-medium text-[var(--folio-danger)]">
              Incorrect password. Please try again.
            </p>
          )}
          <input
            type="password"
            autoFocus
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="PDF password"
            className="mt-4 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
          />
          <div className="mt-5 flex justify-end gap-2">
            <Link
              to="/library"
              className="rounded-lg border border-[var(--folio-border)] px-4 py-2 text-sm text-[var(--folio-stone)]"
            >
              Back to Library
            </Link>
            <button
              type="submit"
              className="rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-sm font-medium text-[var(--folio-bg)]"
            >
              Unlock Book
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (loadingState === 'error' || !book || !settings) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--folio-bg)] p-6 text-center">
        <h1 className="font-display text-2xl font-semibold text-[var(--folio-ink)]">
          Unable to open book
        </h1>
        <p className="mt-2 max-w-md text-sm text-[var(--folio-stone)]">{errorDetail}</p>
        <button
          type="button"
          onClick={() => navigate('/library')}
          className="mt-6 rounded-lg bg-[var(--folio-ink)] px-5 py-2.5 text-sm font-medium text-[var(--folio-bg)]"
        >
          Return to Bookshelf
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="reading-studio"
      data-current-page={currentPage}
      data-template={template.id}
      className="flex h-dvh w-full flex-col overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: deskBackground }}
    >
      {/* Top Bar (hidden in Focus mode) */}
      {!focusMode && (
        <header className="z-30 flex items-center justify-between gap-3 border-b border-[var(--folio-border)] bg-[var(--folio-surface)]/92 px-3 py-2 backdrop-blur-sm sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              to="/library"
              aria-label="Back to library"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <button
              type="button"
              aria-label="Toggle reading tools panel"
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen((v) => !v)}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition ${
                panelOpen
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border-[var(--folio-border)] text-[var(--folio-ink)]'
              }`}
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-medium text-[var(--folio-ink)]">{book.title}</h1>
              <p className="hidden sm:block text-[11px] text-[var(--folio-stone)] tabular-nums">
                Page {currentPage} of {book.pageCount} · {progressPct}% · {template.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={isBookmarked ? 'Remove page bookmark' : 'Bookmark current page'}
              onClick={handleToggleQuickBookmark}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                isBookmarked
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-bronze)]/15 text-[var(--folio-bronze-deep)]'
                  : 'border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <BookmarkIcon className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
            </button>

            <button
              type="button"
              aria-label="Toggle highlight mode"
              aria-pressed={highlightToolActive}
              onClick={() => setHighlightToolActive((v) => !v)}
              className={`hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                highlightToolActive
                  ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <Highlighter className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Search inside book"
              onClick={() => {
                setPanelTab('search');
                setPanelOpen(true);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Open book templates and sound appearance"
              onClick={() => setAppearanceOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--folio-border)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)] min-h-[36px]"
            >
              <Palette className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
              <span className="hidden md:inline">Presentation</span>
            </button>

            <button
              type="button"
              aria-label="Enter focus mode"
              onClick={() => setFocusMode(true)}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
            >
              <EyeOff className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Focus mode restore pill */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="fixed top-3 right-3 z-40 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)]/90 px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] shadow-md backdrop-blur-sm"
        >
          Show Controls
        </button>
      )}

      {/* Main Workspace: Collapsible Side Panel + Book Stage */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <ReaderSidePanel
          open={panelOpen && !focusMode}
          activeTab={panelTab}
          onTabChange={setPanelTab}
          onClose={() => setPanelOpen(false)}
          bookId={book.id}
          currentPage={currentPage}
          totalPages={book.pageCount}
          proxy={proxy}
          renderer={renderer}
          outline={outline}
          onGoToPage={(p) => navigateToPage(p, false)}
          bookmarks={bookmarks}
          notes={notes}
          highlights={highlights}
          onRefreshAnnotations={refreshAnnotations}
        />

        {/* Book Stage */}
        <main
          ref={stageRef}
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
          }}
          onTouchEnd={(e) => {
            if (!touchStartRef.current || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
            const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (!useRealisticCurl && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0) handleNext();
              else handlePrev();
            }
          }}
          className="relative flex flex-1 items-center justify-center overflow-auto p-3 sm:p-6"
        >
          {/* Dismissible first-time reading hint */}
          {!prefs.readerHintDismissed && !focusMode && (
            <div className="absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)]/95 px-3.5 py-2 text-xs text-[var(--folio-ink)] shadow-md backdrop-blur-xs">
              <span className="truncate">
                Drag a page corner, tap margins, or use arrow keys to turn pages.
              </span>
              <button
                type="button"
                aria-label="Dismiss reading hint"
                onClick={() => void updatePrefs({ readerHintDismissed: true })}
                className="shrink-0 text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Book Cover Frame Presentation Layer (never alters PDF content) */}
          <div
            className="relative transition-all duration-200"
            style={{
              backgroundColor: template.coverFrameColor,
              borderColor: template.coverBorderColor,
              borderWidth: '1px',
              borderStyle: 'solid',
              borderRadius: `${template.pageRadiusPx + 4}px`,
              padding: `${template.framePaddingPx}px`,
              boxShadow: template.showPageStack
                ? `0 22px 48px -14px rgba(0,0,0,0.38), inset 0 0 0 1px rgba(255,255,255,0.08)`
                : '0 14px 32px -12px rgba(0,0,0,0.22)',
            }}
          >
            {/* Optional Silk Corner Ribbon */}
            {template.showCornerRibbon && isBookmarked && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-1 right-7 z-20 h-9 w-3 bg-[var(--folio-bronze)] shadow"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)' }}
              />
            )}

            {/* Realistic 3D Page Curl Host */}
            {useRealisticCurl ? (
              <div className="relative">
                {/* Intentional inner endpaper ex-libris on left half while front cover is solo */}
                {effectiveLayout === 'double' && currentPage === 1 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 z-0 flex w-1/2 flex-col items-center justify-center p-8 text-center"
                  >
                    <div
                      className="flex h-full w-full flex-col items-center justify-center rounded border px-6"
                      style={{
                        borderColor: 'rgba(180, 154, 112, 0.25)',
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      }}
                    >
                      <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#B49A70]/80">
                        Ex Libris · Folio
                      </span>
                      <p className="mt-3 max-w-[200px] font-display text-base font-medium leading-snug text-[#F4F0E8]/75 line-clamp-3">
                        {book.title}
                      </p>
                      {book.author && (
                        <p className="mt-1.5 text-xs text-[#F4F0E8]/50">{book.author}</p>
                      )}
                    </div>
                  </div>
                )}

                <div
                  ref={flipHostRef}
                  data-testid="flip-book-canvas"
                  className="relative z-10 overflow-hidden"
                  style={{
                    borderRadius: `${template.pageRadiusPx}px`,
                  }}
                />

                {/* Subtle center spine crease on resting two-page spreads */}
                {effectiveLayout === 'double' &&
                  currentPage > 1 &&
                  currentPage < book.pageCount && (
                    <div
                      aria-hidden="true"
                      className="folio-spine-gutter pointer-events-none absolute inset-y-0 left-1/2 z-20 w-9 -translate-x-1/2"
                      style={{ opacity: Math.min(0.85, template.spineShadowStrength * 2.6) }}
                    />
                  )}

                {/* Left/Right margin quick-turn accessible buttons */}
                <button
                  type="button"
                  aria-label="Turn to previous page"
                  onClick={handlePrev}
                  disabled={currentPage <= 1}
                  className="hidden lg:flex absolute top-1/2 -left-11 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full border border-[var(--folio-border-strong)] bg-[var(--folio-surface)]/90 text-[var(--folio-ink)] shadow disabled:opacity-25 hover:border-[var(--folio-bronze)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Turn to next page"
                  onClick={handleNext}
                  disabled={currentPage >= book.pageCount}
                  className="hidden lg:flex absolute top-1/2 -right-11 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-full border border-[var(--folio-border-strong)] bg-[var(--folio-surface)]/90 text-[var(--folio-ink)] shadow disabled:opacity-25 hover:border-[var(--folio-bronze)]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              /* Fallback / Zoomed / Reduced-Motion Crisp Spread View */
              <div
                data-testid="spread-fallback-view"
                className="relative flex items-stretch justify-center overflow-hidden bg-white"
                style={{
                  borderRadius: `${template.pageRadiusPx}px`,
                  boxShadow: template.showPageStack
                    ? `3px 0 0 ${template.pageEdgeColor}, 6px 0 0 rgba(0,0,0,0.08)`
                    : undefined,
                }}
              >
                {visibleSpread.map((pageNum, idx) => {
                  const rendered = renderedPages.get(pageNum);
                  const pageHighlights = highlights.filter((h) => h.pageNumber === pageNum);
                  const boxes = textBoxesByPage.get(pageNum) || [];

                  return (
                    <div
                      key={pageNum}
                      className="relative bg-white select-none"
                      style={{
                        width: `${pageGeometry.cssWidth}px`,
                        height: `${pageGeometry.cssHeight}px`,
                      }}
                    >
                      {rendered ? (
                        <img
                          src={rendered.dataUrl}
                          alt={`Page ${pageNum}`}
                          className="h-full w-full object-contain block"
                          draggable={false}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-stone-400">
                          Rendering page {pageNum}…
                        </div>
                      )}

                      {/* Stored Text Highlights Overlay */}
                      {pageHighlights.map((hl) =>
                        hl.rectangles.map((r, rIdx) => (
                          <div
                            key={`${hl.id}-${rIdx}`}
                            aria-label={`Highlighted text: ${hl.text}`}
                            className="pointer-events-none absolute bg-amber-300/35 mix-blend-multiply"
                            style={{
                              left: `${r.x}%`,
                              top: `${r.y}%`,
                              width: `${r.width}%`,
                              height: `${r.height}%`,
                            }}
                          />
                        ))
                      )}

                      {/* Interactive Text Highlighting Targets when highlight tool is active */}
                      {highlightToolActive &&
                        boxes.map((box, bIdx) => (
                          <button
                            key={bIdx}
                            type="button"
                            title={`Highlight "${box.str}"`}
                            onClick={() => void handleHighlightSpan(pageNum, box)}
                            className="absolute border border-transparent hover:bg-amber-300/40 hover:border-amber-600/40"
                            style={{
                              left: `${box.xPct}%`,
                              top: `${box.yPct}%`,
                              width: `${box.wPct}%`,
                              height: `${box.hPct}%`,
                            }}
                          />
                        ))}

                      {/* Tap Edge Navigation on Mobile / Fallback */}
                      {!highlightToolActive && (
                        <>
                          {idx === 0 && (
                            <button
                              type="button"
                              aria-label="Previous page tap area"
                              onClick={handlePrev}
                              className="absolute inset-y-0 left-0 w-1/4 cursor-pointer opacity-0"
                            />
                          )}
                          {idx === visibleSpread.length - 1 && (
                            <button
                              type="button"
                              aria-label="Next page tap area"
                              onClick={handleNext}
                              className="absolute inset-y-0 right-0 w-1/4 cursor-pointer opacity-0"
                            />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Realistic Center Spine Gutter in two-page mode */}
                {visibleSpread.length === 2 && (
                  <div
                    aria-hidden="true"
                    className="folio-spine-gutter pointer-events-none absolute inset-y-0 left-1/2 w-10 -translate-x-1/2"
                    style={{ opacity: Math.min(1, template.spineShadowStrength * 3) }}
                  />
                )}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Compact Bottom Controls Bar (hidden in Focus mode) */}
      {!focusMode && (
        <footer className="z-30 border-t border-[var(--folio-border)] bg-[var(--folio-surface)]/95 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-5">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
            {/* Prev / Page Indicator / Next */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={handlePrev}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-ink)] disabled:opacity-35 hover:border-[var(--folio-bronze)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <form onSubmit={handlePageJumpSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Jump to page number"
                  value={pageJumpInput}
                  onChange={(e) => setPageJumpInput(e.target.value)}
                  className="w-12 rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-1.5 py-1 text-center font-mono text-xs text-[var(--folio-ink)] tabular-nums"
                />
                <span className="font-mono text-xs text-[var(--folio-stone)] tabular-nums">
                  / {book.pageCount}
                </span>
              </form>

              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= book.pageCount}
                onClick={handleNext}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-ink)] disabled:opacity-35 hover:border-[var(--folio-bronze)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Progress Scrubber (desktop/tablet) */}
            <div className="hidden md:flex flex-1 max-w-xs items-center px-3">
              <input
                type="range"
                aria-label="Page scrubber"
                min={1}
                max={Math.max(1, book.pageCount)}
                value={currentPage}
                onChange={(e) => navigateToPage(parseInt(e.target.value, 10), false)}
                className="w-full accent-[var(--folio-bronze)]"
              />
            </div>

            {/* Sound, Zoom, Layout */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={prefs.globalMute ? 'Unmute page turn sound' : 'Mute page turn sound'}
                onClick={() => void updatePrefs({ globalMute: !prefs.globalMute })}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
              >
                {prefs.globalMute || settings.soundProfileId === 'silent' ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                aria-label="Zoom out"
                onClick={() =>
                  void handleUpdateBookSettings({
                    zoom: Math.max(0.6, Number((settings.zoom - 0.15).toFixed(2))),
                  })
                }
                className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Reset zoom to 100%"
                onClick={() => void handleUpdateBookSettings({ zoom: 1 })}
                className="hidden sm:inline-flex h-10 items-center justify-center rounded-lg border border-[var(--folio-border)] px-2 font-mono text-xs text-[var(--folio-ink)] tabular-nums"
              >
                {Math.round(settings.zoom * 100)}%
              </button>

              <button
                type="button"
                aria-label="Zoom in"
                onClick={() =>
                  void handleUpdateBookSettings({
                    zoom: Math.min(2.2, Number((settings.zoom + 0.15).toFixed(2))),
                  })
                }
                className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label={`Switch page layout (current: ${settings.layoutMode})`}
                onClick={handleCycleLayout}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--folio-border)] px-2.5 text-xs font-medium text-[var(--folio-ink)]"
              >
                {effectiveLayout === 'double' ? (
                  <Columns2 className="h-4 w-4" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
                <span className="hidden sm:inline capitalize">{settings.layoutMode}</span>
              </button>
            </div>
          </div>
        </footer>
      )}

      <ReaderAppearanceSheet
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
        bookSettings={settings}
        onUpdateBookSettings={handleUpdateBookSettings}
      />
    </div>
  );
};
