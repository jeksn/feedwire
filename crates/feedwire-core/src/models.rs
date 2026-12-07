use serde::{Deserialize, Serialize};
use chrono::{DateTime, Utc};

// ── Filter rules ────────────────────────────────────────────────────────────

/// Which article field the pattern is matched against.
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, sqlx::Type)]
#[sqlx(type_name = "TEXT")]
pub enum FilterField {
    #[serde(rename = "url")]
    Url,
    #[serde(rename = "title")]
    Title,
}

impl std::fmt::Display for FilterField {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            FilterField::Url => write!(f, "url"),
            FilterField::Title => write!(f, "title"),
        }
    }
}

impl std::str::FromStr for FilterField {
    type Err = String;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "url" => Ok(FilterField::Url),
            "title" => Ok(FilterField::Title),
            _ => Err(format!("Unknown filter field: {}", s)),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct FilterRule {
    pub id: String,
    pub pattern: String,
    pub field: String,   // stored as text, matches FilterField display
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewFilterRule {
    pub pattern: String,
    pub field: String,
}

// ── App settings ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct AppSetting {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FilterSettings {
    pub skip_youtube_shorts: bool,
    pub rules: Vec<FilterRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Feed {
    pub id: String,
    pub title: String,
    pub url: String,
    pub description: Option<String>,
    pub feed_type: String, // "rss", "atom", "json"
    pub last_fetched: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub is_active: bool,
    /// Archived feeds are hidden from the active feed list but their data is
    /// preserved so the user can restore them later.
    pub is_archived: bool,
    /// Foreign key into the folders table; NULL means ungrouped.
    pub folder_id: Option<String>,
    /// Most recent article published_at across all articles for this feed.
    /// NULL when the feed has no articles yet.
    pub latest_article_at: Option<DateTime<Utc>>,
    /// URL to the feed's avatar/favicon.
    /// YouTube feeds: channel thumbnail. Others: Google favicon service URL.
    pub icon_url: Option<String>,
}

// ── Folders ──────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub position: i64,
    pub created_at: DateTime<Utc>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewFolder {
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Article {
    pub id: String,
    pub feed_id: String,
    pub title: String,
    pub link: Option<String>,
    pub description: Option<String>,
    pub content: Option<String>,
    pub thumbnail_url: Option<String>,
    pub author: Option<String>,
    pub published_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub is_read: bool,
    pub is_bookmarked: bool,
    /// How far through the article the reader has scrolled, 0.0–1.0.
    pub reading_progress: f64,
    pub guid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewFeed {
    pub title: String,
    pub url: String,
    pub description: Option<String>,
    pub feed_type: String,
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewArticle {
    pub feed_id: String,
    pub title: String,
    pub link: Option<String>,
    pub description: Option<String>,
    pub content: Option<String>,
    pub thumbnail_url: Option<String>,
    pub author: Option<String>,
    pub published_at: Option<DateTime<Utc>>,
    pub guid: Option<String>,
}

/// Partial update for a feed row; `None` fields are left unchanged.
/// Derived `Default` yields an empty (no-op) update.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct FeedUpdate {
    pub title: Option<String>,
    pub description: Option<String>,
    pub last_fetched: Option<DateTime<Utc>>,
    pub is_active: Option<bool>,
    pub icon_url: Option<String>,
}

/// Partial update for an article row; `None` fields are left unchanged.
/// Derived `Default` yields an empty (no-op) update.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ArticleUpdate {
    pub title: Option<String>,
    pub link: Option<String>,
    pub description: Option<String>,
    pub content: Option<String>,
    pub author: Option<String>,
    pub published_at: Option<DateTime<Utc>>,
    pub is_read: Option<bool>,
    pub is_bookmarked: Option<bool>,
    pub reading_progress: Option<f64>,
}