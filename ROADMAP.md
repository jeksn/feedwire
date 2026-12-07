# FeedWire Roadmap

Planned features that are not yet scheduled. Each entry should contain
enough research to pick the work back up without redoing it.

## Reading mode

**Status:** implemented — see `src/components/ReadingMode.tsx`.

A focused, distraction-free modal for reading the selected article. The app
stays visible behind a darkened/blurred overlay, and the article is rendered
in a large, comfortable reading column.

### UX

- Open from a `BookOpen` button in the content pane, the article context menu,
  or by pressing `r` for the selected article.
- Close with `Escape`, `r`, the close button, or a backdrop click.
- While open, arrow keys scroll the article instead of changing the selection.
- Bookmarking (`s` / toolbar button) keeps working and updates in place.
- Panel is `min(92vw, 820px)` wide, max `90vh` tall, with a ~68ch reading
  measure, 17px body text, and generous line-height.
- Enter/exit fade + scale animation, disabled under `prefers-reduced-motion`.
- Focus is trapped inside the dialog and restored to the trigger on close.
- Thin accent progress bar tracks scroll position through the article in both
  the regular content pane and reading mode.
- Reading progress is persisted per article in SQLite (`articles.reading_progress`,
  0–1), restored when reopening either view, and shown as a percentage in the
  article list and each reading surface.

### Implementation

1. Extract the article body renderer from `ContentPane` into a shared
   `ArticleBody` component (HTML/plain text, YouTube card, image fallback,
   link interception, empty state). Share `formatArticleDate` and
   `openExternalUrl` helpers too.
2. Add `ReadingMode.tsx` using the existing dialog overlay pattern, rendered
   through a portal. Reuse `ArticleBody` rather than duplicating markup.
3. Add `isReadingMode` state in `App.tsx` and derive the article from the
   existing `selectedArticle` (no second article state). Close automatically
   if the selected article becomes `null`.
4. Gate the global `ArrowUp`/`ArrowDown` handler while reading mode is open,
   and add `r` as the open shortcut. Reading mode owns `Escape` and `r` close.
5. Wire entry points in `ContentPane` (toolbar button) and `ArticleList`
   (context-menu item).
6. Add CSS for the overlay, panel, toolbar, reading typography, animations,
   dark theme, and reduced motion.
7. Tests: `ReadingMode` (render, close paths, focus, bookmark) and
   `ArticleBody` (HTML, plain text, empty, YouTube).

### Later / out of scope for v1

- Font-size controls (`A-` / `A+`) persisted in `localStorage`
- Serif/sans toggle and sepia reading theme
- Previous/next article navigation inside the modal
- "Always open articles in reading mode" setting

## Show YouTube video duration in the preview

Display video length (e.g. `30:21`) as a badge on the YouTube thumbnail in
the article list and content pane.

### Why it needs a second data source (the previous blocker)

The YouTube channel RSS feed (`https://www.youtube.com/feeds/videos.xml`)
**does not contain duration at all**. Verified against a live feed:

- `media:content` only carries `url` / `type` / `width` / `height`
- There is no `yt:duration` and no duration attribute anywhere in the feed
- No amount of RSS parsing can produce this field

Other candidates checked and ruled out:

| Source | Duration? | Notes |
| --- | --- | --- |
| YouTube RSS feed | No | The original blocker |
| Official YouTube oEmbed | No | Title/author/thumbnail only |
| noembed.com | No | Dropped the `duration` field |

### Remaining options (pick one)

| Route | Key needed | Robustness | Effort |
| --- | --- | --- | --- |
| YouTube Data API v3 (`videos?part=contentDetails`, up to 50 ids per call, 1 quota unit each, 10k/day free) | Yes, free Google Cloud API key | High (official API) | User creates key once; wire it into settings |
| Watch-page scrape (`"lengthSeconds":"NNNN"` in the watch page JSON) | No | Medium (verified working with a desktop UA; YouTube can throttle or change format at any time) | None — implement directly |

The innertube API (`youtubei/v1/player`) also works and returns structured
JSON (`videoDetails.lengthSeconds`), but it is undocumented and was
rejected during research.

### Implementation plan (either route)

1. **Schema** — add a `video_duration_seconds INTEGER` column to
   `articles` (nullable, non-YouTube articles stay NULL). Migration plus
   `Article` / `NewArticle` / `ArticleUpdate` model updates in
   `src-tauri/src/db/models.rs`.
2. **Sync-time fetch** — during feed refresh, collect video IDs from
   YouTube articles whose duration is still NULL and resolve them:
   - Data API: batch up to 50 ids per request, parse ISO-8601
     `contentDetails.duration` (e.g. `PT30M21S`).
   - Scrape: fetch `https://www.youtube.com/watch?v=ID` per video with a
     desktop User-Agent, regex `"lengthSeconds":"(\d+)"`.
   Each video is looked up once, then cached in the DB; failures leave the
     column NULL so the next sync retries.
3. **Video ID extraction** — entries already carry `yt:video:VIDEOID` as
   the Atom `id` (see parsing in `src-tauri/src/db/feed.rs`);
   `youtube_channel_id_from_feed_url` shows the existing URL helpers.
4. **Frontend** — `Article` type in `src/api/feed.ts` gains
   `video_duration_seconds?: number | null`; render an overlay badge
   (bottom-right of the thumbnail) in `src/components/ArticleList.tsx`
   and `src/components/ContentPane.tsx`, styled in
   `src/styles/macos.css`. Format as `H:MM:SS` when >= 1 hour,
   else `M:SS`.
5. **Tests** — Rust: duration fetch (mocked HTTP) + persistence round
   trip; frontend: duration formatting helper.

### Notes

- Do the lookups at sync time only (not on render) to avoid UI latency.
- The existing `set_skip_youtube_shorts` setting could later reuse the
  duration column to filter shorts (<= 60s) without extra requests.
