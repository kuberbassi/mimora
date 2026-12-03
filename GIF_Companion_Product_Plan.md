# Universal GIF Library

## Product Vision, Requirements & Implementation Plan

**Working title:** GIF Companion\
**Product type:** Local-first Windows desktop application\
**Primary goal:** Make a user's personal GIF collection easy to find,
organize, and use in any desktop messaging application.

------------------------------------------------------------------------

## 1. Executive Summary

GIF Companion is a universal, personal GIF library and desktop picker
designed to solve three connected problems:

1.  **Collection overload:** A large collection of saved GIFs becomes
    difficult to browse. A user with 200+ favourites may rarely
    rediscover older GIFs.
2.  **Unreliable search:** GIF filenames, titles, and provider tags are
    often inaccurate or difficult to remember. Users think in terms of
    meaning, emotion, situation, and reaction---not filenames.
3.  **Platform isolation:** GIF favourites saved in Discord are not
    conveniently available in WhatsApp, Telegram, browsers, or other
    applications.

The product imports or rebuilds a user's personal GIF collection,
enriches it with searchable descriptions and tags, and provides a
universal desktop picker. Users should be able to find a GIF by
describing what it means or the situation in which they want to use it.

The product is **not primarily another public GIF search engine**. Its
core value is personal collection management, rediscovery, and
cross-platform access. External GIF providers are optional discovery
sources, not the foundation of the user's library.

### Product promise

> Save a GIF once. Find it by meaning. Use it wherever you chat.

------------------------------------------------------------------------

## 2. Problem Statement

### 2.1 Collection overload

Discord's GIF favourites make saving convenient, but a large favourites
list becomes a pile of content. Once the collection grows beyond roughly
200 items:

-   Older GIFs are difficult to rediscover.
-   Scrolling becomes tedious.
-   Frequently used GIFs dominate attention.
-   The user cannot easily create a meaningful structure.
-   A saved GIF may effectively disappear from practical use.

### 2.2 Search depends too much on memory

A conventional search bar assumes the user remembers a title, filename,
or tag. That is a poor fit for reaction GIFs because:

-   Names may be generic, misleading, or unknown.
-   The user remembers the visual or emotional meaning, not its title.
-   The same GIF can suit several different conversational situations.
-   Users may describe the desired reaction in natural language.

Examples of searches the product should understand:

-   "When someone says something unbelievably stupid"
-   "That awkward silence"
-   "Pretending I understand"
-   "Sarcastic approval"
-   "When the plan actually works"
-   "A dramatic reaction to unexpected news"

### 2.3 Favourites are trapped in individual platforms

A Discord favourites list does not automatically become a reusable
personal library in other applications. Users want the same familiar
GIFs available in Discord, WhatsApp Desktop/Web, Telegram, browsers, and
other desktop apps.

### 2.4 Desired outcome

The user should have one personal library that is:

-   Easy to import into.
-   Searchable by meaning and visual content.
-   Organized without requiring extensive manual tagging.
-   Available through a global desktop shortcut.
-   Independent of any single messaging app or GIF provider.
-   Private and usable locally.

------------------------------------------------------------------------

## 3. Product Goals

### Primary goals

1.  Import and manage a personal GIF collection.
2.  Make GIFs discoverable through visual browsing, tags, and
    natural-language search.
3.  Provide a universal floating picker accessible through a global
    keyboard shortcut.
4.  Support copying, pasting, dragging, or uploading GIFs into other
    applications.
5.  Preserve user control over favourites, collections, metadata, and
    local files.
6.  Offer contextual recommendations from the user's own library.

### Secondary goals

-   Import Discord GIF favourites where technically and legitimately
    possible.
-   Discover new GIFs through external providers.
-   Learn from usage and explicit feedback to improve ranking.
-   Offer optional backup/export and, later, optional synchronization.

### Non-goals for the first release

-   Replacing every platform's native GIF picker.
-   Building a social network or public GIF-sharing platform.
-   Automatically reading all messages or monitoring every application.
-   Requiring a cloud account.
-   Training a custom AI model.
-   Depending on one third-party GIF API for the core library.

------------------------------------------------------------------------

## 4. Target User & Main Use Cases

### Primary user

A desktop user who frequently communicates through chat applications,
saves many reaction GIFs, and wants to reuse a personal collection
across platforms.

### Core use cases

**UC-01: Save a GIF** - Import a GIF from a local file or a supported
source. - Add it to the personal library. - Favourite it or place it in
a collection. - Add or edit tags and notes.

**UC-02: Find an old GIF** - Open the picker. - Search by a phrase
describing its meaning or use. - See relevant results from the personal
library, even if the original filename is unknown.

**UC-03: Use a GIF in another application** - Press the global shortcut
while using a chat app. - Select a GIF. - Copy it or use a supported
insertion method. - Paste or upload it into the target application.

**UC-04: Get a contextual recommendation** - Enter or paste a
message/context. - Ask for a reaction. - Receive a ranked shortlist from
the user's own collection.

**UC-05: Rediscover forgotten favourites** - Browse by emotion, intent,
collection, recently unused, or random discovery. - Find older GIFs that
are buried in a large collection.

**UC-06: Back up or move the library** - Export metadata and
references. - Export locally owned media files where available. - Import
a previous backup on another device.

------------------------------------------------------------------------

## 5. Product Principles

1.  **Personal library first:** The user's collection is the product's
    centre of gravity.
2.  **Local-first:** Core library operations must work without an
    account or network connection.
3.  **Meaning over filenames:** Search should understand what a GIF
    depicts and what it communicates.
4.  **Low-friction access:** The picker should open quickly and require
    minimal interaction.
5.  **User control:** Users can edit tags, remove items, choose
    recommendation behaviour, and export their data.
6.  **Transparent sources:** Track where each GIF came from and what
    actions are allowed for that source.
7.  **Privacy by default:** Never inspect message content automatically
    in the MVP. Context-based recommendations should initially use text
    the user explicitly provides.
8.  **Graceful compatibility:** Do not promise that every target
    application accepts GIFs through the same clipboard mechanism.

------------------------------------------------------------------------

## 6. Product Experience & Information Architecture

### 6.1 Main desktop application

Suggested navigation:

-   **Home** --- recent items, quick search, recommendations.
-   **All GIFs** --- complete library with sorting and filters.
-   **Favourites** --- explicitly starred GIFs.
-   **Collections** --- user-created folders or playlists.
-   **Smart Tags** --- automatically generated semantic categories.
-   **Recently Used** --- usage history.
-   **Discover** --- optional external-provider search.
-   **Import** --- local files, URLs, and supported platform imports.
-   **Settings** --- shortcuts, privacy, storage, providers, backup, and
    appearance.

### 6.2 Floating GIF picker

The picker is the most important interaction surface. It should be
compact, fast, and usable without opening the full application.

Suggested layout:

-   Search field at the top.
-   Tabs or filters: Recommended, Favourites, Recent, Collections, All.
-   GIF grid with animated previews.
-   Clear selection and copy/upload actions.
-   Optional context input or "Find a reaction" action.
-   Keyboard navigation and search focus on open.
-   Empty, loading, and error states.

Suggested default global shortcut: `Ctrl + Shift + G`. Make it
configurable and detect shortcut conflicts.

### 6.3 Library item actions

Each GIF should support:

-   Favourite / unfavourite.
-   Add to collection.
-   Edit tags.
-   Edit description.
-   View source and attribution details.
-   Copy.
-   Open source where applicable.
-   Mark as unavailable or refresh reference.
-   Remove from library.
-   Delete local media, with a clear confirmation when applicable.

------------------------------------------------------------------------

## 7. Core Features & Requirements

### P0 --- Required for a useful MVP

#### 7.1 Personal GIF library

-   Import GIF files from disk.
-   Support drag-and-drop into the library.
-   Import a GIF from a URL only when the source and applicable terms
    permit it.
-   Generate local thumbnails/previews.
-   Store metadata in a local database.
-   Preserve source URL, provider, import date, and ownership/licensing
    status when known.
-   Detect duplicate files using content hashes.
-   Handle missing or broken remote references gracefully.

#### 7.2 Favourites and collections

-   Star and unstar any library item.
-   Create, rename, reorder, and delete collections.
-   Allow one GIF to belong to multiple collections.
-   Provide a fast favourites view.
-   Support bulk selection and bulk tagging.
-   Keep favourites separate from collections: a GIF can be in a
    collection without being starred.

#### 7.3 Search and filtering

-   Search by filename and manually assigned tags.
-   Search by AI-generated description and semantic meaning.
-   Filter by favourites, collection, source, date added, and recently
    used.
-   Sort by recently added, recently used, most used, and alphabetical
    title.
-   Show useful results even when the exact wording differs from the
    stored description.

#### 7.4 Universal picker

-   Global shortcut opens a floating picker above other windows.
-   Picker opens near the pointer or in a predictable position.
-   Search is focused immediately.
-   Selecting a GIF provides a copy action.
-   Support keyboard navigation, Escape to close, and Enter to select.
-   Remember picker size and user preferences.
-   Provide an upload/drag-and-drop fallback for apps that do not accept
    animated GIF clipboard data.

#### 7.5 Data portability

-   Export library metadata to JSON.
-   Export a human-readable CSV index.
-   Export locally owned/imported media files where possible.
-   Include source URLs and source identifiers for reference-only items.
-   Import a previous application backup.
-   Never imply that a remote reference guarantees the media will remain
    available forever.

### P1 --- Intelligence and quality improvements

#### 7.6 Automatic GIF understanding

For local or otherwise permitted media, generate:

-   Short visual description.
-   Visible action or subject description.
-   Emotion or mood.
-   Communicative intent.
-   Situational use cases.
-   Search tags and synonyms.
-   Optional intensity score.

Example metadata:

  Field         Example
  ------------- -------------------------------------------------
  Description   Person slowly turns and gives a suspicious look
  Emotion       Suspicion
  Intent        Sarcasm / disbelief
  Mood          Playful
  Context       Reacting to a questionable statement
  Tags          side-eye, suspicious, really, doubt
  Intensity     7/10

AI-generated labels must be editable. Do not assume one GIF has only one
correct interpretation.

#### 7.7 Semantic search

-   Convert permitted descriptions and tags into embeddings.
-   Embed a natural-language search query.
-   Rank library items by semantic similarity.
-   Combine semantic relevance with filters and user preferences.
-   Return understandable results and allow users to correct metadata.

Example query: "A reaction for when someone makes a ridiculous claim."

The search should find a side-eye, facepalm, or disbelief GIF even if
none of those words appear in its filename.

#### 7.8 Contextual recommendations

Allow users to paste or type a message/context. The system should infer:

-   Conversation tone.
-   Emotion.
-   Communicative intent.
-   Likely reaction type.
-   Intensity or energy.

Then rank the user's own GIFs and return a small shortlist, ideally
three to six results.

Recommendation modes:

-   **Smart:** Rank by the supplied context.
-   **Vibe:** Choose a mood such as sarcastic, wholesome, chaotic,
    celebratory, awkward, or dramatic.
-   **Quick:** Show recently and frequently used GIFs.
-   **Favourites:** Search only starred items.
-   **Surprise:** Surface a random or long-unused item from the library.

#### 7.9 Personalization and feedback

-   Record local usage counts and last-used time.
-   Allow explicit "Good match" / "Not relevant" feedback.
-   Prefer items the user repeatedly chooses, without making
    recommendations repetitive.
-   Include a way to reset usage-based personalization.
-   Do not upload usage history by default.

### P2 --- Optional expansion

-   External GIF discovery providers.
-   Optional encrypted backup/synchronization.
-   Additional importers for other platforms, if supported by documented
    and permitted methods.
-   More advanced recommendation models.
-   Optional companion mobile app.
-   User-defined automation and custom ranking preferences.

------------------------------------------------------------------------

## 8. Discord Favourites Migration

Discord favourites are an important initial migration source because the
existing collection may contain hundreds of items.

### Desired import result

For each discovered favourite, preserve as much of the following as is
available:

-   Original GIF/media URL.
-   Provider or source identifier.
-   Original title or name, if available.
-   Thumbnail URL, if available and permitted.
-   Original ordering, if recoverable.
-   Import timestamp.
-   Whether the media itself was successfully downloaded.
-   Source and rights/usage status.

### Migration workflow

1.  Investigate the current Discord desktop and web GIF favourites
    implementation.
2.  Determine whether a supported export or account-data mechanism
    exists.
3.  Prefer official, documented, user-authorized export methods.
4.  If no official export exists, investigate a local, user-initiated
    browser workflow that reads only the user's visible favourites,
    subject to Discord's current Terms and technical restrictions.
5.  Do not request, collect, or store a Discord password or account
    token.
6.  Do not bypass authentication, access controls, rate limits, or
    private APIs.
7.  Parse the exported data into a staging area.
8.  Deduplicate by stable source identifier and, where available, media
    hash.
9.  Resolve accessible media references without assuming every URL is
    permanent.
10. Let the user review the import before adding it to the main library.

### Migration quality requirements

-   Show how many entries were discovered.
-   Show how many are duplicates.
-   Show how many have usable previews.
-   Show how many media files were downloaded successfully.
-   Keep unresolved entries visible with their source references.
-   Never silently discard failed entries.

**Important:** Discord's official account data package should not be
assumed to contain GIF favourites. Verify the current export format
before designing around it. Third-party scripts and browser extensions
must be audited before use; never treat an unverified exporter as
trustworthy.

------------------------------------------------------------------------

## 9. External GIF Providers & KLIPY Considerations

External APIs are useful for discovering new GIFs, but they must not
control the personal library architecture.

### Provider integration principles

-   Implement providers behind a common adapter interface.
-   Keep provider search results separate from user-owned/local library
    items.
-   Store provider identifiers and source URLs only where permitted.
-   Respect attribution, caching, retention, display, and redistribution
    rules.
-   Make provider-specific restrictions visible in the code and data
    model.
-   Allow the application to work when a provider is unavailable.

### KLIPY

KLIPY may be evaluated as an optional search/discovery provider. Before
implementation, verify the current official developer terms and obtain
clarification where necessary.

Do not assume that a user's starred reference is automatically permitted
persistent storage. In particular, distinguish between:

1.  Saving a provider ID or URL as a reference.
2.  Caching a thumbnail.
3.  Downloading and storing the GIF media.
4.  Building a permanent local collection from provider content.

These actions can have different contractual rules. Implement only the
actions expressly allowed by the current terms or confirmed in writing
by the provider.

### Provider adapter concept

A provider adapter should expose only the operations supported by that
provider, such as:

-   Search GIFs.
-   Fetch permitted metadata.
-   Fetch permitted preview/thumbnail.
-   Resolve a media URL for immediate use, if allowed.
-   Report attribution and usage restrictions.

The local library must not depend on provider APIs to display or search
locally owned media.

------------------------------------------------------------------------

## 10. Cross-Application Compatibility

### Primary target

Windows desktop, with initial testing on:

-   Discord desktop.
-   WhatsApp Desktop and WhatsApp Web.
-   Telegram Desktop.
-   Web browsers.
-   Other applications that accept pasted or uploaded media.

### Insertion strategies

Use a compatibility strategy rather than assuming one universal paste
operation works everywhere.

1.  **Clipboard file/data transfer:** Attempt an animated GIF-compatible
    clipboard format where supported.
2.  **Drag-and-drop:** Allow dragging a GIF from the picker into an
    application's composer or upload area.
3.  **Copy file / open file location:** Provide a reliable fallback.
4.  **Upload workflow:** Where an app requires file upload, make the GIF
    file easily accessible for selection.

### Compatibility test matrix

For each target app, test:

-   Does the picker open over the app?
-   Can the GIF be selected?
-   Does copy/paste preserve animation?
-   Does the app accept file drag-and-drop?
-   Does the app require upload?
-   Does the app impose file-size or format restrictions?

Do not claim universal compatibility until tested. The product should
clearly communicate the available insertion method for each application.

------------------------------------------------------------------------

## 11. Technical Architecture

### Recommended stack

  -----------------------------------------------------------------------
  Layer                   Recommendation          Responsibility
  ----------------------- ----------------------- -----------------------
  Desktop shell           Tauri 2                 Window management,
                                                  native integration,
                                                  packaging

  Frontend                React + TypeScript      Library, picker,
                                                  settings, interactions

  Styling                 Tailwind CSS or a       Responsive desktop UI
                          consistent component    
                          system                  

  Native backend          Rust                    Filesystem, shortcuts,
                                                  clipboard, app
                                                  lifecycle

  Database                SQLite                  Library metadata, tags,
                                                  collections, history

  Media processing        FFmpeg / ffprobe        Metadata inspection,
                                                  thumbnails, frame
                                                  extraction

  Search                  SQLite FTS + vector     Text and semantic
                          search                  retrieval

  Embeddings              Local embedding model   Privacy-friendly
                          initially               semantic search

  Vision analysis         Pluggable vision-model  Descriptions, mood,
                          interface               tags

  External APIs           Provider adapters       Optional GIF discovery
  -----------------------------------------------------------------------

### Architectural principles

-   Local-first and offline-capable.
-   Modular separation between UI, library, media processing, search,
    AI, and providers.
-   Typed interfaces between frontend and backend.
-   Background processing for imports and AI analysis.
-   No blocking the picker while thumbnails or embeddings are generated.
-   Graceful handling of corrupted, unsupported, or missing media.
-   Versioned database migrations.
-   Structured logging without recording private conversation text.
-   Secure handling of API keys; never hardcode secrets in the client.

### High-level architecture

``` text
                 GIF Companion Desktop App
                           |
                 React + TypeScript UI
                           |
                    Tauri Commands
                           |
        +------------------+------------------+
        |                  |                  |
   Library Service   Picker Service      AI/Search
        |                  |                  |
     SQLite           Global Hotkey      Embeddings
        |              Clipboard          Semantic Rank
        |              Drag/Drop          Context Rank
        |
   Media Manager
        |
   Local GIF Files
        |
   Thumbnail / Metadata Processing

       Optional Provider Adapters
                    |
             External GIF APIs
```

------------------------------------------------------------------------

## 12. Data Model

A possible initial SQLite schema:

### `gifs`

  Field                 Purpose
  --------------------- ----------------------------------------------
  id                    Internal unique ID
  source_type           local, discord_import, provider, url
  source_provider       Provider name, if applicable
  source_id             Provider/source identifier
  source_url            Original reference
  local_path            Local media path, nullable
  thumbnail_path        Local thumbnail path, nullable
  title                 User-facing title
  description           Visual/semantic description
  mime_type             Media type
  file_size             Local file size, if available
  width / height        Dimensions, if available
  duration_ms           Animation duration, if available
  content_hash          Duplicate detection for local files
  created_at            Import date
  last_used_at          Last use
  use_count             Usage count
  availability_status   available, remote_only, unavailable, unknown
  rights_status         known, restricted, unknown, user_owned

### `favorites`

-   `gif_id`
-   `created_at`

A dedicated table makes starring independent of collections.

### `collections`

-   `id`
-   `name`
-   `description`
-   `created_at`
-   `sort_order`

### `collection_items`

-   `collection_id`
-   `gif_id`
-   `sort_order`
-   `added_at`

### `tags`

-   `id`
-   `name`
-   `tag_type` (manual, generated, system)

### `gif_tags`

-   `gif_id`
-   `tag_id`
-   `confidence`
-   `created_by`

### `usage_events`

-   `id`
-   `gif_id`
-   `used_at`
-   `target_app` (optional, only if user enables it)
-   `interaction_type`

### `embeddings`

-   `gif_id`
-   `model_id`
-   `embedding`
-   `updated_at`

Store vectors in a compatible local vector index or supported SQLite
extension. Keep the implementation replaceable so the embedding
technology can change.

### Data model notes

-   Local media and remote references are different asset types.
-   A provider reference must not be treated as ownership of the
    underlying media.
-   A missing remote asset should not delete the user's metadata.
-   Use stable internal IDs, not source URLs, as primary keys.
-   Track the source and applicable restrictions for each item.
-   Keep user-created tags and descriptions when re-running AI analysis.

------------------------------------------------------------------------

## 13. Search & Recommendation Design

### Search pipeline

1.  Receive a query.
2.  Apply explicit filters (favourites, collection, source).
3.  Run exact and full-text search.
4.  Run semantic similarity search for natural-language queries.
5.  Combine the scores.
6.  Apply optional personalization.
7.  Return a ranked list with clear reasons where useful.

### Suggested ranking signals

-   Semantic relevance.
-   Exact tag/title matches.
-   Mood and intent compatibility.
-   User favourite status.
-   Usage feedback.
-   Recency and diversity.

Avoid allowing popularity or usage count to overwhelm relevance.
Otherwise, the same few GIFs will dominate every search.

### Context recommendation pipeline

``` text
User-provided message/context
              |
       Context analysis
              |
   Mood / intent / tone / intensity
              |
      Search personal library
              |
     Semantic + metadata ranking
              |
      Personalization adjustment
              |
       Diverse top recommendations
```

### Recommendation quality requirements

-   Return a small, useful set rather than hundreds of results.
-   Include different plausible interpretations when context is
    ambiguous.
-   Do not invent GIFs or show external results when the user asked for
    favourites only.
-   Make it easy to switch between personal-library-only and external
    discovery.
-   Let the user correct tags or mark a recommendation as irrelevant.
-   Avoid sending conversation text to a remote model without explicit
    user consent.

------------------------------------------------------------------------

## 14. Privacy & Security

Privacy is a core product requirement.

-   No automatic screen reading or message monitoring in the MVP.
-   Context analysis begins with user-pasted or user-entered text.
-   Local library and usage history stay on-device by default.
-   No account required for core functionality.
-   No Discord password, session token, or authentication cookie
    collection.
-   API keys must be stored securely and never committed to source
    control.
-   External model calls must be opt-in and clearly disclosed.
-   Provide a clear way to delete local data and export the library.
-   Do not send the user's full GIF collection to an external provider
    for indexing.
-   Use least-privilege permissions and review third-party dependencies.

------------------------------------------------------------------------

## 15. UI / UX Direction

### Visual direction

Create a polished, modern Windows utility---not a generic web dashboard.

Suggested qualities:

-   Clean, compact, and visually calm.
-   Light and dark themes.
-   Strong GIF preview visibility.
-   Dense but readable grid layout.
-   Fast transitions and minimal decoration.
-   Consistent keyboard-first interactions.
-   Clear loading, empty, error, and offline states.

### Main application screen

Suggested structure:

``` text
+--------------------------------------------------------------+
| GIF Companion                          Search...      Profile |
+---------------+----------------------------------------------+
| Home          |  Recently Used                               |
| All GIFs      |  [GIF] [GIF] [GIF] [GIF] [GIF]               |
| Favourites    |                                              |
| Collections   |  Smart Discovery                             |
| Smart Tags    |  [GIF] [GIF] [GIF] [GIF] [GIF]               |
| Recently Used |                                              |
| Discover      |  All GIFs                                    |
| Import        |  [GIF] [GIF] [GIF] [GIF] [GIF]               |
| Settings      |                                              |
+---------------+----------------------------------------------+
```

### Floating picker

``` text
+----------------------------------------------+
| Search by name, meaning, mood, or situation  |
+----------------------------------------------+
| Recommended | Favourites | Recent | All       |
+----------------------------------------------+
| [GIF]       [GIF]       [GIF]       [GIF]     |
| [GIF]       [GIF]       [GIF]       [GIF]     |
| [GIF]       [GIF]       [GIF]       [GIF]     |
+----------------------------------------------+
| Find a reaction...                  Settings  |
+----------------------------------------------+
```

These are structural wireframes, not final visual designs. The
implementation should refine spacing, typography, states, and
accessibility.

------------------------------------------------------------------------

## 16. Performance & Reliability Requirements

Suggested initial targets; validate them on real hardware.

-   Global shortcut should open the picker in under 300 ms after
    warm-up.
-   Search over a library of 1,000 indexed items should feel
    near-instant.
-   Thumbnail grids should load progressively.
-   GIF decoding and embedding generation must run in background tasks.
-   The picker should remain responsive during bulk import.
-   Avoid loading every full-resolution GIF into memory simultaneously.
-   Use thumbnails and lazy loading.
-   Provide cancellation and progress for imports and analysis.
-   Recover safely from interrupted imports.
-   Preserve database integrity and use transactional writes.
-   Do not silently fail when a remote GIF URL expires.

------------------------------------------------------------------------

## 17. Testing Strategy

### Functional tests

-   Import one GIF and a folder of GIFs.
-   Import duplicates.
-   Star/unstar GIFs.
-   Create and edit collections.
-   Add and remove tags.
-   Search by filename, tag, and meaning.
-   Export and re-import a library.
-   Handle broken URLs and missing local files.
-   Open and close the global picker repeatedly.
-   Copy and drag GIFs into supported apps.

### AI/search tests

Create a small evaluation set with representative queries:

-   "side-eye when someone says nonsense"
-   "celebrating a small win"
-   "awkward silence"
-   "fake confidence"
-   "dramatic disappointment"
-   "genuine appreciation"

Evaluate whether relevant items appear near the top. Include ambiguous
queries and multiple valid interpretations.

### Compatibility tests

Test Discord, WhatsApp Desktop/Web, Telegram Desktop, and major
browsers. Record the actual insertion method and limitations for each.

### Security tests

-   Verify no credentials are collected during Discord migration.
-   Verify local data remains local unless an external operation is
    explicitly requested.
-   Verify provider terms are enforced.
-   Verify logs do not contain pasted conversation content.
-   Verify API secrets are not exposed in packaged frontend assets.

------------------------------------------------------------------------

## 18. Implementation Roadmap

### Phase 0 --- Technical validation

Before building the complete product:

-   Validate Tauri global shortcut and always-on-top picker behaviour.
-   Test clipboard transfer of animated GIFs.
-   Test drag-and-drop into target applications.
-   Inspect the current Discord favourites export possibilities.
-   Verify KLIPY's current API terms and storage restrictions.
-   Confirm local GIF preview and thumbnail performance.

**Deliverable:** A short technical proof of concept and documented
constraints.

### Phase 1 --- Core local library

Build:

-   Desktop shell and navigation.
-   SQLite database and migrations.
-   Local GIF import.
-   Thumbnail generation.
-   Favourites and collections.
-   Basic metadata and tags.
-   Search by title and tags.
-   JSON/CSV export and import.

**Exit criterion:** A user can manage a large local GIF library without
any external API.

### Phase 2 --- Discord migration

Build a safe, user-initiated importer after validating the available
source format.

-   Parse exported favourite references.
-   Deduplicate.
-   Resolve previews where possible.
-   Download media only when permitted.
-   Show import results and failures.
-   Preserve unresolved references.

**Exit criterion:** The user can review and migrate the available
Discord favourites without losing track of unresolved entries.

### Phase 3 --- Universal picker

Build:

-   Configurable global shortcut.
-   Floating always-on-top picker.
-   Favourites, recent, collections, and all-GIF tabs.
-   Keyboard navigation.
-   Copy, drag-and-drop, and fallback actions.
-   Target-app compatibility testing.

**Exit criterion:** The user can access their personal GIF library from
supported desktop applications without opening the main app.

### Phase 4 --- Semantic intelligence

Build:

-   AI-generated descriptions and tags.
-   Local embeddings.
-   Natural-language semantic search.
-   Editable metadata.
-   Search ranking and evaluation suite.

**Exit criterion:** Users can find GIFs by describing their meaning
instead of remembering filenames.

### Phase 5 --- Contextual recommendations

Build:

-   Manual context input.
-   Tone, mood, intent, and intensity analysis.
-   Personal-library ranking.
-   Feedback and usage-based personalization.
-   Recommendation diversity.

**Exit criterion:** The application can suggest relevant saved GIFs for
a user-provided conversational context.

### Phase 6 --- External discovery and optional sync

Only after the core product is stable:

-   Add permitted GIF provider integrations.
-   Add provider-specific attribution and restrictions.
-   Add optional encrypted backup/sync.
-   Consider additional platform importers.

**Exit criterion:** External services enhance the product without
becoming dependencies for the personal library.

------------------------------------------------------------------------

## 19. MVP Acceptance Criteria

The first release is complete when all of the following are true:

-   [ ] The app launches on Windows.
-   [ ] A user can import local GIF files.
-   [ ] GIF previews and thumbnails display correctly.
-   [ ] A user can star and unstar GIFs.
-   [ ] A user can create and manage collections.
-   [ ] A user can search by filename and tags.
-   [ ] A user can export and restore library metadata.
-   [ ] A global shortcut opens the floating picker.
-   [ ] A user can copy or drag a GIF using a supported method.
-   [ ] The app works without an external GIF API.
-   [ ] Missing remote references and failed imports are handled
    visibly.
-   [ ] No Discord credentials or session tokens are requested.
-   [ ] The app does not automatically read conversations.

Semantic search and contextual recommendations are subsequent
milestones, not blockers for the first usable MVP.

------------------------------------------------------------------------

## 20. Risks & Open Questions

  -----------------------------------------------------------------------
  Risk / question                     Mitigation
  ----------------------------------- -----------------------------------
  Discord does not provide an         Validate current export options;
  official favourites export          build only a user-authorized
                                      importer that respects platform
                                      rules

  Some GIF URLs expire or become      Preserve metadata and mark
  inaccessible                        unavailable references; allow
                                      re-linking

  Clipboard behaviour differs across  Support copy, drag-and-drop, and
  apps                                upload fallbacks

  Provider terms restrict caching or  Keep provider results separate and
  permanent storage                   enforce source-specific rules

  AI labels are subjective            Make labels editable and allow
                                      multiple interpretations

  Local vision/embedding models may   Use background processing and
  be resource-intensive               optional model selection

  Semantic results may be irrelevant  Evaluate with test queries and
                                      allow feedback

  Collection grows to thousands of    Use thumbnails, lazy loading,
  items                               indexing, and background processing

  Automatic context reading raises    Keep manual context input as the
  privacy concerns                    default
  -----------------------------------------------------------------------

### Decisions to make during implementation

1.  Which Windows versions are supported initially?
2.  Which Discord migration method is actually feasible and permitted?
3.  Which clipboard formats work reliably with the target applications?
4.  Which local vision and embedding models provide an acceptable
    speed/quality balance?
5.  Is optional cloud sync worth maintaining, or should the product
    remain local-only initially?

Do not block the MVP on questions that can be deferred safely.

------------------------------------------------------------------------

## 21. Instructions for the Coding Agent

Build this as a real, maintainable desktop product---not a static
mockup.

### Working approach

1.  Inspect the existing repository before making changes.
2.  Write a concise technical implementation plan and identify risks.
3.  Establish the desktop shell, data model, and core library first.
4.  Implement features in small, testable milestones.
5.  Run the application and verify real interactions.
6.  Test on Windows, especially global shortcuts, clipboard,
    drag-and-drop, and packaging.
7.  Keep a clear README with setup, architecture, development, and build
    instructions.
8.  Maintain a `ROADMAP.md` and update it as milestones are completed.
9.  Do not fabricate working integrations or claim compatibility without
    testing.
10. If a provider or platform integration is blocked by terms or
    technical restrictions, document the limitation and continue with
    the local-first functionality.

### Engineering rules

-   Use TypeScript types and validation at application boundaries.
-   Keep database access behind a repository/service layer.
-   Keep provider integrations behind adapters.
-   Keep AI services replaceable.
-   Use database migrations.
-   Handle errors explicitly.
-   Avoid hardcoded secrets.
-   Do not add unnecessary backend infrastructure.
-   Do not introduce cloud dependencies for local library operations.
-   Preserve user data during upgrades and migrations.
-   Include tests for core library, import/export, and ranking logic.

### Initial implementation task

Start with **Phase 0 and Phase 1**. First inspect the repository and
validate the desktop integration choices. Then implement the local GIF
library, favourites, collections, basic search, and backup/export. Do
not start with KLIPY, automatic conversation reading, or advanced AI
recommendations.

------------------------------------------------------------------------

## 22. Final Product Definition

GIF Companion is a local-first universal GIF library for people who have
accumulated large personal collections of reaction GIFs and want to use
them beyond the platform where they originally saved them.

It turns a pile of favourites into a searchable, organized, reusable
personal collection.

Its defining capabilities are:

1.  **Collect:** Bring GIFs together from supported sources.
2.  **Organize:** Star, categorize, tag, and manage collections.
3.  **Rediscover:** Search by what a GIF means, not merely what it is
    called.
4.  **Recommend:** Find suitable reactions from the user's own
    collection.
5.  **Use anywhere:** Access the library through a universal desktop
    picker.

The central product principle is simple:

**The user should never have to remember a GIF's exact name---or which
application they originally saved it in---to find and use it again.**
