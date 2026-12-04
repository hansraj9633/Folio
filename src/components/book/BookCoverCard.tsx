import React, { useEffect, useState } from 'react';
import { BookOpen, Heart, MoreVertical } from 'lucide-react';
import type { Book, ReadingProgress } from '../../types/folio';

interface BookCoverCardProps {
  book: Book;
  progress?: ReadingProgress;
  variant?: 'shelf' | 'grid';
  onOpen: (book: Book) => void;
  onInspect: (book: Book) => void;
  onToggleFavorite: (book: Book) => void;
}

export const BookCoverCard: React.FC<BookCoverCardProps> = ({
  book,
  progress,
  variant = 'shelf',
  onOpen,
  onInspect,
  onToggleFavorite,
}) => {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!book.coverBlob) {
      setCoverUrl(null);
      return;
    }
    const url = URL.createObjectURL(book.coverBlob);
    setCoverUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [book.coverBlob]);

  const pct = progress?.percent ?? 0;

  return (
    <article
      className={`group relative flex flex-col ${
        variant === 'shelf' ? 'w-[148px] sm:w-[164px] shrink-0' : 'w-full'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => onOpen(book)}
          aria-label={`Read ${book.title}`}
          className="relative block w-full aspect-[3/4] overflow-hidden rounded-r-md rounded-l-[2px] border border-[var(--folio-border)] bg-[var(--folio-surface)] text-left shadow-[var(--folio-shadow-book)] transition-transform duration-200 group-hover:-translate-y-1.5"
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={`Cover of ${book.title}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col justify-between bg-[var(--folio-surface-muted)] p-4">
              <div className="flex items-center justify-between">
                <span className="h-0.5 w-8 bg-[var(--folio-bronze)]" />
                <BookOpen className="h-3.5 w-3.5 text-[var(--folio-stone)]" />
              </div>
              <div>
                <p className="font-display text-sm font-semibold leading-snug text-[var(--folio-ink)] line-clamp-3">
                  {book.title}
                </p>
                {book.author && (
                  <p className="mt-1.5 text-[11px] text-[var(--folio-stone)] truncate">
                    {book.author}
                  </p>
                )}
              </div>
              <span className="font-mono text-[10px] text-[var(--folio-stone)] tabular-nums">
                {book.pageCount} pp.
              </span>
            </div>
          )}

          {/* Subtle realistic book spine highlight */}
          <div className="folio-book-spine-sheen pointer-events-none absolute inset-0" />

          {/* Bottom progress hairline */}
          {pct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-black/15">
              <div
                className="h-full bg-[var(--folio-bronze)]"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          )}
        </button>

        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            aria-label={
              book.isFavorite
                ? `Remove ${book.title} from favorites`
                : `Mark ${book.title} as favorite`
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(book);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--folio-surface)]/92 text-[var(--folio-ink)] shadow-sm backdrop-blur-xs hover:text-[var(--folio-bronze-deep)]"
          >
            <Heart
              className={`h-3.5 w-3.5 ${
                book.isFavorite ? 'fill-[var(--folio-bronze)] text-[var(--folio-bronze)]' : ''
              }`}
            />
          </button>
          <button
            type="button"
            aria-label={`Book details for ${book.title}`}
            onClick={(e) => {
              e.stopPropagation();
              onInspect(book);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--folio-surface)]/92 text-[var(--folio-ink)] shadow-sm backdrop-blur-xs hover:text-[var(--folio-bronze-deep)]"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 min-w-0">
        <button
          type="button"
          onClick={() => onOpen(book)}
          className="block w-full truncate text-left text-sm font-medium text-[var(--folio-ink)] hover:underline underline-offset-4"
        >
          {book.title}
        </button>
        <p className="mt-0.5 truncate text-xs text-[var(--folio-stone)] tabular-nums">
          {book.author ? `${book.author} · ` : ''}
          {book.pageCount}p{pct > 0 ? ` · ${pct}%` : ''}
        </p>
      </div>
    </article>
  );
};
