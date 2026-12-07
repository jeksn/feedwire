import { useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, BookOpen, ExternalLink, Calendar, Rss } from 'lucide-react';
import type { Article, Feed } from '../types';
import { ArticleBody, YouTubeIcon } from './ArticleBody';
import { useReadingProgress } from '../hooks/useReadingProgress';
import { formatArticleDate } from '../lib/format';
import { openExternalUrl } from '../lib/openUrl';

interface ContentPaneProps {
  article: Article | null;
  feeds?: Feed[];
  onToggleBookmark: (articleId: string) => void;
  onOpenReadingMode?: () => void;
  onProgressChange?: (articleId: string, progress: number) => void;
}

export function ContentPane({
  article,
  feeds,
  onToggleBookmark,
  onOpenReadingMode,
  onProgressChange,
}: ContentPaneProps) {
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  const contentBodyRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const progressPercentRef = useRef<HTMLSpanElement>(null);

  const { handleScroll } = useReadingProgress({
    articleId: article?.id ?? null,
    initialProgress: article?.reading_progress ?? 0,
    scrollRef: contentBodyRef,
    barRef: progressBarRef,
    percentRef: progressPercentRef,
    onProgressChange,
  });

  const feed = article ? (feeds?.find(f => f.id === article.feed_id) ?? null) : null;
  const feedName = feed?.title ?? null;
  const isYouTube = !!(feed?.url?.includes('youtube.com') || feed?.url?.includes('youtu.be'));

  if (!article) {
    return (
      <div className="content-pane">
        <div className="empty-state">
          <div className="empty-state-icon">📖</div>
          <div className="empty-state-title">No article selected</div>
          <div className="empty-state-description">
            Select an article from the list to read its content
          </div>
        </div>
      </div>
    );
  }

  // Suppress the author when it's just the channel name (case-insensitive)
  const showAuthor = article.author &&
    article.author.trim().toLowerCase() !== (feedName ?? '').trim().toLowerCase();

  return (
    <div
      className="content-pane"
      onMouseOver={(e) => {
        const anchor = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        if (anchor?.href) setHoveredLink(anchor.href);
      }}
      onMouseOut={(e) => {
        const anchor = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        if (anchor) setHoveredLink(null);
      }}
    >
      <div ref={progressBarRef} className="content-progress-bar" aria-hidden="true" />

      <div className="content-header">
        <div className="flex items-start justify-between gap-md">
          <h1 className="content-title">
            {article.link ? (
              <a
                className="content-title-link"
                href={article.link}
                onClick={(e) => {
                  e.preventDefault();
                  openExternalUrl(article.link!);
                }}
                title="Open in browser"
              >
                {article.title}
                <ExternalLink className="content-title-external-link" size={16} aria-hidden="true" />
              </a>
            ) : (
              article.title
            )}
          </h1>

          <div className="flex gap-xs" style={{ flexShrink: 0 }}>
            {onOpenReadingMode && (
              <button
                className="btn btn-icon btn-ghost"
                onClick={onOpenReadingMode}
                title="Reading mode (r)"
                aria-label="Open reading mode"
              >
                <BookOpen size={18} />
              </button>
            )}

            <button
              className="btn btn-icon btn-ghost"
              onClick={() => onToggleBookmark(article.id)}
              title={article.is_bookmarked ? 'Remove bookmark' : 'Bookmark article'}
            >
              {article.is_bookmarked ? (
                <BookmarkCheck size={18} style={{ color: 'var(--macos-accent)' }} />
              ) : (
                <Bookmark size={18} />
              )}
            </button>
          </div>
        </div>

        <div className="content-meta">
          {feedName && (
            <div className="flex items-center gap-xs">
              {isYouTube ? <YouTubeIcon size={14} /> : <Rss size={14} />}
              <span>{feedName}</span>
            </div>
          )}
          {article.published_at && (
            <div className="flex items-center gap-xs">
              <Calendar size={14} />
              <span>{formatArticleDate(article.published_at)}</span>
            </div>
          )}
          {showAuthor && (
            <div className="flex items-center gap-xs" style={{ color: 'var(--macos-text-tertiary)' }}>
              <span>{article.author}</span>
            </div>
          )}
          <span ref={progressPercentRef} className="content-progress" />
        </div>
      </div>

      <ArticleBody
        article={article}
        feed={feed}
        bodyRef={contentBodyRef}
        onScroll={handleScroll}
      />

      {hoveredLink && (
        <div className="content-status-bar" aria-hidden="true">
          {hoveredLink}
        </div>
      )}
    </div>
  );
}
