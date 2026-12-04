import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import { BOOK_TEMPLATES, getTemplateById } from '../../services/templates/templatesCatalog';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import { db } from '../../services/storage/db';
import { updateBookSettings } from '../../services/storage/libraryService';
import type { Book } from '../../types/folio';

export const TemplatesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { prefs, updatePrefs } = useFolioPreferences();

  const [selectedId, setSelectedId] = useState(
    () => searchParams.get('focus') || prefs.defaultTemplateId
  );
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [books, setBooks] = useState<Book[]>([]);
  const [targetBookId, setTargetBookId] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    db.books.toArray().then((list) => {
      setBooks(list);
      if (list.length > 0 && !targetBookId) {
        setTargetBookId(list[0].id);
      }
    });
  }, [targetBookId]);

  const activeTemplate = getTemplateById(selectedId);
  const categories = ['All', 'Classic', 'Modern', 'Archival', 'Editorial'];

  const visibleTemplates = BOOK_TEMPLATES.filter((t) =>
    categoryFilter === 'All' ? true : t.category === categoryFilter
  );

  const handleSetDefault = async (templateId: string) => {
    await updatePrefs({ defaultTemplateId: templateId });
    setFeedback(`"${getTemplateById(templateId).name}" set as default template for new imports.`);
  };

  const handleApplyToBook = async (templateId: string) => {
    if (!targetBookId) return;
    await updateBookSettings(targetBookId, { templateId });
    const targetBook = books.find((b) => b.id === targetBookId);
    setFeedback(
      `Applied "${getTemplateById(templateId).name}" to "${targetBook?.title || 'selected book'}".`
    );
  };

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Open Library" primaryTo="/library" />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 border-b border-[var(--folio-border)] pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
              Book Binding Gallery
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--folio-ink)]">
              Twelve Archival Book Templates
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[var(--folio-stone)]">
              Templates frame your volume with binding boards, paper edges, and desk atmosphere.
              Original PDF pages are always preserved untouched.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  categoryFilter === cat
                    ? 'bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'border border-[var(--folio-border)] bg-[var(--folio-surface)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Live Interactive Preview Stage */}
        <section
          aria-label="Live template preview"
          className="mt-8 grid items-stretch gap-6 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 lg:grid-cols-12"
        >
          <div
            className="flex items-center justify-center rounded-xl p-6 sm:p-8 lg:col-span-7 transition-colors duration-300"
            style={{ backgroundColor: activeTemplate.studioBg }}
          >
            <div
              className="w-full max-w-md transition-all duration-300"
              style={{
                backgroundColor: activeTemplate.coverFrameColor,
                border: `1px solid ${activeTemplate.coverBorderColor}`,
                borderRadius: `${activeTemplate.pageRadiusPx + 4}px`,
                padding: `${Math.max(8, activeTemplate.framePaddingPx)}px`,
                boxShadow: '0 20px 40px -14px rgba(0,0,0,0.35)',
              }}
            >
              <div
                className="relative grid grid-cols-2 divide-x divide-stone-200 bg-white text-[#171715]"
                style={{
                  borderRadius: `${activeTemplate.pageRadiusPx}px`,
                  boxShadow: activeTemplate.showPageStack
                    ? `3px 0 0 ${activeTemplate.pageEdgeColor}`
                    : undefined,
                }}
              >
                <div className="p-4 sm:p-5">
                  <p className="font-mono text-[10px] text-[#77776E]">FOLIO SPECIMEN</p>
                  <p className="mt-2 font-display text-sm font-semibold">
                    {activeTemplate.name}
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#77776E]">
                    PDF content stays sharp, unaltered, and true to source typography.
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="font-mono text-[10px] text-[#77776E]">PAGE 02</p>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#24231F]">
                    {activeTemplate.descriptor}
                  </p>
                </div>
                {activeTemplate.showCornerRibbon && (
                  <div
                    aria-hidden="true"
                    className="absolute -top-1 right-4 h-7 w-2.5 bg-[#B49A70]"
                    style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)' }}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <p className="text-xs font-medium text-[var(--folio-bronze-deep)]">
                {activeTemplate.category} Edition
                {prefs.defaultTemplateId === activeTemplate.id ? ' · Default' : ''}
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-[var(--folio-ink)]">
                {activeTemplate.name}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--folio-stone)]">
                {activeTemplate.descriptor}
              </p>

              <div className="mt-5 space-y-3 border-t border-[var(--folio-border)] pt-4">
                <button
                  type="button"
                  onClick={() => void handleSetDefault(activeTemplate.id)}
                  className="w-full rounded-lg bg-[var(--folio-ink)] px-4 py-2.5 text-sm font-medium text-[var(--folio-bg)] hover:opacity-90 min-h-[42px]"
                >
                  {prefs.defaultTemplateId === activeTemplate.id
                    ? 'Current Default Template'
                    : 'Set as Default Template'}
                </button>

                {books.length > 0 && (
                  <div className="flex gap-2">
                    <select
                      aria-label="Choose book to apply template"
                      value={targetBookId}
                      onChange={(e) => setTargetBookId(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-xs text-[var(--folio-ink)]"
                    >
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleApplyToBook(activeTemplate.id)}
                      className="rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)] whitespace-nowrap"
                    >
                      Apply to Book
                    </button>
                  </div>
                )}

                {targetBookId && (
                  <Link
                    to={`/reader/${targetBookId}`}
                    className="inline-block text-xs font-medium text-[var(--folio-bronze-deep)] underline underline-offset-4"
                  >
                    Open selected book in Reading Studio
                  </Link>
                )}
              </div>
            </div>

            {feedback && (
              <p
                role="status"
                className="mt-4 rounded-lg border border-[var(--folio-success)]/40 bg-[var(--folio-success)]/10 px-3 py-2 text-xs text-[var(--folio-success)]"
              >
                {feedback}
              </p>
            )}
          </div>
        </section>

        {/* 12 Template Cards */}
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTemplates.map((tpl) => {
            const isSelected = selectedId === tpl.id;
            const isDefault = prefs.defaultTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                className={`group flex flex-col rounded-xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-[var(--folio-bronze)] bg-[var(--folio-surface)] shadow-[var(--folio-shadow-card)]'
                    : 'border-[var(--folio-border)] bg-[var(--folio-surface)]/75 hover:border-[var(--folio-border-strong)]'
                }`}
              >
                <div
                  className="flex h-32 w-full items-center justify-center rounded-lg p-4"
                  style={{ backgroundColor: tpl.studioBg }}
                >
                  <div
                    className="h-20 w-32 rounded-sm border bg-white shadow-md"
                    style={{
                      borderColor: tpl.coverBorderColor,
                      outline: `${Math.max(2, Math.round(tpl.framePaddingPx / 4))}px solid ${tpl.coverFrameColor}`,
                    }}
                  />
                </div>
                <div className="mt-3.5 flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-[var(--folio-ink)]">
                    {tpl.name}
                  </h3>
                  {isDefault && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--folio-bronze-deep)]">
                      <Check className="h-3.5 w-3.5" />
                      Default
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[var(--folio-stone)]">
                  {tpl.category} · {tpl.descriptor}
                </p>
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
};
