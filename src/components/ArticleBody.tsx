import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { openExternalUrl } from '../lib/openUrl';
import type { Article, Feed } from '../types';

interface ArticleBodyProps {
  article: Article;
  feed: Feed | null;
  /** Extra classes appended after the base `content-body` class. */
  className?: string;
  /** Optional ref to the body element (used as the scroll container). */
  bodyRef?: React.Ref<HTMLDivElement>;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
}

/** Tiny YouTube logo SVG (lucide-react version doesn't include it). */
function YouTubeIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M23.498 6.186a2.996 2.996 0 0 0-2.116-2.116C19.724 3.5 12 3.5 12 3.5s-7.724 0-9.382.57A2.996 2.996 0 0 0 .502 6.186C0 7.844 0 12 0 12s0 4.156.502 5.814a2.996 2.996 0 0 0 2.116 2.116c1.658.57 9.382.57 9.382.57s7.724 0 9.382-.57a2.996 2.996 0 0 0 2.116-2.116C24 16.156 24 12 24 12s0-4.156-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

/** Extract the first <img src> from an HTML string, or null. */
function extractFirstImage(html: string): string | null {
  const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : null;
}

function youtubeThumbnailUrl(
  link: string | undefined,
  size: 'maxresdefault' | 'hqdefault'
): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    const videoId = url.hostname.endsWith('youtu.be')
      ? url.pathname.split('/').filter(Boolean)[0]
      : url.searchParams.get('v');
    return videoId ? `https://i.ytimg.com/vi/${videoId}/${size}.jpg` : null;
  } catch {
    return null;
  }
}

/**
 * Renders an article's body: YouTube preview card, HTML, or plain text.
 * Shared by the content pane and the focused reading mode.
 */
export function ArticleBody({ article, feed, className, bodyRef, onScroll }: ArticleBodyProps) {
  const [highResolutionThumbnailFailed, setHighResolutionThumbnailFailed] = useState(false);

  useEffect(() => {
    setHighResolutionThumbnailFailed(false);
  }, [article.id]);

  const isYouTube = !!(feed?.url?.includes('youtube.com') || feed?.url?.includes('youtu.be'));

  const bodyHtml = article.content || article.description || '';
  const hasBody = bodyHtml.trim().length > 0 && !isYouTube;

  const fallbackThumbnail =
    article.thumbnail_url ??
    (bodyHtml ? extractFirstImage(bodyHtml) : null) ??
    youtubeThumbnailUrl(article.link, 'hqdefault');
  const highResolutionThumbnail = youtubeThumbnailUrl(article.link, 'maxresdefault');
  const thumbnail = isYouTube
    ? highResolutionThumbnailFailed
      ? fallbackThumbnail
      : highResolutionThumbnail ?? fallbackThumbnail
    : null;

  const hasHtml = /<[a-z][\s\S]*>/i.test(bodyHtml);

  // Intercept all link clicks inside the article body and open them externally.
  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest<HTMLAnchorElement>('a');
    if (target?.href) {
      e.preventDefault();
      openExternalUrl(target.href);
    }
  };

  return (
    <div
      ref={bodyRef}
      className={className ? `content-body ${className}` : 'content-body'}
      onClick={handleContentClick}
      onScroll={onScroll}
    >
      {isYouTube ? (
        thumbnail && (
          <div className="yt-card">
            <div className="yt-thumbnail-wrap" onClick={() => article.link && openExternalUrl(article.link)}>
              <img
                className="yt-thumbnail"
                src={thumbnail}
                alt=""
                onError={() => setHighResolutionThumbnailFailed(true)}
              />
              <div className="yt-play-overlay">
                <ExternalLink size={40} />
              </div>
            </div>
          </div>
        )
      ) : hasBody ? (
        hasHtml ? (
          <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
        ) : (
          <p style={{ whiteSpace: 'pre-wrap' }}>{bodyHtml}</p>
        )
      ) : (
        <>
          <div className="text-secondary">No content available for this article.</div>
          {article.link && (
            <div className="mt-lg">
              <button className="btn btn-primary" onClick={() => openExternalUrl(article.link!)}>
                Read Original Article
              </button>
            </div>
          )}
        </>
      )}

      {hasBody && article.link && (
        <div className="mt-lg">
          <button className="btn btn-primary" onClick={() => openExternalUrl(article.link!)}>
            Read Original Article
          </button>
        </div>
      )}
    </div>
  );
}

export { YouTubeIcon };
