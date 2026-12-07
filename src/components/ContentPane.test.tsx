import { render, fireEvent } from '@testing-library/react';
import { ContentPane } from './ContentPane';
import type { Article, Feed } from '../types';

const feed: Feed = {
  id: 'feed-1',
  title: 'Example Feed',
  url: 'https://example.com/feed.xml',
  feed_type: 'rss',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  is_active: true,
  is_archived: false,
};

const article: Article = {
  id: 'article-1',
  feed_id: feed.id,
  title: 'Regular view article',
  link: 'https://example.com/article',
  content: '<p>Regular body text</p>',
  published_at: '2024-05-01T12:00:00Z',
  created_at: '2024-05-01T12:00:00Z',
  updated_at: '2024-05-01T12:00:00Z',
  is_read: false,
  is_bookmarked: false,
  reading_progress: 0,
};

describe('ContentPane reading progress', () => {
  it('updates the indicator and saves progress from the regular view', () => {
    const onProgressChange = vi.fn();
    const { container, unmount } = render(
      <ContentPane
        article={article}
        feeds={[feed]}
        onToggleBookmark={vi.fn()}
        onProgressChange={onProgressChange}
      />
    );

    // Stop the restore guard so the simulated scroll counts as user input.
    fireEvent.pointerDown(document);

    const body = container.querySelector<HTMLElement>('.content-body')!;
    Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(body, 'clientHeight', { configurable: true, value: 500 });
    body.scrollTop = 100;
    fireEvent.scroll(body);

    const percent = container.querySelector<HTMLElement>('.content-progress')!;
    expect(percent.textContent).toBe('20%');
    expect(percent).toHaveClass('is-visible');

    const bar = container.querySelector<HTMLElement>('.content-progress-bar')!;
    expect(bar.style.transform).toBe('scaleX(0.2)');

    unmount();
    expect(onProgressChange).toHaveBeenCalledWith(article.id, 0.2);
  });
});
