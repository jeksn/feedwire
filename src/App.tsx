import { useState, useEffect, useRef } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { Sidebar } from "./components/Sidebar";
import { ArticleList } from "./components/ArticleList";
import { ContentPane } from "./components/ContentPane";
import { ReadingMode } from "./components/ReadingMode";
import { AddFeedDialog } from "./components/AddFeedDialog";
import { ArchiveDialog } from "./components/ArchiveDialog";
import { SettingsPane } from "./components/SettingsPane";
import { feedApi } from "./api/feed";
import { useTheme } from "./hooks/useTheme";
import { useUpdater } from "./hooks/useUpdater";
import type { Feed, Article } from "./types";
import "./styles/macos.css";

type View = 'feed' | 'today' | 'unread' | 'bookmarks' | 'settings';

function App() {
  const { theme, setTheme } = useTheme();
  const { status: updateStatus, progress: updateProgress, checkForUpdate, installUpdate } = useUpdater();
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [selectedFeed, setSelectedFeed] = useState<Feed | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [selectedView, setSelectedView] = useState<View>('unread');
  const [showAddFeedDialog, setShowAddFeedDialog] = useState(false);
  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [isReadingMode, setIsReadingMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [bookmarkCounts, setBookmarkCounts] = useState<Record<string, number>>({});

  // Keep stable refs so event listeners can read current state without
  // needing to be re-registered on every render.
  const selectedViewRef = useRef<View>('unread');
  const selectedFeedRef = useRef<Feed | null>(null);
  const selectedArticleRef = useRef<Article | null>(null);
  const articlesRef = useRef<Article[]>([]);
  const isReadingModeRef = useRef(false);
  // In the Bookmarks view, when the user removes a bookmark we don't
  // evict the article immediately (NetNewsWire-style deferred removal).
  // Instead we record its id here and only remove it from the list once
  // the user navigates to a different article.
  const pendingBookmarkRemovalId = useRef<string | null>(null);
  // Ref to the latest handleToggleBookmark / handleArticleSelect so the
  // keyboard shortcut effect (registered once with [] deps) always calls
  // the current version without needing to re-register.
  const toggleBookmarkRef = useRef<(id: string) => Promise<void>>(async () => {});
  const articleSelectRef = useRef<(a: Article) => Promise<void>>(async () => {});
  useEffect(() => { selectedViewRef.current = selectedView; }, [selectedView]);
  useEffect(() => { selectedFeedRef.current = selectedFeed; }, [selectedFeed]);
  useEffect(() => { selectedArticleRef.current = selectedArticle; }, [selectedArticle]);
  useEffect(() => { articlesRef.current = articles; }, [articles]);
  useEffect(() => { isReadingModeRef.current = isReadingMode; }, [isReadingMode]);

  // Close the reading modal if the selected article disappears (feed deleted,
  // archived, or the user navigates to Settings).
  useEffect(() => {
    if (!selectedArticle) setIsReadingMode(false);
  }, [selectedArticle]);

  // Signal the Rust backend that the React tree has mounted and the window
  // can be made visible. Runs after first paint, so the user never sees a
  // blank frame. Errors are ignored in non-Tauri environments (tests, browser).
  useEffect(() => {
    emit("app-ready").catch(() => {});
  }, []);

  useEffect(() => {
    loadFeeds();
    loadUnread();
    loadBookmarkCounts();
  }, []);

  // Loads per-feed bookmark counts and derives the global total from them.
  const loadBookmarkCounts = async () => {
    try {
      const counts = await feedApi.getBookmarkCounts();
      setBookmarkCounts(counts);
      setBookmarkCount(Object.values(counts).reduce((sum, n) => sum + n, 0));
    } catch (error) {
      console.error('Failed to load bookmark counts:', error);
    }
  };

  // When a background or launch refresh finishes, silently reload feeds and
  // articles so unread counts and article lists stay up to date.
  useEffect(() => {
    const unlisten = listen<{ done: number; total: number }>('refresh-progress', e => {
      const { done, total } = e.payload;
      if (done === total && total > 0) {
        loadFeeds();
        const view = selectedViewRef.current;
        const feed = selectedFeedRef.current;
        if (view === 'today') loadToday();
        else if (view === 'unread') loadUnread();
        else if (view === 'bookmarks') loadBookmarks(feed?.id);
        else loadArticles(feed?.id);
      }
    });
    return () => { unlisten.then(fn => fn()); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore when typing in an input / textarea / contenteditable
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;

      // Cmd+, → Settings
      if (e.key === ',' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSelectedFeed(null);
        setSelectedArticle(null);
        setSelectedView('settings');
        setIsReadingMode(false);
        return;
      }

      // r → Open reading mode for the selected article. While reading mode is
      // open, ReadingMode owns the key so it can animate closed.
      if (e.key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (isReadingModeRef.current) return;
        if (selectedArticleRef.current) {
          e.preventDefault();
          setIsReadingMode(true);
        }
        return;
      }

      // s → Bookmark / unbookmark selected article
      if (e.key === 's' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const article = selectedArticleRef.current;
        if (article) {
          e.preventDefault();
          toggleBookmarkRef.current(article.id);
        }
        return;
      }

      // Arrow up / down → navigate articles. Reading mode lets arrows scroll
      // the article instead.
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (isReadingModeRef.current) return;
        const list = articlesRef.current;
        if (list.length === 0) return;
        e.preventDefault();
        const current = selectedArticleRef.current;
        const idx = current ? list.findIndex(a => a.id === current.id) : -1;
        const next = e.key === 'ArrowDown'
          ? Math.min(idx + 1, list.length - 1)
          : Math.max(idx - 1, 0);
        if (next !== idx) articleSelectRef.current(list[next]);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFeeds = async () => {
    try {
      const feedsData = await feedApi.getFeeds();
      setFeeds(feedsData);

      const counts: Record<string, number> = {};
      for (const feed of feedsData) {
        counts[feed.id] = await feedApi.getUnreadCount(feed.id);
      }
      setUnreadCounts(counts);
    } catch (error) {
      console.error("Failed to load feeds:", error);
    }
  };

  const loadArticles = async (feedId?: string) => {
    try {
      setLoading(true);
      const articlesData = await feedApi.getArticles(feedId);
      setArticles(articlesData);
    } catch (error) {
      console.error("Failed to load articles:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadBookmarks = async (feedId?: string) => {
    try {
      setLoading(true);
      const bookmarked = await feedApi.getBookmarkedArticles(feedId);
      setArticles(bookmarked);
    } catch (error) {
      console.error("Failed to load bookmarks:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadUnread = async () => {
    try {
      setLoading(true);
      const unread = await feedApi.getUnreadArticles();
      setArticles(unread);
    } catch (error) {
      console.error("Failed to load unread:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadToday = async () => {
    try {
      setLoading(true);
      const today = await feedApi.getTodayArticles();
      setArticles(today);
    } catch (error) {
      console.error("Failed to load today's articles:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleFeedSelect = (feed: Feed) => {
    setSelectedFeed(feed);
    setSelectedArticle(null);
    // In the Bookmarks route the sidebar lists feeds with bookmarks; picking
    // one filters the bookmark list to that feed instead of leaving the route.
    if (selectedView === 'bookmarks') {
      loadBookmarks(feed.id);
    } else {
      setSelectedView('feed');
      loadArticles(feed.id);
    }
  };

  const handleTodaySelect = () => {
    setSelectedFeed(null);
    setSelectedArticle(null);
    setSelectedView('today');
    loadToday();
  };

  const handleUnreadSelect = () => {
    setSelectedFeed(null);
    setSelectedArticle(null);
    setSelectedView('unread');
    loadUnread();
  };

  const handleBookmarksSelect = () => {
    setSelectedFeed(null);
    setSelectedArticle(null);
    setSelectedView('bookmarks');
    loadBookmarks();
  };

  const handleSettingsSelect = () => {
    setSelectedFeed(null);
    setSelectedArticle(null);
    setSelectedView('settings');
  };

  const handleImportOpml = async () => {
    const result = await feedApi.importOpml();
    // Refresh feeds list after import
    await loadFeeds();
    if (selectedView === 'feed') loadArticles(selectedFeed?.id);
    return result;
  };

  const handleExportOpml = async (): Promise<string> => {
    return await feedApi.exportOpml();
  };

  const handleDeleteAllFeeds = async (): Promise<number> => {
    const count = await feedApi.deleteAllFeeds();
    setFeeds([]);
    setArticles([]);
    setSelectedFeed(null);
    setSelectedArticle(null);
    pendingBookmarkRemovalId.current = null;
    setUnreadCounts({});
    setBookmarkCounts({});
    setBookmarkCount(0);
    return count;
  };

  const handleArticleSelect = async (article: Article) => {
    // Flush deferred bookmark removal: if the user previously unbookmarked an
    // article and is now navigating away from it, remove it from the list now.
    const pendingId = pendingBookmarkRemovalId.current;
    if (pendingId && pendingId !== article.id) {
      pendingBookmarkRemovalId.current = null;
      const currentList = articlesRef.current;
      const removedIndex = currentList.findIndex(a => a.id === pendingId);
      const nextList = currentList.filter(a => a.id !== pendingId);
      // Only update if the article is actually still in the list
      if (removedIndex !== -1) setArticles(nextList);
    }

    setSelectedArticle(article);

    if (!article.is_read) {
      try {
        const updatedArticle = await feedApi.markArticleRead(article.id, true);
        // In unread view, keep article visible while selected but update its state
        setArticles(prev => prev.map(a => a.id === article.id ? updatedArticle : a));
        setSelectedArticle(updatedArticle);

        if (selectedFeed) {
          setUnreadCounts(prev => ({
            ...prev,
            [selectedFeed.id]: Math.max(0, (prev[selectedFeed.id] || 0) - 1)
          }));
        } else {
          // Update global unread counts even without a selected feed
          loadFeeds();
        }
      } catch (error) {
        console.error("Failed to mark article as read:", error);
      }
    }
  };

  const handleOpenReadingMode = (article: Article) => {
    if (selectedArticleRef.current?.id !== article.id) {
      handleArticleSelect(article);
    }
    setIsReadingMode(true);
  };

  const handleMarkArticleRead = async (articleId: string, isRead: boolean) => {
    try {
      const updatedArticle = await feedApi.markArticleRead(articleId, isRead);
      setArticles(prev => prev.map(a => a.id === articleId ? updatedArticle : a));
      if (selectedArticle?.id === articleId) {
        setSelectedArticle(updatedArticle);
      }
      // Adjust unread count for the article's feed
      const feedId = updatedArticle.feed_id;
      setUnreadCounts(prev => {
        const current = prev[feedId] ?? 0;
        return {
          ...prev,
          [feedId]: Math.max(0, isRead ? current - 1 : current + 1)
        };
      });
    } catch (error) {
      console.error("Failed to mark article:", error);
    }
  };

  // Persist reading position. ReadingMode throttles these calls and flushes
  // the final value when the modal closes.
  const handleReadingProgressChange = async (articleId: string, progress: number) => {
    try {
      const updatedArticle = await feedApi.setReadingProgress(articleId, progress);
      // Merge only the progress field so a slow response can't clobber a
      // concurrent read/bookmark toggle with stale article data.
      setArticles(prev => prev.map(a =>
        a.id === articleId ? { ...a, reading_progress: updatedArticle.reading_progress } : a
      ));
      setSelectedArticle(prev =>
        prev?.id === articleId
          ? { ...prev, reading_progress: updatedArticle.reading_progress }
          : prev
      );
    } catch (error) {
      console.error("Failed to save reading progress:", error);
    }
  };

  const handleAddFeed = async (url: string) => {
    try {
      setLoading(true);
      const newFeed = await feedApi.addFeed(url);
      setFeeds(prev => [...prev, newFeed]);
      setShowAddFeedDialog(false);
      // Auto-select the new feed and load its articles
      setSelectedFeed(newFeed);
      setSelectedView('feed');
      await loadFeeds();
      await loadArticles(newFeed.id);
    } catch (error) {
      console.error("Failed to add feed:", error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFeed = async (feedId: string) => {
    try {
      await feedApi.deleteFeed(feedId);
      setFeeds(prev => prev.filter(f => f.id !== feedId));
      setUnreadCounts(prev => {
        const next = { ...prev };
        delete next[feedId];
        return next;
      });
      setArticles(prev => prev.filter(article => article.feed_id !== feedId));
      const pendingArticle = articlesRef.current.find(article => article.id === pendingBookmarkRemovalId.current);
      if (pendingArticle?.feed_id === feedId) {
        pendingBookmarkRemovalId.current = null;
      }
      if (selectedArticle?.feed_id === feedId) {
        setSelectedArticle(null);
      }
      if (selectedFeed?.id === feedId) {
        setSelectedFeed(null);
        if (selectedView === 'bookmarks') {
          loadBookmarks();
        } else {
          setSelectedView('feed');
        }
      }
      await loadBookmarkCounts();
    } catch (error) {
      console.error("Failed to delete feed:", error);
    }
  };

  const handleArchiveFeed = async (feedId: string) => {
    try {
      await feedApi.archiveFeed(feedId);
      setFeeds(prev => prev.filter(f => f.id !== feedId));
      setUnreadCounts(prev => {
        const next = { ...prev };
        delete next[feedId];
        return next;
      });
      setArticles(prev => prev.filter(article => article.feed_id !== feedId));
      if (selectedArticle?.feed_id === feedId) {
        setSelectedArticle(null);
      }
      if (selectedFeed?.id === feedId) {
        setSelectedFeed(null);
        if (selectedView === 'bookmarks') {
          loadBookmarks();
        } else {
          setSelectedView('today');
          loadToday();
        }
      }
      await loadBookmarkCounts();
    } catch (error) {
      console.error("Failed to archive feed:", error);
    }
  };

  const handleRefreshFeed = async (feedId: string) => {
    try {
      setLoading(true);
      await feedApi.refreshFeed(feedId);
      loadArticles(feedId);
      loadFeeds();
    } catch (error) {
      console.error("Failed to refresh feed:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshAll = async () => {
    try {
      setLoading(true);
      await feedApi.refreshAllFeeds();
      if (selectedView === 'bookmarks') {
        loadBookmarks(selectedFeed?.id);
      } else if (selectedView === 'unread') {
        loadUnread();
      } else if (selectedView === 'today') {
        loadToday();
      } else {
        loadArticles(selectedFeed?.id);
      }
      loadFeeds();
    } catch (error) {
      console.error("Failed to refresh all feeds:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      // Pass feedId when in a single feed view, undefined marks all globally
      await feedApi.markAllRead(selectedView === 'feed' ? selectedFeed?.id : undefined);
      // Update article list in place — mark everything shown as read
      setArticles(prev => prev.map(a => ({ ...a, is_read: true })));
      if (selectedArticle) setSelectedArticle(prev => prev ? { ...prev, is_read: true } : null);
      // Zero out unread counts
      if (selectedView === 'feed' && selectedFeed) {
        setUnreadCounts(prev => ({ ...prev, [selectedFeed.id]: 0 }));
      } else {
        setUnreadCounts(prev => Object.fromEntries(Object.keys(prev).map(k => [k, 0])));
      }
    } catch (error) {
      console.error("Failed to mark all as read:", error);
    }
  };

  const handleMarkFeedAllRead = async (feedId: string) => {
    try {
      await feedApi.markAllRead(feedId);
      setUnreadCounts(prev => ({ ...prev, [feedId]: 0 }));
      // If the feed is currently selected, refresh the article list
      if (selectedFeed?.id === feedId) {
        setArticles(prev => prev.map(a => ({ ...a, is_read: true })));
      }
    } catch (error) {
      console.error("Failed to mark feed as read:", error);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch (error) {
      console.error("Failed to copy URL:", error);
    }
  };

  const handleToggleBookmark = async (articleId: string) => {
    try {
      const updatedArticle = await feedApi.toggleBookmark(articleId);
      const isBookmarks = selectedViewRef.current === 'bookmarks';
      const removingFromBookmarks = isBookmarks && !updatedArticle.is_bookmarked;

      if (removingFromBookmarks) {
        // NetNewsWire-style deferred removal: keep the article visible (and
        // selected) so the user can re-bookmark it immediately. The article
        // will be evicted from the list once the user navigates to a different
        // article (see handleArticleSelect). Update the bookmark icon in-place.
        pendingBookmarkRemovalId.current = articleId;
        setArticles(prev => prev.map(a => a.id === articleId ? updatedArticle : a));
        if (selectedArticleRef.current?.id === articleId) {
          setSelectedArticle(updatedArticle);
        }
      } else {
        // Re-bookmarking (or toggling in a non-bookmarks view) — clear any
        // pending removal for this article and update it in place.
        if (pendingBookmarkRemovalId.current === articleId) {
          pendingBookmarkRemovalId.current = null;
        }
        setArticles(prev => prev.map(a => a.id === articleId ? updatedArticle : a));
        if (selectedArticleRef.current?.id === articleId) {
          setSelectedArticle(updatedArticle);
        }
      }
      // Keep the sidebar bookmark badges in sync
      loadBookmarkCounts();
    } catch (error) {
      console.error("Failed to toggle bookmark:", error);
    }
  };

  // Keep function refs current so the keyboard shortcut handler (registered
  // once with [] deps) always calls the latest version of these functions.
  toggleBookmarkRef.current = handleToggleBookmark;
  articleSelectRef.current = handleArticleSelect;

  const articleListTitle = selectedView === 'bookmarks'
    ? (selectedFeed ? `Bookmarks — ${selectedFeed.title}` : 'Bookmarks')
    : selectedView === 'unread' ? 'Unread'
    : selectedView === 'today' ? 'Today'
    : undefined;

  return (
    <div className="app-container">
      <Sidebar
        feeds={feeds}
        selectedFeed={selectedFeed}
        selectedView={selectedView}
        unreadCounts={unreadCounts}
        onFeedSelect={handleFeedSelect}
        onTodaySelect={handleTodaySelect}
        onUnreadSelect={handleUnreadSelect}
        onBookmarksSelect={handleBookmarksSelect}
        onSettingsSelect={handleSettingsSelect}
        onAddFeed={() => setShowAddFeedDialog(true)}
        onRefreshAll={handleRefreshAll}
        onOpenArchive={() => setShowArchiveDialog(true)}
        onFeedsChanged={loadFeeds}
        bookmarkCount={bookmarkCount}
        bookmarkCounts={bookmarkCounts}
        onMarkFeedAllRead={handleMarkFeedAllRead}
        onRefreshFeed={handleRefreshFeed}
        onCopyUrl={handleCopyUrl}
        onArchiveFeed={handleArchiveFeed}
        onDeleteFeed={handleDeleteFeed}
        loading={loading}
        updateStatus={updateStatus}
        updateProgress={updateProgress}
        onInstallUpdate={installUpdate}
      />

      {selectedView === 'settings' ? (
        <SettingsPane
          feedCount={feeds.length}
          onImport={handleImportOpml}
          onExport={handleExportOpml}
          onDeleteAll={handleDeleteAllFeeds}
          theme={theme}
          onThemeChange={setTheme}
          updateStatus={updateStatus}
          updateProgress={updateProgress}
          onCheckForUpdates={checkForUpdate}
          onInstallUpdate={installUpdate}
        />
      ) : (
        <>
          <ArticleList
            articles={articles}
            selectedArticle={selectedArticle}
            onArticleSelect={handleArticleSelect}
            loading={loading}
            selectedFeed={selectedFeed}
            feeds={feeds}
            showFeedAvatar={selectedView === 'bookmarks' || selectedView === 'unread' || selectedView === 'today'}
            title={articleListTitle}
            onRefreshFeed={selectedView === 'feed' && selectedFeed ? () => handleRefreshFeed(selectedFeed.id) : undefined}
            onMarkAllRead={selectedView !== 'bookmarks' ? handleMarkAllRead : undefined}
            onDeleteFeed={selectedView === 'feed' && selectedFeed ? () => handleDeleteFeed(selectedFeed.id) : undefined}
            onMarkArticleRead={handleMarkArticleRead}
            onToggleBookmark={handleToggleBookmark}
            onCopyUrl={handleCopyUrl}
            onOpenReadingMode={handleOpenReadingMode}
          />

          <ContentPane
            article={selectedArticle}
            feeds={feeds}
            onToggleBookmark={handleToggleBookmark}
            onOpenReadingMode={() => setIsReadingMode(true)}
          />
        </>
      )}

      {showAddFeedDialog && (
        <AddFeedDialog
          onClose={() => setShowAddFeedDialog(false)}
          onAddFeed={handleAddFeed}
        />
      )}

      {showArchiveDialog && (
        <ArchiveDialog
          onClose={() => setShowArchiveDialog(false)}
          onRestored={loadFeeds}
        />
      )}

      {isReadingMode && selectedArticle && (
        <ReadingMode
          article={selectedArticle}
          feeds={feeds}
          onClose={() => setIsReadingMode(false)}
          onToggleBookmark={handleToggleBookmark}
          onProgressChange={(progress) => {
            if (selectedArticle) handleReadingProgressChange(selectedArticle.id, progress);
          }}
        />
      )}

    </div>
  );
}

export default App;
