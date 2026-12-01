# Architecture

Codetree is a Manifest V3 extension with three execution contexts. Each has one entry point in `src/`, bundled by esbuild into one classic script in `build/`.

```mermaid
flowchart LR
  page["Repository page<br/>content.js (Shadow DOM sidebar)"] -- "runtime.sendMessage" --> worker["Service worker<br/>background.js (broker)"]
  settings["Settings<br/>options.html + options.js"] -- "runtime.sendMessage" --> worker
  worker -- "fetch (token, no cookies)" --> api["GitHub / GitLab API<br/>of the page's host"]
  worker <--> storage[("chrome.storage<br/>local · session · sync")]
```

| Context | Entry | Responsibility |
| --- | --- | --- |
| Service worker | `src/background/index.js` | Trusted broker: accounts and tokens, API requests, caches, Viewed marks, bookmarks, preferences, Sync, OAuth. |
| Content script | `src/content/index.js` | Sidebar, full-file viewer and View full buttons on GitHub/GitLab pages. Holds no tokens. |
| Settings | `src/options/index.js` | Appearance, navigation, Sync and account management. Requests optional permissions. |

`src/shared/` contains side-effect-free modules used by all three: preferences and shortcuts, routes and URLs, the tree model, full-file diff validation and the original icons.

## Messages

Pages and Settings send `{type, context?, …}` to the worker and receive `{ok: true, value}` or `{ok: false, error, status?}`. The broker redacts errors, includes an HTTP status (400–599) when available, and validates every message against its sender.

| Type | Sender | Purpose |
| --- | --- | --- |
| `STATE` | page, Settings | Public state: preferences, accounts without tokens, hosts, account selections, bookmarks; Sync status for Settings. |
| `PREFERENCES` | page, Settings | Save preferences. Pages may not change the default pin state. |
| `WINDOW_PIN` | page | Pin the sidebar in the sender's window and notify that window's tabs. |
| `BOOKMARK` | page | Add or remove a bookmark on an enabled host. |
| `SELECT_ACCOUNT` | page (own host), Settings | Choose the account for a host, or `auto`. |
| `OPTIONS` | page, Settings | Open Settings. |
| `ADD_ACCOUNT`, `REMOVE_ACCOUNT` | Settings | Connect a PAT after verifying it, or remove an account. |
| `SYNC_SETTINGS` | Settings | Enable, disable or re-run browser Sync. |
| `OAUTH_*` | Settings | OAuth availability, GitHub device flow, GitLab PKCE sign-in. |
| `INIT`, `TREE`, `BRANCHES`, `REFS`, `PULLS`, `DIFF`, `FILE`, `VIEWED`, `REFRESH` | page (own host) | Repository data for the page's validated context. |

Repository requests are dispatched to `providers/github.js` or `providers/gitlab.js` by the configured provider of the host. A page can only request data from its own origin, and only from enabled hosts.

## Service worker

| Module | Role |
| --- | --- |
| `index.js` | Message router, sender checks, error redaction, lifecycle listeners. |
| `storage.js` | Trusted local storage (`TRUSTED_CONTEXTS`), serialized writes, window pins (session storage), local Viewed marks. |
| `cache.js` | Memory cache (80 entries / 12 MiB) with request deduplication; persisted tree cache (48 entries / 4 MiB / 24 h). Clears use generations so stale replies are never cached. |
| `http.js` | Streaming body limits and list budgets (10,000 items / 32 MiB). |
| `client.js` | Host-bound API client: token header, `credentials: 'omit'`, `redirect: 'error'`, 25 s timeout, pagination, GraphQL, OAuth refresh. |
| `hosts.js`, `validate.js` | Enabled hosts, context validation, account selection, identifier validation. |
| `accounts.js` | Public state, account verification and removal, content scripts for custom hosts. |
| `sync.js` | Opt-in Sync snapshot of whitelisted preferences and bookmarks. |
| `oauth/` | Public client IDs and the device/PKCE/refresh flows. |
| `providers/` | GitHub REST/GraphQL and GitLab REST adapters. |

### Stored data

| Area | Key | Contents |
| --- | --- | --- |
| local | `preferences`, `accounts`, `selectedAccounts`, `bookmarks`, `localViewed` | Read through `readStore`; written through `writeStore`. Accounts include tokens. |
| local | `treeCache` | Persisted trees by account, host, repository and revision. |
| local | `syncSettings` | This device's Sync state. |
| session | `windowPins`, `oauthDevice` | Pins chosen with the window pin button (other windows follow the default); pending GitHub device authorization. |
| sync | `codetreeSyncSnapshot` | Only when Sync is enabled: preferences and bookmark URLs/titles/dates. |

### Repository comparisons

A `compare` route carries bounded `baseRef`/`headRef` values for the same host and repository. `REFS` lists branch and tag identities through the bounded client. `DIFF` resolves selected refs to full SHAs, compares immutable revisions and returns `comparison: {baseSHA, headSHA}` for pinned native links. GitHub supplies its merge-base identity. GitLab resolves the ancestor before comparing its exact SHA to Head. Identical refs are resolved once. GitHub's 300-file cap is disclosed, GitLab timeout results are rejected and patch validation gates full-file rendering.

## Content script

`app.js` composes the sidebar from feature factories. Each factory `createX(app)` receives the shared `app` object and returns its functions, which are merged into `app`; features call each other through `app` only at run time.

| Module | Role |
| --- | --- |
| `state.js` | Mutable state and request generations (`epoch`, `filesGeneration`, `viewGeneration`, `refreshGeneration`, `branchGeneration`). |
| `reactive.js`, `reactive-dom.js` | Dependency-free signals, lazy memos, synchronous render/effect queues and owners; owned listeners, shared animation frames and debounced values. |
| `page.js`, `dom.js` | Page context, theme and wording; DOM helpers using `textContent` only. |
| `navigation.js` | Page loads, header, tabs, Refresh. |
| `sidebar/view.js`, `layout.js`, `render.js` | Shadow DOM elements, placement and page padding, tab rendering. |
| `sidebar/files.js`, `tree.js` | Tree loading and lazy folders; virtualized rows, keyboard navigation, Viewed marks. |
| `viewed.js`, `viewer/file-review.js` | Revision-bound Viewed publication for the tree and PR/MR Viewed-and-next controls in View full. |
| `sidebar/file-icons.js` | file-icons rule matching and glyph rendering. |
| `sidebar/compare.js` | Owned Base/Head branch/tag picker and navigation to native comparison routes. |
| `sidebar/branches.js`, `pulls.js`, `bookmarks.js` | Branch popover, request list and filters, bookmarks. |
| `viewer/` | Full-file diff and comments dialog; lexical highlighting. |
| `viewer/file-content.js` | Bounded, virtualized diff rendering. |
| `viewer/file-history.js` | Bounded in-memory Back/Forward model and toolbar controls for View full. |
| `shared/symbols.js`, `viewer/file-outline.js` | Bounded lexical declarations and owned source-revision Outline navigation. |
| `quick-open.js` | File palette over loaded entries, with memory-only query and recents, native source links and View full symbol navigation. |
| `native/header-buttons.js` | View full buttons in native diff headers. |

Every asynchronous reply is applied only if the generations captured at its start still match, so navigation, Refresh, tab or filter changes cannot be overwritten by an older reply. The race regressions in `tests/` exercise these rules through the factories.

Tree and Quick Open file actions share native file and diff navigation for Code, PR, MR and commit pages. On comparison pages, ordinary changed-file actions open View full and modified clicks open the pinned native comparison. Changing branches from a file, blame or raw page uses the path resolved by the broker.

`file-content.js` projects validated unified diff rows into paired Old/New rows from the loaded revisions and highlight ranges. Both split panes virtualize the same row range and synchronize scrolling. The page-local `diffLayout` signal updates View full, and viewport adapters translate positions to and from unified row coordinates.

`viewer/file-history.js` holds the in-memory Back/Forward model and toolbar controls. View full keeps up to 50 entries for the dialog lifetime, keyed by the exact base and head SHAs. `file-content.js` routes Outline, symbol and source-line jumps through `jump(row)` and reports their departure positions via `shell.onNavigate`. Dialog traversal commits a history entry when its restore succeeds and its request is still current.

`viewer/file-search.js` owns the current file's find controls and capture-phase keyboard listener. It scans the complete validated row list with escaped Unicode literal matching, retaining at most 10,000 source-offset ranges. Match case drops the `i` flag; Whole word wraps the literal in lookarounds over `[\p{L}\p{M}\p{Nd}\p{Pc}]` adjacent code points. In diffs, the revision scope restricts eligible rows to those with a `newLine` or `oldLine`; Both keeps every row once. Options and scope are per-instance, unpersisted state; changing them invalidates the generation and rescans loaded rows immediately. Enter flushes a pending debounce and applies its direction to the published result. Debounced scans yield between chunks and reject replies after query changes or disposal. Ranges are keyed by the original row objects, so split context is counted once and painted in both panes. `file-content.js` splits syntax text nodes at match boundaries and translates result navigation through the existing unified-coordinate viewport adapter. Queries and match metadata stay in the owned viewer, with no broker, storage or Sync changes.

`viewer/file-line.js` validates one-based input against the complete rows and maps New or Old line numbers to unified rows before the renderer projects them into either layout. Ctrl/Cmd+F selects literal search in the shared input. Ctrl/Cmd+G selects line mode and prefills `:`. The prefix is parsed in line mode, so a text query such as `:223` stays literal. Switching back restores the previous search query. Revealing a line uses the viewer's viewport and history.

`viewer/file-selection.js` owns one source revision and anchored line range per rendered file. Delegated line-number interactions update that range, while `file-content.js` paints only the matching visible rows and keeps the selection through layout projection. The footer actions copy either the selected revision's complete source text or a native permalink built by `shared/line-links.js` from its exact commit and source path. GitLab fork metadata supplies the authoritative source project namespace when available; unresolved namespaces disable permalink copying. Clipboard completion feedback is bound to the current selection and viewer lifetime. Selection adds no storage fields, Sync data, shortcuts or clipboard permissions, and is discarded with the file's owner.

`quick-open.js` owns a separate dialog in the sidebar's Shadow DOM. Its bounded result list fuzzy-matches loaded ordinary files. Keyboard selection stays in the combobox while `aria-activedescendant` identifies the selected option. Successful file opens feed recents in page memory. Route, file-mode and account changes invalidate the query, recents and stale replies. The `path:line` suffix builds a native source permalink from the exact revision and path. In diffs it uses New, or Old for a removed file.

`shared/symbols.js` extracts common JS/TS and Dart declarations from loaded source using an original bounded lexer. Comments and literal text do not become declarations. Analysis yields and checks the render's liveness, exposing cancellation and limit flags instead of claiming truncated results are complete. Bounds are 1,000,000 UTF-16 source units, 100,000 lines, 120,000 lexical tokens and 2,000 symbols. `file-content.js` analyzes each exact source revision only for its owned render; `viewer/file-outline.js` maps the chosen Old/New source line to validated unified rows before viewport projection. Outline renders a small virtual window and retains focus inside its list while replacing virtual rows.

View full exposes its current symbol model through `getViewerSymbols()`. The model binds declarations, the source path and revision, and navigation to the live dialog. Quick Open's `@` mode uses this model over loaded source, and symbol permalinks point to the exact revision and path.

`viewer/file-changes.js` groups contiguous non-context rows into change blocks once per diff render. Its buttons navigate cyclically through unified source boundaries. `file-content.js` maps them to the active layout and reveals virtualized rows from the loaded diff. The counter follows the viewport, retaining a selected block while visible even when scrolling clamps at the file end. Scroll updates find nearby block boundaries by binary search.

View fields in `state.js` are signal-backed accessors, so factories keep the `state.x = value` syntax. `expanded` is replaced with a new Set and compared by contents. Generations, tree entries, the tree model and keyboard focus stay plain fields. `updateTree()` invalidates one tree derivation after structural changes; expansion and the debounced search invalidate it directly. Multi-field updates use `batch`. Files status is stored once; the visible `loading`/`error` accessors choose between Files and list status without copying on tab switches.

The app root owns sidebar bindings and global listeners. Each navigation disposes its page root, closes its viewer and branch popover, removes native buttons and clears pending folder requests. Page liveness checks complement request generations. Each viewer shell owns its scroll listener and frames, and releases them on close or replacement. `catchError` on the app root reports computation errors as a toast; feature actions run untracked. Settings uses the same primitives with separate preference, account, OAuth and Sync bindings and listens for stored preference changes.

Render effects update tab chrome, persistent toolbar controls, the active body, notices, header and layout independently. Hidden tabs do not subscribe to their data. All tab counts respect search; request and bookmark counts share their matching lists with the body through lazy memos. Tree rows remain imperative and virtualized; one binding schedules the viewport through the shared frame queue. Provider-driven theme reads and native-header insertion also stay imperative. Identical page-style text is not rewritten.

## Build and package

1. `npm run build` runs `scripts/build.mjs`: esbuild bundles the three entry points (`format: iife`, `target: chrome140`, unminified) and copies the manifest, Settings page, icons and file-icons fonts into `build/`. Chrome 140 is required for trusted-only local and Sync storage access. `scripts/styles.mjs` compiles SCSS with Sass: sidebar and Settings CSS are written to `build/`, while native-control CSS is embedded in the content bundle. Provider palettes keep runtime CSS variables for live site theme changes.
2. During bundling, `scripts/file-icons.mjs` generates `virtual:file-icons` from `vendor/file-icons/`: rules, glyph metrics and theme colours evaluated from Atom's Less sources.
3. `scripts/package.py` packages `build/` with `PRIVACY.md`, `THIRD_PARTY_NOTICES.md` and `LICENSE` into a reproducible `dist/codetree-<version>.zip`.
4. `scripts/check.mjs` validates the manifest and assets against a fresh bundle, plus repository consistency.

See [Checks and releases](RELEASING.md) for CI and publication.

## Tests

`npm test` runs Node.js regressions without a browser:

- `compare.test.mjs`: branch/tag identity and native routes, immutable merge-base comparisons, limits and errors, picker disposal and retry, and compare-tree and dialog navigation through production factories and adapters.
- `core.test.mjs`: full-file diff validation.
- `split-diff.test.mjs`: View full layout controls, aligned old/new rows, synchronized/clamped scrolling, source-line positions, font/viewport changes and disposal through the production viewer with synthetic geometry.
- `navigation-history.test.mjs`: history model bounds and deduplication, View full Back/Forward across files and source jumps, Old/New positions across layouts, and failed or stale navigation.
- `viewer-search-options.test.mjs`: Match case and Whole word Unicode boundaries and UTF-16 offsets, rescanning and cancellation, Enter flushing, and revision-scope counts, reveal and empty revisions in both layouts.
- `viewer-search.test.mjs`: the shared Find/Go to line field, literal colon queries, Old/New source-line mapping in both layouts, invalid/empty revision feedback, keyboard guards and stale-scan/disposal checks through the production viewer. Search coverage includes Unicode ranges across syntax tokens, complete virtualized-file navigation and result limits.
- `viewer-selection.test.mjs`: source-side range selection, blank/tabbed source copying, virtualized ranges in both layouts, renamed/fork revision links, clipboard failure/retry and write serialization, plus footer/focus order and stale-view disposal through the production viewer.
- `line-links.test.mjs`: exact-SHA, custom-host GitHub/GitLab line URLs, encoded and Markdown paths, rejected ambiguous sources/ranges, and GitLab same-project/fork namespace metadata through the provider adapter with controlled API replies.
- `quick-open.test.mjs`: path/line and `@` parsing, deterministic fuzzy ranking, loaded-file deduplication/result bounds and scoped recents, keyboard/editor/IME guards, immediate-Enter cancellation, actual View full priority, exact modified-click source links, refresh/reopen races, persistent error/retry and disposal through the production palette factory. Symbol coverage checks captured source models, unavailable/partial states, Old/New links, no-refetch modal navigation in both layouts and stale model rejection.
- `symbols.test.mjs`: common JS/TS/Dart declarations, source-line accuracy, literal/comment exclusions, malformed input, bounds and cancellation through the shared extractor.
- `viewer-outline.test.mjs`: owned Outline controls and source-side navigation through the production viewers, with synthetic DOM, source revisions and viewport geometry.
- `viewer-changes.test.mjs`: change-block counts, cyclic navigation, virtual row reveal, manual scrolling, split projection, clamped positions and owned controls through the production View full dialog.
- `viewer-review.test.mjs`: Viewed-and-next acknowledgement ordering, listed-file traversal, completion, retries and stale-view disposal through View full in both layouts and provider modes.
- `native-file-navigation.test.mjs`: GitHub and GitLab file and changed-file navigation, exact-revision Quick Open links and separate View full behavior.
- `hosts.test.mjs`: request contexts built like the content script's, and rejected branch/path segments.
- `hide-rules.test.mjs`: regex and wildcard URL exclusions, validation, persisted rules, URL query/fragment boundaries and code-only scope.
- `viewed.test.mjs`: Viewed marks through the bundled service worker in a VM with mocked APIs.
- `window-pins.test.mjs`: the default pin edited by Settings and per-window pins chosen with the pin button, through the bundled service worker.
- `content-races.test.mjs`, `navigation-races.test.mjs`: request generations through the content factories with controlled reply order.
- `reactive.test.mjs`, `reactive-dom.test.mjs`: dependency graphs, lazy equality cutoffs, render/effect ordering, owners, error draining and listener/frame/timer cleanup.
- `sidebar-reactive.test.mjs`: persistent control focus, searched counts, background Files status, header updates, atomic diff rows, account rollback and keyboard tab stops through the content factories with synthetic DOM/RPC fixtures.
- `options-reactive.test.mjs`: stored and normalized preferences, unsaved form preservation (including edits of fields that another save did not change), Sync errors and OAuth timer cleanup through the bundled Settings entry point with synthetic browser events.
- `release.test.mjs`: release and store workflow behavior.

Browser behavior, authenticated APIs and store publication need the manual checks in [Contributing](../CONTRIBUTING.md) and [Verification](VERIFICATION.md).
