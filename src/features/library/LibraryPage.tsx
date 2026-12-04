import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Download,
  FolderPlus,
  Grid,
  Heart,
  LayoutList,
  Library as ShelfIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import { BookCoverCard } from '../../components/book/BookCoverCard';
import { ImportPdfDialog } from '../../components/dialogs/ImportPdfDialog';
import { FirstRunPrivacyDialog } from '../../components/dialogs/FirstRunPrivacyDialog';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import { db } from '../../services/storage/db';
import {
  deleteBookCascade,
  ensureCollection,
  importSampleMonograph,
} from '../../services/storage/libraryService';
import { formatBytes } from '../../services/pdf/pdfValidation';
import { getTemplateById } from '../../services/templates/templatesCatalog';
import { getSoundProfileById } from '../../services/audio/soundProfiles';
import type {
  Book,
  BookCollection,
  BookSettings,
  Collection,
  ReadingProgress,
} from '../../types/folio';

type ViewMode = 'shelf' | 'grid' | 'list';
type SortMode = 'recent' | 'title' | 'added';

const MiniBookThumb: React.FC<{ book: Book }> = ({ book }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!book.coverBlob) {
      setUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(book.coverBlob);
    setUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [book.coverBlob]);

  return (
    <div className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-[var(--folio-border)] bg-[var(--folio-surface-muted)]">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <BookOpen className="h-4 w-4 text-[var(--folio-bronze-deep)]" />
      )}
    </div>
  );
};

export const LibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const { prefs, updatePrefs } = useFolioPreferences();

  const [books, setBooks] = useState<Book[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, ReadingProgress>>(new Map());
  const [settingsMap, setSettingsMap] = useState<Map<string, BookSettings>>(new Map());
  const [collections, setCollections] = useState<Collection[]>([]);
  const [bookCollections, setBookCollections] = useState<BookCollection[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<ViewMode>('shelf');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCollectionId, setActiveCollectionId] = useState<string>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [showImport, setShowImport] = useState(false);
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false);

  // S07 Book Details panel
  const [inspectedBook, setInspectedBook] = useState<Book | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [allBooks, allProg, allSettings, allCols, allBookCols] = await Promise.all([
        db.books.toArray(),
        db.readingProgress.toArray(),
        db.bookSettings.toArray(),
        db.collections.orderBy('sortOrder').toArray(),
        db.bookCollections.toArray(),
      ]);
      setBooks(allBooks);
      setProgressMap(new Map(allProg.map((p) => [p.bookId, p])));
      setSettingsMap(new Map(allSettings.map((s) => [s.bookId, s])));
      setCollections(allCols);
      setBookCollections(allBookCols);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const handleRequestImport = () => {
    if (!prefs.firstRunNoticeSeen) {
      setShowPrivacyNotice(true);
    } else {
      setShowImport(true);
    }
  };

  const handleOpenBook = (book: Book) => {
    navigate(`/reader/${book.id}`);
  };

  const handleToggleFavorite = async (book: Book) => {
    await db.books.update(book.id, { isFavorite: !book.isFavorite, updatedAt: Date.now() });
    await loadLibrary();
  };

  const handleInspect = (book: Book) => {
    setInspectedBook(book);
    setEditTitle(book.title);
    setEditAuthor(book.author || '');
    setEditDesc(book.description || '');
    setConfirmDeleteId(null);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedBook) return;
    await db.books.update(inspectedBook.id, {
      title: editTitle.trim() || inspectedBook.title,
      author: editAuthor.trim() || undefined,
      description: editDesc.trim() || undefined,
      updatedAt: Date.now(),
    });
    const updated = await db.books.get(inspectedBook.id);
    if (updated) setInspectedBook(updated);
    await loadLibrary();
  };

  const handleToggleCollectionForBook = async (bookId: string, collectionId: string) => {
    const exists = bookCollections.some(
      (bc) => bc.bookId === bookId && bc.collectionId === collectionId
    );
    if (exists) {
      await db.bookCollections.delete([bookId, collectionId]);
    } else {
      await db.bookCollections.put({ bookId, collectionId });
    }
    await loadLibrary();
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    const col = await ensureCollection(newCollectionName);
    if (inspectedBook) {
      await db.bookCollections.put({ bookId: inspectedBook.id, collectionId: col.id });
    }
    setNewCollectionName('');
    await loadLibrary();
  };

  const handleExportOriginalPdf = (book: Book) => {
    const url = URL.createObjectURL(book.fileBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = book.originalFileName || `${book.title}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDeleteBook = async (bookId: string) => {
    await deleteBookCascade(bookId);
    setInspectedBook(null);
    setConfirmDeleteId(null);
    await loadLibrary();
  };

  const handleAddSample = async () => {
    if (!prefs.firstRunNoticeSeen) {
      await updatePrefs({ firstRunNoticeSeen: true });
    }
    const sample = await importSampleMonograph();
    await loadLibrary();
    navigate(`/reader/${sample.id}`);
  };

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = books.filter((b) => {
      if (favoritesOnly && !b.isFavorite) return false;
      if (activeCollectionId !== 'all') {
        const inCol = bookCollections.some(
          (bc) => bc.bookId === b.id && bc.collectionId === activeCollectionId
        );
        if (!inCol) return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.author && b.author.toLowerCase().includes(q)) ||
        b.originalFileName.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortMode === 'title') return a.title.localeCompare(b.title);
      if (sortMode === 'added') return b.createdAt - a.createdAt;
      const ra = a.lastOpenedAt ?? a.createdAt;
      const rb = b.lastOpenedAt ?? b.createdAt;
      return rb - ra;
    });
  }, [books, searchQuery, favoritesOnly, activeCollectionId, bookCollections, sortMode]);

  const continueReadingBooks = useMemo(() => {
    return books
      .filter((b) => Boolean(b.lastOpenedAt))
      .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
      .slice(0, 4);
  }, [books]);

  // Split shelf rows cleanly (5 books per shelf)
  const shelfRows = useMemo(() => {
    const rows: Book[][] = [];
    for (let i = 0; i < filteredBooks.length; i += 5) {
      rows.push(filteredBooks.slice(i, i + 5));
    }
    return rows;
  }, [filteredBooks]);

  const inspectedSettings = inspectedBook ? settingsMap.get(inspectedBook.id) : undefined;
  const inspectedProgress = inspectedBook ? progressMap.get(inspectedBook.id) : undefined;

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Import PDF" onPrimaryAction={handleRequestImport} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Library Controls Bar */}
        <div className="flex flex-col gap-4 border-b border-[var(--folio-border)] pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[var(--folio-ink)]">
              Your Bookshelf
            </h1>
            <p className="mt-1 text-sm text-[var(--folio-stone)] tabular-nums">
              {books.length} {books.length === 1 ? 'volume' : 'volumes'} stored locally on this
              device
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--folio-stone)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or author…"
                aria-label="Search library books"
                className="w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] py-2 pr-3 pl-9 text-sm text-[var(--folio-ink)] placeholder:text-[var(--folio-stone)] min-h-[40px]"
              />
            </div>

            <select
              aria-label="Sort books"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3 py-2 text-sm text-[var(--folio-ink)] min-h-[40px]"
            >
              <option value="recent">Recently Opened</option>
              <option value="added">Recently Added</option>
              <option value="title">Title (A–Z)</option>
            </select>

            <div
              role="group"
              aria-label="Library presentation"
              className="inline-flex rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] p-0.5"
            >
              <button
                type="button"
                aria-label="Bookshelf view"
                aria-pressed={viewMode === 'shelf'}
                onClick={() => setViewMode('shelf')}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition ${
                  viewMode === 'shelf'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                <ShelfIcon className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Cover grid view"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition ${
                  viewMode === 'grid'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                <Grid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition ${
                  viewMode === 'list'
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                <LayoutList className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Filter Tabs: All, Favorites, Collections */}
        {books.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveCollectionId('all');
                setFavoritesOnly(false);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition min-h-[34px] ${
                activeCollectionId === 'all' && !favoritesOnly
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border border-[var(--folio-border)] bg-[var(--folio-surface)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
              }`}
            >
              All Books
            </button>
            <button
              type="button"
              onClick={() => {
                setFavoritesOnly((v) => !v);
                setActiveCollectionId('all');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition min-h-[34px] ${
                favoritesOnly
                  ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                  : 'border border-[var(--folio-border)] bg-[var(--folio-surface)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
              }`}
            >
              <Heart className="h-3 w-3" />
              Favorites
            </button>
            {collections.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  setActiveCollectionId(col.id);
                  setFavoritesOnly(false);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition min-h-[34px] ${
                  activeCollectionId === col.id
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'border border-[var(--folio-border)] bg-[var(--folio-surface)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {col.name}
              </button>
            ))}
          </div>
        )}

        {/* Loading or Empty State */}
        {loading ? (
          <div className="py-24 text-center text-sm text-[var(--folio-stone)]">
            Opening your local bookshelf…
          </div>
        ) : books.length === 0 ? (
          <div className="mx-auto my-12 max-w-lg rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-8 text-center">
            <BookOpen className="mx-auto h-9 w-9 text-[var(--folio-bronze-deep)]" />
            <h2 className="mt-4 font-display text-2xl font-semibold text-[var(--folio-ink)]">
              Your bookshelf is waiting
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--folio-stone)]">
              Import any PDF from your device to bind it into a readable volume, or open Folio&apos;s
              eight-page sample monograph to test realistic page turning.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleRequestImport}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--folio-ink)] px-5 py-2.5 text-sm font-medium text-[var(--folio-bg)] hover:opacity-90 min-h-[42px]"
              >
                <Plus className="h-4 w-4" />
                Import PDF
              </button>
              <button
                type="button"
                onClick={handleAddSample}
                className="rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-4 py-2.5 text-sm font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)] min-h-[42px]"
              >
                Open Sample Monograph
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-12">
            {/* Continue Reading Section */}
            {continueReadingBooks.length > 0 && !searchQuery && activeCollectionId === 'all' && !favoritesOnly && (
              <section aria-labelledby="continue-reading-heading">
                <h2
                  id="continue-reading-heading"
                  className="font-display text-xl font-semibold text-[var(--folio-ink)]"
                >
                  Continue Reading
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {continueReadingBooks.map((book) => {
                    const prog = progressMap.get(book.id);
                    return (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => handleOpenBook(book)}
                        className="flex items-center gap-4 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-3.5 text-left transition hover:border-[var(--folio-bronze)]"
                      >
                        <MiniBookThumb book={book} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[var(--folio-ink)]">
                            {book.title}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--folio-stone)] tabular-nums">
                            Page {prog?.currentPage ?? 1} of {book.pageCount} · {prog?.percent ?? 0}%
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Filtered Empty */}
            {filteredBooks.length === 0 ? (
              <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-10 text-center">
                <p className="text-sm text-[var(--folio-stone)]">
                  No books match your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFavoritesOnly(false);
                    setActiveCollectionId('all');
                  }}
                  className="mt-3 text-xs font-medium text-[var(--folio-ink)] underline underline-offset-4"
                >
                  Clear filters
                </button>
              </div>
            ) : viewMode === 'shelf' ? (
              <section aria-labelledby="your-books-heading" className="space-y-10">
                <h2
                  id="your-books-heading"
                  className="font-display text-xl font-semibold text-[var(--folio-ink)]"
                >
                  Your Books
                </h2>
                {shelfRows.map((row, idx) => (
                  <div key={idx} className="relative">
                    <div className="flex items-end gap-6 overflow-x-auto px-2 pb-4 sm:gap-8">
                      {row.map((book) => (
                        <BookCoverCard
                          key={book.id}
                          book={book}
                          progress={progressMap.get(book.id)}
                          variant="shelf"
                          onOpen={handleOpenBook}
                          onInspect={handleInspect}
                          onToggleFavorite={handleToggleFavorite}
                        />
                      ))}
                    </div>
                    <div className="folio-shelf-ledge h-3.5 w-full rounded-sm border-t border-[var(--folio-border-strong)]" />
                  </div>
                ))}
              </section>
            ) : viewMode === 'grid' ? (
              <section aria-labelledby="grid-books-heading">
                <h2
                  id="grid-books-heading"
                  className="font-display text-xl font-semibold text-[var(--folio-ink)] mb-5"
                >
                  All Volumes
                </h2>
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {filteredBooks.map((book) => (
                    <BookCoverCard
                      key={book.id}
                      book={book}
                      progress={progressMap.get(book.id)}
                      variant="grid"
                      onOpen={handleOpenBook}
                      onInspect={handleInspect}
                      onToggleFavorite={handleToggleFavorite}
                    />
                  ))}
                </div>
              </section>
            ) : (
              <section aria-labelledby="list-books-heading">
                <h2
                  id="list-books-heading"
                  className="font-display text-xl font-semibold text-[var(--folio-ink)] mb-4"
                >
                  Catalogue List
                </h2>
                <div className="divide-y divide-[var(--folio-border)] rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)]">
                  {filteredBooks.map((book) => {
                    const prog = progressMap.get(book.id);
                    return (
                      <div
                        key={book.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => handleOpenBook(book)}
                            className="block truncate text-left text-sm font-medium text-[var(--folio-ink)] hover:underline underline-offset-4"
                          >
                            {book.title}
                          </button>
                          <p className="mt-0.5 truncate text-xs text-[var(--folio-stone)] tabular-nums">
                            {book.author ? `${book.author} · ` : ''}
                            {book.pageCount} pages · {formatBytes(book.fileSize)} ·{' '}
                            {prog?.percent ?? 0}% read
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenBook(book)}
                            className="rounded-lg bg-[var(--folio-ink)] px-3.5 py-1.5 text-xs font-medium text-[var(--folio-bg)]"
                          >
                            Read
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInspect(book)}
                            className="rounded-lg border border-[var(--folio-border)] px-3 py-1.5 text-xs font-medium text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* S07 Book Details Side Panel */}
      {inspectedBook && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${inspectedBook.title}`}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
        >
          <div className="h-full w-full max-w-md overflow-y-auto border-l border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
                  Volume Details
                </p>
                <h2 className="mt-1 font-display text-xl font-semibold text-[var(--folio-ink)]">
                  {inspectedBook.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close details panel"
                onClick={() => setInspectedBook(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-2 border-y border-[var(--folio-border)] py-4 text-xs text-[var(--folio-stone)] tabular-nums">
              <div className="flex justify-between">
                <span>Pages</span>
                <span className="text-[var(--folio-ink)]">{inspectedBook.pageCount}</span>
              </div>
              <div className="flex justify-between">
                <span>File Size</span>
                <span className="text-[var(--folio-ink)]">
                  {formatBytes(inspectedBook.fileSize)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Reading Progress</span>
                <span className="text-[var(--folio-ink)]">
                  Page {inspectedProgress?.currentPage ?? 1} ({inspectedProgress?.percent ?? 0}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Template</span>
                <span className="text-[var(--folio-ink)]">
                  {getTemplateById(inspectedSettings?.templateId || 'classic-hardcover').name}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Sound Profile</span>
                <span className="text-[var(--folio-ink)]">
                  {inspectedSettings?.soundProfileId === 'silent'
                    ? 'Silent'
                    : getSoundProfileById(inspectedSettings?.soundProfileId || 'standard-paper')
                        ?.name || 'Standard Paper'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleOpenBook(inspectedBook)}
                className="flex-1 rounded-lg bg-[var(--folio-ink)] px-4 py-2.5 text-sm font-medium text-[var(--folio-bg)] min-h-[42px]"
              >
                Open in Reading Studio
              </button>
              <button
                type="button"
                onClick={() => handleExportOriginalPdf(inspectedBook)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--folio-border-strong)] px-3.5 py-2.5 text-xs font-medium text-[var(--folio-ink)] min-h-[42px]"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            </div>

            <form onSubmit={handleSaveDetails} className="mt-6 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
                Metadata
              </h3>
              <div>
                <label className="block text-xs text-[var(--folio-stone)]" htmlFor="edit-title">
                  Title
                </label>
                <input
                  id="edit-title"
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--folio-stone)]" htmlFor="edit-author">
                  Author
                </label>
                <input
                  id="edit-author"
                  type="text"
                  value={editAuthor}
                  onChange={(e) => setEditAuthor(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--folio-stone)]" htmlFor="edit-desc">
                  Description
                </label>
                <textarea
                  id="edit-desc"
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-[var(--folio-border-strong)] px-4 py-2 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
              >
                Save Metadata
              </button>
            </form>

            {/* Collections Assignment */}
            <div className="mt-6 border-t border-[var(--folio-border)] pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
                Collections
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {collections.map((col) => {
                  const assigned = bookCollections.some(
                    (bc) => bc.bookId === inspectedBook.id && bc.collectionId === col.id
                  );
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleToggleCollectionForBook(inspectedBook.id, col.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        assigned
                          ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                          : 'border border-[var(--folio-border)] text-[var(--folio-stone)]'
                      }`}
                    >
                      {col.name}
                    </button>
                  );
                })}
              </div>
              <form onSubmit={handleCreateCollection} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  placeholder="New collection name…"
                  className="flex-1 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-1.5 text-xs text-[var(--folio-ink)]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--folio-border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>
            </div>

            {/* Delete Volume */}
            <div className="mt-8 border-t border-[var(--folio-border)] pt-5">
              {confirmDeleteId === inspectedBook.id ? (
                <div className="rounded-lg border border-[var(--folio-danger)]/40 bg-[var(--folio-danger)]/8 p-4">
                  <p className="text-xs text-[var(--folio-ink)]">
                    Remove this book and delete its locally stored PDF, bookmarks, and notes from
                    IndexedDB? Export the original PDF first if you do not have another copy.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDeleteBook(inspectedBook.id)}
                      className="rounded-lg bg-[var(--folio-danger)] px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Delete Permanently
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[var(--folio-border)] px-3 py-1.5 text-xs text-[var(--folio-stone)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(inspectedBook.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--folio-danger)] hover:underline underline-offset-4"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove &amp; Delete Stored PDF
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <FirstRunPrivacyDialog
        open={showPrivacyNotice}
        onContinue={async () => {
          await updatePrefs({ firstRunNoticeSeen: true });
          setShowPrivacyNotice(false);
          setShowImport(true);
        }}
        onCancel={() => setShowPrivacyNotice(false)}
      />

      <ImportPdfDialog
        open={showImport}
        onClose={() => setShowImport(false)}
        onImported={async () => {
          await loadLibrary();
        }}
      />
    </div>
  );
};
