import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const DEFAULT_SAVE_DELAY_MS = 800;
const DEFAULT_RESTORE_WINDOW_MS = 4000;
const ACTIVE_SCROLL_GRACE_MS = 1000;
const EPSILON = 0.005;

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

interface UseReadingProgressOptions {
  /** Current article, or null when nothing is selected. */
  articleId: string | null;
  /** Saved progress for the current article (0–1). */
  initialProgress: number;
  /** The element that actually scrolls the article. */
  scrollRef: RefObject<HTMLElement | null>;
  /** Optional element whose transform is used as the progress bar. */
  barRef?: RefObject<HTMLElement | null>;
  /** Optional element whose text is updated with the rounded percentage. */
  percentRef?: RefObject<HTMLElement | null>;
  /** Persists progress for the article that produced it. */
  onProgressChange?: (articleId: string, progress: number) => void;
  saveDelayMs?: number;
  restoreWindowMs?: number;
}

interface UseReadingProgressResult {
  handleScroll: () => void;
  flushProgress: () => void;
}

/**
 * Shared reading-progress tracking for the regular content pane and the
 * focused reading modal.
 *
 * - restores saved progress when the article changes
 * - keeps the bar/percentage updated without React re-renders on scroll
 * - throttles persistence and flushes on close/article change/unmount
 * - applies progress saved by the other view while this one is idle
 */
export function useReadingProgress({
  articleId,
  initialProgress,
  scrollRef,
  barRef,
  percentRef,
  onProgressChange,
  saveDelayMs = DEFAULT_SAVE_DELAY_MS,
  restoreWindowMs = DEFAULT_RESTORE_WINDOW_MS,
}: UseReadingProgressOptions): UseReadingProgressResult {
  const progressValueRef = useRef(clampProgress(initialProgress));
  const lastReportedRef = useRef(clampProgress(initialProgress));
  const progressOwnerRef = useRef<string | null>(articleId);
  const articleIdRef = useRef<string | null>(articleId);
  const saveTimerRef = useRef<number | null>(null);
  const restoringRef = useRef(false);
  const lastScrollAtRef = useRef(0);
  const onProgressChangeRef = useRef(onProgressChange);

  // Read during render so scroll events caused by swapping article content
  // can be ignored until the new article's restore effect runs.
  articleIdRef.current = articleId;

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange;
  }, [onProgressChange]);

  const applyProgress = useCallback((value: number) => {
    const clamped = clampProgress(value);

    if (barRef?.current) {
      barRef.current.style.transform = `scaleX(${clamped})`;
    }

    if (percentRef?.current) {
      const pct = Math.round(clamped * 100);
      percentRef.current.textContent = `${pct}%`;
      percentRef.current.title = `${pct}% read`;
      percentRef.current.classList.toggle('is-visible', pct > 0);
    }
  }, [barRef, percentRef]);

  const flushProgress = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const report = onProgressChangeRef.current;
    const owner = progressOwnerRef.current;
    if (!report || !owner) return;

    const value = progressValueRef.current;
    if (Math.abs(value - lastReportedRef.current) < EPSILON) return;

    lastReportedRef.current = value;
    report(owner, value);
  }, []);

  const handleScroll = useCallback(() => {
    // Ignore scroll events while restoring and while article content is being
    // swapped, so a transient scrollTop of 0 can't overwrite saved progress.
    if (restoringRef.current) return;
    if (progressOwnerRef.current !== articleIdRef.current) return;

    const el = scrollRef.current;
    if (!el) return;

    const max = el.scrollHeight - el.clientHeight;
    const value = max > 0 ? clampProgress(el.scrollTop / max) : 0;

    progressValueRef.current = value;
    lastScrollAtRef.current = Date.now();
    applyProgress(value);

    if (!onProgressChangeRef.current || saveTimerRef.current !== null) return;

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushProgress();
    }, saveDelayMs);
  }, [scrollRef, applyProgress, flushProgress, saveDelayMs]);

  // Restore saved progress when the article changes. Before switching, flush
  // any pending progress for the outgoing article.
  useEffect(() => {
    if (progressOwnerRef.current && progressOwnerRef.current !== articleId) {
      flushProgress();
    }
    progressOwnerRef.current = articleId;

    if (!articleId) return;

    const scroll = scrollRef.current;
    if (!scroll) {
      const value = clampProgress(initialProgress);
      progressValueRef.current = value;
      lastReportedRef.current = value;
      return;
    }

    const value = clampProgress(initialProgress);
    progressValueRef.current = value;
    lastReportedRef.current = value;
    restoringRef.current = true;
    applyProgress(value);

    const restore = () => {
      if (!restoringRef.current) return;
      const max = scroll.scrollHeight - scroll.clientHeight;
      if (max <= 0) return;
      scroll.scrollTop = value * max;
      applyProgress(value);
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

    // Real interaction means the user is taking over the scroll position.
    document.addEventListener('wheel', stopRestoring, { passive: true });
    document.addEventListener('touchstart', stopRestoring, { passive: true });
    document.addEventListener('pointerdown', stopRestoring);
    document.addEventListener('keydown', stopRestoring);
    const timeout = window.setTimeout(stopRestoring, restoreWindowMs);

    return () => {
      restoringRef.current = false;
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
  // Intentionally keyed by article id only: saved-progress echoes must not
  // re-trigger restoration and yank the reader to an older position.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, scrollRef, applyProgress, flushProgress, restoreWindowMs]);

  // Apply progress saved by the other view (content pane <-> reading mode),
  // unless the user is actively scrolling this one.
  useEffect(() => {
    if (!articleId) return;

    const scroll = scrollRef.current;
    if (!scroll) return;

    const value = clampProgress(initialProgress);
    if (Math.abs(value - lastReportedRef.current) < EPSILON) return;
    if (Date.now() - lastScrollAtRef.current < ACTIVE_SCROLL_GRACE_MS) return;

    const max = scroll.scrollHeight - scroll.clientHeight;
    progressValueRef.current = value;
    lastReportedRef.current = value;
    applyProgress(value);
    if (max > 0) scroll.scrollTop = value * max;
  }, [initialProgress, articleId, scrollRef, applyProgress]);

  // Flush the latest position if the owning view unmounts.
  useEffect(() => {
    return () => flushProgress();
  }, [flushProgress]);

  return { handleScroll, flushProgress };
}
