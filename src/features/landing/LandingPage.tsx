import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Lock, Volume2 } from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import { FirstRunPrivacyDialog } from '../../components/dialogs/FirstRunPrivacyDialog';
import { ImportPdfDialog } from '../../components/dialogs/ImportPdfDialog';
import { PWAInstallButton } from '../../components/ui/PWAControls';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import { BOOK_TEMPLATES } from '../../services/templates/templatesCatalog';
import { SOUND_PROFILES } from '../../services/audio/soundProfiles';
import { audioService } from '../../services/audio/audioService';
import { importSampleMonograph } from '../../services/storage/libraryService';
import { db } from '../../services/storage/db';
import type { Book } from '../../types/folio';

const SPECIMEN_SPREADS = [
  {
    leftTitle: 'Chapter I · Proportion',
    leftBody:
      'Every PDF deserves to feel like a carefully bound monograph—quiet margins, balanced spreads, and crisp unaltered type.',
    rightTitle: 'Page 14',
    rightBody:
      'Templates shape the linen boards, paper framing, and subtle center gutter without ever rewriting a single pixel of your PDF.',
  },
  {
    leftTitle: 'Chapter II · Tactility',
    leftBody:
      'Turn pages by dragging a corner, tapping the outer margin, or stepping through with your keyboard arrows.',
    rightTitle: 'Page 16',
    rightBody:
      'Fifteen locally synthesized paper sounds accompany each turn—from whisper-thin bible stock to heavy cloth hardcovers.',
  },
  {
    leftTitle: 'Chapter III · Sovereignty',
    leftBody:
      'Original PDFs stay inside browser IndexedDB on this device. No account, no cloud upload, no document telemetry.',
    rightTitle: 'Page 18',
    rightBody:
      'Export a portable .folio-backup archive whenever you wish to move your bookshelf and reading notes.',
  },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { prefs, updatePrefs } = useFolioPreferences();

  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [specimenIndex, setSpecimenIndex] = useState(0);
  const [heroImgError, setHeroImgError] = useState(false);
  const [bookCount, setBookCount] = useState(0);

  useEffect(() => {
    if (searchParams.get('autostart') === '1') {
      navigate('/library', { replace: true });
      return;
    }
    db.books.count().then(setBookCount).catch(() => setBookCount(0));
  }, [navigate, searchParams]);

  const handleOpenFirstBook = () => {
    if (!prefs.firstRunNoticeSeen) {
      setShowPrivacyNotice(true);
    } else {
      setShowImport(true);
    }
  };

  const handlePrivacyContinue = async () => {
    await updatePrefs({ firstRunNoticeSeen: true });
    setShowPrivacyNotice(false);
    setShowImport(true);
  };

  const handleImported = (books: Book[]) => {
    if (books.length > 0) {
      navigate(`/reader/${books[0].id}`);
    }
  };

  const handleQuickSample = async () => {
    if (!prefs.firstRunNoticeSeen) {
      await updatePrefs({ firstRunNoticeSeen: true });
    }
    const sample = await importSampleMonograph();
    navigate(`/reader/${sample.id}`);
  };

  const flipSpecimen = (dir: 'next' | 'prev') => {
    setSpecimenIndex((prev) =>
      dir === 'next'
        ? (prev + 1) % SPECIMEN_SPREADS.length
        : (prev - 1 + SPECIMEN_SPREADS.length) % SPECIMEN_SPREADS.length
    );
    void audioService.playTurn({
      profileId: prefs.defaultSoundProfileId,
      volume: prefs.defaultVolume,
      muted: prefs.globalMute,
      direction: dir,
      useDirectionVariation: prefs.soundDirectionVariation,
    });
  };

  const currentSpread = SPECIMEN_SPREADS[specimenIndex];

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader
        primaryLabel={bookCount > 0 ? 'Open Library' : 'Import PDF'}
        onPrimaryAction={bookCount > 0 ? () => navigate('/library') : handleOpenFirstBook}
      />

      <main>
        {/* Editorial Hero */}
        <section className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:px-8 lg:pt-16 lg:pb-24">
          <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-between lg:col-span-5">
              <div>
                <p className="text-xs font-medium tracking-wider uppercase text-[var(--folio-bronze-deep)]">
                  Local-First Digital Book Studio
                </p>
                <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.12] tracking-tight text-[var(--folio-ink)] sm:text-5xl">
                  Every PDF deserves to feel like a book.
                </h1>
                <p className="mt-5 max-w-md text-base leading-relaxed text-[var(--folio-stone)]">
                  Folio transforms local PDFs into a calm, tactile bookshelf with realistic page
                  turns, twelve archival book frames, and fifteen offline paper sounds—without
                  uploading a single page.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleOpenFirstBook}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--folio-ink)] px-5 py-3 text-sm font-medium text-[var(--folio-bg)] transition hover:opacity-90 min-h-[44px]"
                  >
                    <span>Open Your First Book</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <a
                    href="#experience"
                    className="inline-flex items-center justify-center rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-5 py-3 text-sm font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-bronze)] min-h-[44px]"
                  >
                    Explore the experience
                  </a>
                </div>
              </div>

              <div className="mt-10 border-t border-[var(--folio-border)] pt-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--folio-stone)]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
                  Stored locally in IndexedDB · Zero server uploads
                </span>
                <button
                  type="button"
                  onClick={handleQuickSample}
                  className="font-medium text-[var(--folio-ink)] underline underline-offset-4 hover:text-[var(--folio-bronze-deep)]"
                >
                  Read sample monograph
                </button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] shadow-[var(--folio-shadow-card)]">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_open_book_1796392651653.jpg"
                    alt="Open linen-bound hardcover book resting on travertine desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="h-full w-full object-cover lg:min-h-[440px]"
                  />
                ) : (
                  <div className="flex h-full min-h-[360px] flex-col items-center justify-center bg-[var(--folio-surface-muted)] p-8 text-center">
                    <BookOpen className="h-10 w-10 text-[var(--folio-bronze-deep)]" />
                    <p className="mt-3 font-display text-xl text-[var(--folio-ink)]">
                      Folio Reading Studio
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Specimen Spread + Privacy Clarity */}
        <section
          id="experience"
          className="border-y border-[var(--folio-border)] bg-[var(--folio-surface)] py-16 lg:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <p className="text-xs font-medium tracking-wider uppercase text-[var(--folio-bronze-deep)]">
                  01. Tactile Specimen
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold text-[var(--folio-ink)]">
                  Turn pages with weight and quiet focus
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[var(--folio-stone)]">
                  Click the specimen pages below to preview Folio&apos;s two-page spread pacing and
                  synthesized paper acoustics. Inside the Reading Studio, full PDF documents render
                  via PDF.js inside an adaptive 3D page-curl engine.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => flipSpecimen('prev')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--folio-border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)] min-h-[38px]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous spread
                  </button>
                  <button
                    type="button"
                    onClick={() => flipSpecimen('next')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--folio-border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)] min-h-[38px]"
                  >
                    Next spread
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-bg)] p-4 sm:p-6 shadow-[var(--folio-shadow-book)]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[var(--folio-border)] overflow-hidden rounded-lg border border-[var(--folio-border)] bg-[#FBFAF7] text-[#171715]">
                    <div className="p-6 sm:p-8">
                      <p className="font-mono text-[11px] text-[#77776E]">
                        {currentSpread.leftTitle}
                      </p>
                      <p className="mt-4 font-display text-lg leading-relaxed text-[#171715]">
                        {currentSpread.leftBody}
                      </p>
                    </div>
                    <div className="relative p-6 sm:p-8 bg-gradient-to-r from-[#F4F0E8]/60 to-[#FBFAF7]">
                      <div className="flex items-center justify-between">
                        <p className="font-mono text-[11px] text-[#77776E] tabular-nums">
                          {currentSpread.rightTitle}
                        </p>
                        <button
                          type="button"
                          onClick={() => flipSpecimen('next')}
                          aria-label="Turn specimen page"
                          className="text-xs font-medium text-[#8C734B] hover:underline"
                        >
                          Turn page
                        </button>
                      </div>
                      <p className="mt-4 text-sm leading-relaxed text-[#24231F]">
                        {currentSpread.rightBody}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Templates & Sound Craft Preview */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid gap-12 lg:grid-cols-2">
            {/* Templates Preview */}
            <div className="flex flex-col justify-between rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs font-medium tracking-wider uppercase text-[var(--folio-bronze-deep)]">
                    02. Twelve Book Bindings
                  </p>
                  <Link
                    to="/templates"
                    className="text-xs font-medium text-[var(--folio-ink)] underline underline-offset-4"
                  >
                    Browse all 12
                  </Link>
                </div>
                <h3 className="mt-3 font-display text-2xl font-semibold text-[var(--folio-ink)]">
                  Frames that respect the page
                </h3>
                <p className="mt-2 text-sm text-[var(--folio-stone)]">
                  Classic Hardcover, Luxury Leather, Midnight Edition, Newspaper, and eight more
                  archival presentations—each preserving your original PDF content untouched.
                </p>

                <div className="mt-6 grid grid-cols-3 gap-3">
                  {BOOK_TEMPLATES.slice(0, 6).map((tpl) => (
                    <Link
                      key={tpl.id}
                      to={`/templates?focus=${tpl.id}`}
                      className="rounded-lg border border-[var(--folio-border)] p-3 transition hover:border-[var(--folio-bronze)]"
                      style={{ backgroundColor: tpl.studioBg }}
                    >
                      <div
                        className="h-12 w-full rounded border"
                        style={{
                          backgroundColor: '#FFFFFF',
                          borderColor: tpl.coverBorderColor,
                          borderWidth: '2px',
                        }}
                      />
                      <p className="mt-2 truncate text-xs font-medium text-[#171715]">{tpl.name}</p>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* Sounds Preview */}
            <div className="flex flex-col justify-between rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 sm:p-8">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs font-medium tracking-wider uppercase text-[var(--folio-bronze-deep)]">
                    03. Fifteen Offline Paper Acoustics
                  </p>
                  <Link
                    to="/sounds"
                    className="text-xs font-medium text-[var(--folio-ink)] underline underline-offset-4"
                  >
                    Open Sound Studio
                  </Link>
                </div>
                <h3 className="mt-3 font-display text-2xl font-semibold text-[var(--folio-ink)]">
                  Subtle paper sound, synthesized locally
                </h3>
                <p className="mt-2 text-sm text-[var(--folio-stone)]">
                  Preview classic paper weights, cloth hardcovers, vintage vellum, or quiet evening
                  rustles. Works offline and honors silent mode.
                </p>

                <div className="mt-6 divide-y divide-[var(--folio-border)] rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)]">
                  {SOUND_PROFILES.slice(0, 4).map((profile) => (
                    <div
                      key={profile.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--folio-ink)]">
                          {profile.name}
                        </p>
                        <p className="truncate text-xs text-[var(--folio-stone)]">
                          {profile.family} · {profile.durationMs} ms
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void audioService.playTurn({
                            profileId: profile.id,
                            volume: 0.6,
                            direction: 'next',
                          })
                        }
                        aria-label={`Preview ${profile.name}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
                        Preview
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Craft & Local-First Privacy */}
        <section className="border-t border-[var(--folio-border)] bg-[var(--folio-surface)] py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-6 grid grid-cols-2 gap-4">
                <img
                  src="/src/assets/images/craft_library_shelf_1796392653116.jpg"
                  alt="Minimalist oak bookshelf in sunlit study"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full rounded-xl border border-[var(--folio-border)] object-cover"
                />
                <img
                  src="/src/assets/images/paper_texture_atelier_1796392653176.jpg"
                  alt="Close-up of turning cotton book pages"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full rounded-xl border border-[var(--folio-border)] object-cover"
                />
              </div>
              <div className="lg:col-span-6">
                <p className="text-xs font-medium tracking-wider uppercase text-[var(--folio-bronze-deep)]">
                  04. Local-First Privacy
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold text-[var(--folio-ink)]">
                  No accounts. No document uploads.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[var(--folio-stone)]">
                  Every PDF, bookmark, page note, and optional OCR index stays on your device in
                  IndexedDB. Because browser storage is governed by your browser&apos;s quota and
                  site-data settings, Folio gives you transparent storage usage estimates and
                  portable <span className="font-mono text-xs">.folio-backup</span> archives.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <Link
                    to="/privacy-storage"
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-4 py-2.5 text-sm font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
                  >
                    Privacy &amp; Storage Controls
                  </Link>
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--folio-border)] bg-[var(--folio-bg)] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <span className="font-display text-base font-semibold text-[var(--folio-ink)]">
              Folio
            </span>
            <span className="ml-3 text-xs text-[var(--folio-stone)]">
              Every PDF deserves to feel like a book.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[var(--folio-stone)]">
            <Link to="/library" className="hover:text-[var(--folio-ink)]">
              Bookshelf
            </Link>
            <Link to="/templates" className="hover:text-[var(--folio-ink)]">
              Templates
            </Link>
            <Link to="/sounds" className="hover:text-[var(--folio-ink)]">
              Sounds
            </Link>
            <Link to="/privacy-storage" className="hover:text-[var(--folio-ink)]">
              Privacy &amp; Storage
            </Link>
            <Link to="/backup/import" className="hover:text-[var(--folio-ink)]">
              Restore Backup
            </Link>
            <Link to="/settings" className="hover:text-[var(--folio-ink)]">
              Settings
            </Link>
          </div>
        </div>
      </footer>

      <FirstRunPrivacyDialog
        open={showPrivacyNotice}
        onContinue={handlePrivacyContinue}
        onCancel={() => setShowPrivacyNotice(false)}
      />
      <ImportPdfDialog
        open={showImport}
        onClose={() => setShowImport(false)}
        onImported={handleImported}
      />
    </div>
  );
};
