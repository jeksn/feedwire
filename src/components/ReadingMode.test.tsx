import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { ReadingMode } from './ReadingMode';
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
  title: 'A longer article title',
  link: 'https://example.com/article',
  content: '<p>Reading body text</p>',
  author: 'Jane Writer',
  published_at: '2024-05-01T12:00:00Z',
  created_at: '2024-05-01T12:00:00Z',
  updated_at: '2024-05-01T12:00:00Z',
  is_read: false,
  is_bookmarked: false,
  reading_progress: 0,
};

function renderReadingMode(onClose = vi.fn()) {
  return render(
    <ReadingMode
      article={article}
      feeds={[feed]}
      onClose={onClose}
      onToggleBookmark={vi.fn()}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openUrl).mockResolvedValue(undefined);
});

describe('ReadingMode', () => {
  it('renders the article in a focused dialog', () => {
    renderReadingMode();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getByRole('heading', { name: article.title })).toBeInTheDocument();
    expect(screen.getByText('Reading body text')).toBeInTheDocument();
    expect(screen.getByText('Example Feed')).toBeInTheDocument();
    expect(screen.getByText('Jane Writer')).toBeInTheDocument();
  });

  it('toggles the bookmark from the toolbar', () => {
    const onToggleBookmark = vi.fn();
    render(
      <ReadingMode
        article={article}
        feeds={[feed]}
        onClose={vi.fn()}
        onToggleBookmark={onToggleBookmark}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Bookmark article' }));

    expect(onToggleBookmark).toHaveBeenCalledWith(article.id);
  });

  it('opens the original article in the browser', () => {
    renderReadingMode();

    fireEvent.click(screen.getByRole('button', { name: 'Open original in browser' }));

    expect(openUrl).toHaveBeenCalledWith(article.link);
  });

  it('closes from the close button', async () => {
    const onClose = vi.fn();
    renderReadingMode(onClose);

    fireEvent.click(screen.getByRole('button', { name: 'Close reading mode' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    renderReadingMode(onClose);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('closes on r', async () => {
    const onClose = vi.fn();
    renderReadingMode(onClose);

    fireEvent.keyDown(document, { key: 'r' });

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('reports the latest reading progress when closing', () => {
    const onProgressChange = vi.fn();
    render(
      <ReadingMode
        article={article}
        feeds={[feed]}
        onClose={vi.fn()}
        onToggleBookmark={vi.fn()}
        onProgressChange={onProgressChange}
      />
    );

    // Stop the restore guard so the simulated scroll counts as user input.
    fireEvent.pointerDown(document);

    const scroll = screen
      .getByRole('dialog')
      .querySelector<HTMLElement>('.reading-scroll')!;
    Object.defineProperty(scroll, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 500 });
    scroll.scrollTop = 250;
    fireEvent.scroll(scroll);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onProgressChange).toHaveBeenCalledWith(article.id, 0.5);
  });

  it('closes when the backdrop is pressed but not when the panel is pressed', () => {
    const onClose = vi.fn();
    renderReadingMode(onClose);

    const dialog = screen.getByRole('dialog');
    fireEvent.mouseDown(dialog);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.mouseDown(dialog.parentElement!);
    // The close is delayed by the exit animation.
    return waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('restores focus to the trigger after closing', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open reading mode</button>
          {open && (
            <ReadingMode
              article={article}
              feeds={[feed]}
              onClose={() => setOpen(false)}
              onToggleBookmark={vi.fn()}
            />
          )}
        </>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open reading mode' });
    trigger.focus();
    fireEvent.click(trigger);

    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(trigger).toHaveFocus();
  });
});
