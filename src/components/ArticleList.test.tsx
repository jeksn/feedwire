import { render, screen } from '@testing-library/react';
import { ArticleList } from './ArticleList';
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
  title: 'Partially read article',
  description: 'A description',
  published_at: '2024-05-01T12:00:00Z',
  created_at: '2024-05-01T12:00:00Z',
  updated_at: '2024-05-01T12:00:00Z',
  is_read: true,
  is_bookmarked: false,
  reading_progress: 0.42,
};

describe('ArticleList', () => {
  it('shows the saved reading progress in the overview', () => {
    render(
      <ArticleList
        articles={[article]}
        selectedArticle={null}
        onArticleSelect={vi.fn()}
        loading={false}
        selectedFeed={feed}
      />
    );

    expect(screen.getByText('42%')).toBeInTheDocument();
  });

  it('hides the progress badge for unread articles', () => {
    render(
      <ArticleList
        articles={[{ ...article, reading_progress: 0 }]}
        selectedArticle={null}
        onArticleSelect={vi.fn()}
        loading={false}
        selectedFeed={feed}
      />
    );

    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });
});
