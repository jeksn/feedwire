import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, BookmarkCheck, ExternalLink, X } from 'lucide-react';
import { ArticleBody } from './ArticleBody';
import { FeedAvatar } from './FeedAvatar';
import { formatArticleDate } from '../lib/format';
import { openExternalUrl } from '../lib/openUrl';
import type { Article, Feed } from '../types';

interface ReadingModeProps {
  article: Article;
  feeds: Feed[];
  onClose: () => void;
  onToggleBookmark: (articleId: string) => void;
  /** Called with the latest 0–1 progress, throttled while scrolling. */
  onProgressChange?: (progress: number) => void;
}

const EXIT_ANIMATION_MS = 160;
const PROGRESS_SAVE_DELAY_MS = 800;
const PROGRESS_RESTORE_WINDOW_MS = 4000;

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function ReadingMode({
  article,
  feeds,
  onClose,
  onToggleBookmark,
  onProgressChange,
}: ReadingModeProps) {
  const titleId = useId();
  const [isClosing, setIsClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const progressValueRef = useRef(clampProgress(article.reading_progress));
  const lastReportedRef = useRef(clampProgress(article.reading_progress));
  const saveTimerRef = useRef<number | null>(null);
  const restoringRef = useRef(false);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const onProgressChangeRef = useRef(onProgressChange);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange;
  }, [onProgressChange]);

  const feed = feeds.find(f => f.id === article.feed_id) ?? null;
  const feedName = feed?.title ?? null;
  const showAuthor =
    !!article.author &&
    article.author.trim().toLowerCase() !== (feedName ?? '').trim().toLowerCase();

  const applyProgressBar = useCallback((value: number) => {
    const bar = progressBarRef.current;
    if (bar) bar.style.transform = `scaleX(${clampProgress(value)})`;
  }, []);

  const flushProgress = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const report = onProgressChangeRef.current;
    if (!report) return;

    const value = progressValueRef.current;
    if (Math.abs(value - lastReportedRef.current) < 0.005) return;

    lastReportedRef.current = value;
    report(value);
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    flushProgress();
    setIsClosing(true);

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    closeTimerRef.current = window.setTimeout(
      () => onCloseRef.current(),
      prefersReducedMotion ? 0 : EXIT_ANIMATION_MS
    );
  }, [flushProgress]);

  // Escape / r close the modal. Use the capture phase so the app's global
  // handler doesn't also process the key.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      if (e.key === 'Escape' || (e.key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        e.stopPropagation();
        requestClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [requestClose]);

  // Flush the latest progress if the modal unmounts for any reason.
  useEffect(() => {
    return () => flushProgress();
  }, [flushProgress]);

  // Move focus into the dialog and restore it when the modal unmounts.
  // Focus the scroll container so native arrow/PageDown scrolling works.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    (scrollRef.current ?? panelRef.current)?.focus();

    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
      previouslyFocused?.focus?.();
    };
  }, []);

  // Restore the saved reading position once, then keep it anchored while
  // images/fonts finish loading. Any real user interaction stops restoring.
  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;

    const value = clampProgress(article.reading_progress);
    progressValueRef.current = value;
    lastReportedRef.current = value;
    restoringRef.current = true;

    const restore = () => {
      if (!restoringRef.current) return;
      const max = scroll.scrollHeight - scroll.clientHeight;
      if (max <= 0) return;
      scroll.scrollTop = value * max;
      applyProgressBar(value);
    };

    restore();

    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(restore)
      : null;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && scroll.firstElementChild) {
      observer = new ResizeObserver(restore);
      observer.observe(scroll.firstElementChild);
    }

    const stopRestoring = () => {
      restoringRef.current = false;
    };

    document.addEventListener('wheel', stopRestoring, { passive: true });
    document.addEventListener('touchstart', stopRestoring, { passive: true });
    document.addEventListener('pointerdown', stopRestoring);
    document.addEventListener('keydown', stopRestoring);
    const timeout = window.setTimeout(stopRestoring, PROGRESS_RESTORE_WINDOW_MS);

    return () => {
      if (raf !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(raf);
      }
      observer?.disconnect();
      document.removeEventListener('wheel', stopRestoring);
      document.removeEventListener('touchstart', stopRestoring);
      document.removeEventListener('pointerdown', stopRestoring);
      document.removeEventListener('keydown', stopRestoring);
      window.clearTimeout(timeout);
    };
  // Intentionally keyed by article id only: progress updates from saving must
  // not re-trigger restoration and yank the reader back to an older position.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id, applyProgressBar]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;

    const max = el.scrollHeight - el.clientHeight;
    const value = max > 0 ? clampProgress(el.scrollTop / max) : 0;
    progressValueRef.current = value;
    applyProgressBar(value);

    if (!onProgressChangeRef.current || saveTimerRef.current !== null) return;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushProgress();
    }, PROGRESS_SAVE_DELAY_MS);
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      const panel = panelRef.current;
      if (!panel) return;

      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (e.shiftKey && (active === first || active === panel || active === scrollRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }

    // Scroll keys work even after focus moves to a toolbar button. When the
    // scroll container itself is focused, let the browser scroll natively.
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

    const scroll = scrollRef.current;
    if (!scroll || (target && scroll.contains(target))) return;

    const page = scroll.clientHeight * 0.9;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        scroll.scrollBy({ top: 64, behavior: 'smooth' });
        break;
      case 'ArrowUp':
        e.preventDefault();
        scroll.scrollBy({ top: -64, behavior: 'smooth' });
        break;
      case 'PageDown':
        e.preventDefault();
        scroll.scrollBy({ top: page, behavior: 'smooth' });
        break;
      case 'PageUp':
        e.preventDefault();
        scroll.scrollBy({ top: -page, behavior: 'smooth' });
        break;
      case 'Home':
        e.preventDefault();
        scroll.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'End':
        e.preventDefault();
        scroll.scrollTo({ top: scroll.scrollHeight, behavior: 'smooth' });
        break;
      case ' ':
        if (target?.closest('button, a[href], [role="button"]')) return;
        e.preventDefault();
        scroll.scrollBy({ top: e.shiftKey ? -page : page, behavior: 'smooth' });
        break;
    }
  };

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) requestClose();
  };

  return createPortal(
    <div
      className={`reading-overlay${isClosing ? ' is-closing' : ''}`}
      onMouseDown={handleBackdropMouseDown}
    >
      {/* Keep the blur on a sibling layer: a backdrop-filter ancestor makes
          WebKit repaint scrolling images, which shows up as flicker. */}
      <div className="reading-backdrop" aria-hidden="true" />

      <div
        ref={panelRef}
        className="reading-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
      >
        <div ref={progressBarRef} className="reading-progress" aria-hidden="true" />

        <div className="reading-toolbar">
          <div className="reading-source">
            {feed && <FeedAvatar feed={feed} className="reading-source-avatar" />}
            {feedName && <span className="reading-source-name">{feedName}</span>}
          </div>

          <div className="reading-actions">
            <button
              className="btn btn-icon btn-ghost"
              onClick={() => onToggleBookmark(article.id)}
              title={article.is_bookmarked ? 'Remove bookmark' : 'Bookmark article'}
              aria-label={article.is_bookmarked ? 'Remove bookmark' : 'Bookmark article'}
            >
              {article.is_bookmarked ? (
                <BookmarkCheck size={18} style={{ color: 'var(--macos-accent)' }} />
              ) : (
                <Bookmark size={18} />
              )}
            </button>

            {article.link && (
              <button
                className="btn btn-icon btn-ghost"
                onClick={() => openExternalUrl(article.link!)}
                title="Open original in browser"
                aria-label="Open original in browser"
              >
                <ExternalLink size={18} />
              </button>
            )}

            <button
              className="btn btn-icon btn-ghost"
              onClick={requestClose}
              title="Close reading mode (Esc)"
              aria-label="Close reading mode"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div ref={scrollRef} className="reading-scroll" tabIndex={-1} onScroll={handleScroll}>
          <article className="reading-article">
            <header className="reading-header">
              <h1 id={titleId} className="reading-title">
                {article.title}
              </h1>
              {(article.published_at || showAuthor) && (
                <div className="reading-meta">
                  {article.published_at && (
                    <span>{formatArticleDate(article.published_at)}</span>
                  )}
                  {showAuthor && <span>{article.author}</span>}
                </div>
              )}
            </header>

            <ArticleBody article={article} feed={feed} className="reading-body" />
          </article>
        </div>
      </div>
    </div>,
    document.body
  );
}

export type { ReadingModeProps };
