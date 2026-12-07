export interface Feed {
  id: string;
  title: string;
  url: string;
  description?: string;
  feed_type: string;
  last_fetched?: string;
  created_at: string;
  updated_at: string;
  is_active: boolean;
  /** Archived feeds are hidden from the feed list but can be restored. */
  is_archived: boolean;
  /** Foreign key into folders; null means ungrouped. */
  folder_id?: string | null;
  /** ISO timestamp of the most recently published article for this feed. */
  latest_article_at?: string;
  /** URL for the feed's avatar/favicon. */
  icon_url?: string | null;
}

export interface Article {
  id: string;
  feed_id: string;
  title: string;
  link?: string;
  description?: string;
  content?: string;
  thumbnail_url?: string;
  author?: string;
  published_at?: string;
  created_at: string;
  updated_at: string;
  is_read: boolean;
  is_bookmarked: boolean;
  /** How far through the article the reader has scrolled, 0–1. */
  reading_progress: number;
  guid?: string;
}

export interface NewFeed {
  title: string;
  url: string;
  description?: string;
  feed_type: string;
}

export interface FeedUpdate {
  title?: string;
  description?: string;
  last_fetched?: string;
  is_active?: boolean;
}

export interface ArticleUpdate {
  title?: string;
  link?: string;
  description?: string;
  content?: string;
  author?: string;
  published_at?: string;
  is_read?: boolean;
  is_bookmarked?: boolean;
}

// ── Folders ──────────────────────────────────────────────────────────────────

export interface Folder {
  id: string;
  name: string;
  position: number;
  created_at: string;
}

export type FilterField = 'url' | 'title';

export interface FilterRule {
  id: string;
  pattern: string;
  field: FilterField;
  enabled: boolean;
  created_at: string;
}

export interface FilterSettings {
  skip_youtube_shorts: boolean;
  rules: FilterRule[];
}