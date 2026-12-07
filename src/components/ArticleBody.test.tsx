import { render, screen, fireEvent } from '@testing-library/react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ArticleBody } from './ArticleBody';
import type { Article, Feed } from '../types';

const baseFeed: Feed = {
  id: 'feed-1',
  title: 'Example Feed',
  url: 'https://example.com/feed.xml',
  feed_type: 'rss',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  is_active: true,
  is_archived: false,
};

function makeArticle(overrides: Partial<Article> = {}): Article {
  return {
    id: 'article-1',
    feed_id: baseFeed.id,
    title: 'Example article',
    link: 'https://example.com/article',
    content: '<p>Hello <strong>world</strong></p>',
    created_at: '2024-05-01T12:00:00Z',
    updated_at: '2024-05-01T12:00:00Z',
    is_read: false,
    is_bookmarked: false,
    reading_progress: 0,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openUrl).mockResolvedValue(undefined);
});

describe('ArticleBody', () => {
  it('renders HTML content', () => {
    render(<ArticleBody article={makeArticle()} feed={baseFeed} />);

    expect(screen.getByText(/Hello/)).toBeInTheDocument();
    expect(screen.getByText('world').tagName).toBe('STRONG');
  });

  it('renders plain text content with preserved whitespace', () => {
    render(
      <ArticleBody
        article={makeArticle({ content: 'First line\n\nSecond line' })}
        feed={baseFeed}
      />
    );

    const body = screen.getByText(/First line/);
    expect(body.tagName).toBe('P');
    expect(body).toHaveStyle({ whiteSpace: 'pre-wrap' });
  });

  it('shows the empty state with an original link when there is no content', () => {
    render(
      <ArticleBody
        article={makeArticle({ content: undefined, description: undefined })}
        feed={baseFeed}
      />
    );

    expect(screen.getByText('No content available for this article.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Read Original Article' })
    ).toBeInTheDocument();
  });

  it('opens body links externally instead of navigating in-app', () => {
    const { container } = render(
      <ArticleBody
        article={makeArticle({
          content: '<p><a href="https://example.com/story">Read the story</a></p>',
        })}
        feed={baseFeed}
      />
    );

    fireEvent.click(container.querySelector('a')!);

    expect(openUrl).toHaveBeenCalledWith('https://example.com/story');
  });

  it('renders the YouTube card for YouTube feeds', () => {
    const youtubeFeed: Feed = {
      ...baseFeed,
      id: 'yt-feed',
      url: 'https://www.youtube.com/feeds/videos.xml?channel_id=abc',
    };

    const { container } = render(
      <ArticleBody
        article={makeArticle({
          feed_id: youtubeFeed.id,
          link: 'https://www.youtube.com/watch?v=abc123',
          content: '',
          description: '',
        })}
        feed={youtubeFeed}
      />
    );

    const thumbnail = container.querySelector<HTMLImageElement>('.yt-thumbnail');
    expect(thumbnail).toBeInTheDocument();
    expect(thumbnail).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi/abc123/maxresdefault.jpg'
    );
  });
});
