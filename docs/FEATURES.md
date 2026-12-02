# Features

The same Codetree sidebar serves both providers. This table describes the implementation rather than promising identical behavior across server editions.

| Capability | GitHub | GitLab |
| --- | --- | --- |
| Repository tree | Recursive tree, folder fallback if truncated | Paginated folder loading; nested namespaces |
| File/folder search | Loaded files; optional full folder loading | Loaded files; optional full folder loading |
| Branch selection | Branch list, slash-containing names, default branch | Branch list, slash-containing names, default branch |
| Changed-file tree | PRs and commits | MRs and commits |
| File/folder statistics | API additions/deletions | Counts from available diff hunks; omitted patches cannot contribute complete counts |
| Inline comments | PR/commit comments | MR discussion notes/replies and commit comments; API access may require a token |
| Viewed marks | Native GraphQL when available, explicit local fallback; folder indicators | Local, scoped to project/request/head/account; folder indicators |
| Whole-file preview | Merge-base/head or first parent/commit | Merge-base/head or first parent/commit; source and target project IDs for forks |
| Native View full button | Current React headers and legacy file headers | RapidDiffs headers and legacy file headers |
| Open request list | REST; GraphQL with account | Paginated merge-request list |
| Requested from me | Personal reviewer requests | Current account's unreviewed/review-started/unapproved reviewer state |
| Reviewed by me | Submitted review history, including dismissed reviews | Completed reviewer state or current approval by the account |
| Changes requested | Aggregate decision or latest individual decisions | Requested-changes reviewer state / supported server decision |
| Approved | Aggregate decision or latest individual decisions | Actual approvals or approved reviewer states; not a guarantee that merge requirements are satisfied |
| No reviews | No submitted, non-dismissed review | No completed reviewer state/current approval; withdrawn historical reviews may not be represented |
| Multiple accounts | PATs per host, automatic/manual selection | PATs per host, automatic/manual selection |
| Custom server | GitHub Enterprise Server over HTTPS | Self-managed GitLab over HTTPS |

Both providers require a token for review-state filters. GitLab reviewer/approvals APIs and states depend on server version, edition and permissions. Failures remain visible; an unsupported filter is not silently returned as an empty list.

## Compare branches and tags

The comparison button next to the branch switcher opens **Base** and **Head** selectors with separate Branches and Tags groups. Equal branch/tag names retain their full ref namespaces. Choosing **Compare** opens the provider's native comparison page; it creates no PR/MR. Native same-repository three-dot comparison URLs are supported too.

The sidebar lists changes in Head since its common ancestor with Base, matching the native merge-base comparison. The broker resolves both selections to full commit SHAs before loading changes. The full-file viewer reads the exact ancestor and Head revisions, including previous names on renames. Identical refs resolve once. Click a changed file or its full-diff action to open the separate View full dialog with Unified/Side-by-side, search and source navigation. Viewed marks apply on PR/MR pages. Ctrl/Cmd-click opens the pinned native comparison in another browser tab.

Both providers use the current host/account and existing request/body/file limits. The picker is bounded to 10,000 combined branches/tags. GitHub returns at most 300 comparison files; reaching that boundary displays a potentially incomplete-list warning. GitLab server limits are disclosed; a timed-out comparison is rejected rather than displayed as complete, and omitted patches retain the existing unavailable-preview behavior. Empty comparisons show **No changes**. Refresh resolves refs again through the existing cache invalidation. Selection/results are not persisted or synced, and no permission or dependency is added. Cross-repository/fork comparisons and native direct/two-dot comparisons are outside this workflow.

## Full-file review

The native button is inserted into a changed file's header. A rerendered header gets one button; a route change clears the old bindings. The sidebar can stay closed. Headers with a native file path receive the button even when API access fails; clicking offers account connection/retry guidance. Website sign-in and extension API authentication are separate. Text previews include all unchanged context, additions and removals, old/new line numbers and previous/next file navigation.

The **Unified / Side-by-side** switch in **View full** defaults to Unified on page reload. Side-by-side shows the old revision on the left and the new revision on the right, with aligned change blocks, empty gaps for unmatched additions and removals, and synchronized scrolling. Switching reuses the loaded revisions and preserves the top source line.

**Ctrl/Cmd+F** or the search button opens case-insensitive literal search in View full. **Match case** (`Aa`) and **Whole word** (`ab`) start off. Whole word accepts a match only when the characters next to it are outside the Unicode letter, combining mark, decimal digit and connector punctuation categories. Astral characters count as single code points. **Both / New / Old** selects the revision scope. New searches added and context lines, Old searches removed and context lines, and Both counts shared context once. Empty revisions are identified explicitly. Changing an option or scope rescans the loaded rows and keeps the query and focus. Enter right after typing runs the latest query before the debounce ends. Enter/Shift+Enter and previous/next buttons wrap through matches and reveal off-screen source rows. Search survives switching layouts. Closing search hides highlights and retains the query for the current file. Native input fields keep browser/editor find behavior. Search lists up to 10,000 matches with an explicit `+` count when more exist.

**Ctrl/Cmd+G** switches the same input to source-line mode and prefills `:`. Append `223` and press Enter to reveal line 223 from New (the default) or Old, including deleted lines. Escape closes the field without moving. The mode is labeled **Line**. Invalid numbers show the valid range, and empty revisions are identified explicitly. Ctrl/Cmd+F restores text-search mode and its previous query. In text-search mode, `:223` remains literal search text.

Click a line number to select a line, or Shift-click to extend from the first selected line. A range belongs to Old or New, so selecting the other revision starts a new range. Selected source rows stay highlighted through scrolling and layout changes. View full clears the selection when the file or dialog is replaced.

A selected range exposes **Copy permalink**, **Copy code** and **Clear selection** in the footer, leaving the upper toolbar unchanged. Permalinks target the exact commit, source repository and path, including old names on renames and fork revisions. GitHub Markdown files open in their plain source view so line anchors work. If an exact source repository is unavailable, permalink copying stays disabled instead of using the page's repository. Copy code reads the complete selected source range, including virtualized lines, with no line numbers, diff signs or text from the opposite revision. Clipboard success/failure is reported next to the actions; a failed write keeps the selection for retry. Copying runs only after a user action and adds no clipboard permission. Selection stays in viewer memory, outside session metadata and Sync, and adds no shortcuts.

The **Changes** group provides previous/next change-block buttons and a counter in **View full**. A block is a contiguous run of additions and removals. Navigation wraps and reveals virtualized rows using the loaded revisions. The counter follows scrolling and retains the selected block while visible, including when the last block cannot reach the top of the viewport. Before the first block enters view it shows `0 / N`. Diffs with no changed lines show `0 / 0` and disabled arrows.

An unchanged rename loads the previous path at the base revision and the new path at the head revision. Added/deleted files use an empty opposite revision. Known binary extensions have disabled native buttons; encoding, binary content and size checks also run in the broker.

Changed text must have a complete patch that matches both source revisions. Missing/truncated or incompatible patches show an error with a native diff link. There is no fallback that presents an incomplete file diff as complete.

The viewer does not submit reviews/comments or replace the provider's review editor. Use native pages for review conversations, approvals and merges.

## Navigation history

**Back / Forward** in View full records explicit file changes within the dialog, **Ctrl/Cmd+G** line jumps, Outline jumps and Quick Open `@name` jumps. Each step stores the revision pair, path and canonical row position, so both layouts restore the same exact Old or New row.

View full keeps one history per dialog lifetime, keyed by the exact diff revisions. The history pointer moves after the target renders and only while the request is current. A failed file load keeps the current step and offers Retry. A new jump after Back discards the forward steps, and identical consecutive points are merged. History keeps up to 50 points in page memory.

## Quick Open

**Ctrl/Cmd+P** opens a separate file palette with fuzzy matching over names and full paths in the current loaded file set. It includes ordinary files, excludes folders/submodules and exposes the loaded-only scope when lazy folders remain. Searching does not fetch or expand missing tree entries. With no query, it lists recent successfully opened files from the current scope. Query and recents are memory-only and reset on route, file mode or account changes; they add no stored metadata, Sync data or permissions.

Use **Up/Down** to select a result, **Home/End** for the first/last result, **Enter** to open the result and **Escape** to close the palette. Enter follows the same navigation as a tree click, including the separate View full dialog for changed files in a branch or tag comparison. Ctrl/Cmd-click opens the native destination in another browser tab. A query such as `src/main.js:120` opens an exact-revision source link at the one-based line. The selected file's New revision is used in diffs, or Old for removed files. Native editors retain their shortcuts.

Quick Open searches file paths. In View full, **Ctrl/Cmd+F** searches literal text, including colons, and **Ctrl/Cmd+G** jumps to a source line within the diff.

## Symbols and Outline

**Outline** lists recognized declarations from the currently loaded JavaScript, TypeScript or Dart source in View full. Selecting a symbol reveals its one-based source line. Changing layout reuses the analysis and preserves the source position. **New / Old** selects the revision, including old names on renamed files and the remaining revision of added or removed files.

With a diff open in View full, type **`@`** in Quick Open to list its symbols or **`@render`** to fuzzy-match names and containers. Results show declaration kind and source line and identify the active file and revision. Enter jumps within View full. Ctrl/Cmd-click opens an exact-revision permalink.

This is local lexical analysis of already-loaded text, not a language server or repository-wide symbol index. Complex syntax can be omitted. Unsupported extensions, no recognized declarations and partial results have explicit states. Analysis is bounded and cancellable; symbol data is discarded with its viewer and never added to metadata, Sync or broker requests.

## Shared appearance and navigation

- Left/right sidebar, pinning per browser window, hover opening, resizing and labeled collapsed edge tab. The Appearance default is applied when a window first opens Codetree; the pin button updates repository tabs in that window. Session pin states reset on extension/browser restart.
- Click a file row to open its native file or diff page. Ctrl/Cmd-click opens the native destination in a new browser tab. Clicking a changed file in a branch or tag comparison opens **View full**.
- The Files search has an optional `.*` regular-expression mode over full repository paths, without case sensitivity. Enter a pattern without delimiters or flags, such as `\.(dart|swift)$` or `^src/`. Invalid patterns show an error and no results. Search covers loaded entries, combines with Only unviewed and leaves review progress unfiltered. The mode resets on navigation or tab changes and is not stored or synced.
- Switching branches preserves the resolved file path from file, blame and raw pages. From other pages, the branch switcher opens the selected branch root. Branch names can contain slashes.
- In changed-file trees, a folder has a Viewed indicator when all listed descendant files are Viewed, including files hidden by search or collapsed folders. The indicator follows the provider's Viewed mode and updates after a successful file-mark change; it does not mark files in bulk.
- When Viewed marks are available, changed-file trees offer **Only unviewed** alongside a `viewed/total` review count. The filter combines with path search and preserves folder expansion, hiding viewed files and folders without unviewed descendants. Progress counts every listed changed file, independent of search, filtering and collapsed folders; existing API-limit warnings still apply. Confirmed file-mark writes update both immediately; failed or stale writes do not. The filter resets on page navigation and is not stored or synced.
- File and folder icons from [file-icons/atom](https://github.com/file-icons/atom), matched by the same path and name rules: Color uses its theme-specific colours, Monochrome the muted text colour, and Minimal the original simple icons. Files without a rule use the original icons.
- System monospace and locally installed named code fonts, with configurable size.
- Configurable toggle/search shortcuts, up to eight comma-separated alternatives per action; blank disables the action. Ctrl/Cmd/Alt/Shift/Mod, single keys and named navigation/function keys are supported. Typing, composition, AltGraph and key repeats do not trigger them; browser-reserved combinations may take priority. Arrow-key tree navigation remains available.
- All-repository or code/review page scope and up to 64 full-URL exclusions. Patterns use a literal URL with * wildcards. Hidden pages do not load the sidebar or insert View full controls.
- Folder-name click can expand/collapse a folder or just focus its row; its disclosure button and keyboard navigation always work.
- Persistent revision/account/host-scoped tree cache, capped at 48 entries/4 MiB/24 hours. Refresh and account changes clear it; storage quota failure falls back to uncached persistence. File text/comments remain in bounded worker memory only.
- Original lexical syntax colors for JavaScript/TypeScript, Dart, Go, Rust, Python, Ruby, PHP, Java, Kotlin, Swift, C/C++, C#, shell, SQL, CSS, JSON, YAML, TOML, HTML/XML and Markdown. Each revision has independent multiline string/comment state. Tokenization yields in chunks, supports cancellation and falls back to complete plain text past 200,000 tokens per revision. Embedded-language/semantic parsing is not implemented.
- Local bookmarks for repository-host pages, without a product-imposed count limit; browser storage limits still apply.

## Current boundaries

GitHub device flow and GitLab PKCE are enabled with registered public client IDs; actual account sign-in and refresh remain pending live verification. GitLab callbacks cover the published Chrome extension and the maintainer's current development build; other unpacked IDs require an additional registered callback. See [OAuth setup](OAUTH.md). Optional browser Sync covers preferences and bookmarks within one browser ecosystem. Cross-browser sync and GitLab native Viewed synchronization are absent. Named fonts are not downloaded. The lexical highlighter does not claim full grammar parity. These boundaries are also listed in README.

## Feature coverage

Reviewed on 2026-10-02. Codetree is a working beta covering ten common repository-sidebar capability groups with an independent implementation. The table separates implemented behavior from verified environments.

| Capability group | Codetree status |
| --- | --- |
| PR/commit changed-file tree | Implemented with statistics, comments and Viewed marks. Public GitHub comments and local Viewed are verified; authenticated GitHub writes and GitLab discussions remain pending. |
| Full-file diffs | Verified on real GitHub/GitLab pages, including a closed sidebar and collapsed native file. Text limits and unavailable-preview states are documented. |
| Request list and review filters | Lists are verified on public pages. Five review filters are implemented and fixture-tested; real authenticated filtering remains pending. |
| Branch selection | Branch menus/search and branch-root navigation are implemented; public branch loading is verified. |
| Code font settings | Font/size settings are implemented and fixture-tested. Named fonts require local installation. |
| File icon themes | file-icons/atom icons in Color and Monochrome, plus the original Minimal style; verified on live GitHub and GitLab repositories. |
| Unlimited bookmarks | Local repository/file/issue/request bookmarks are implemented, without a product count limit; browser storage limits apply. |
| Sidebar docking | Left/right docking, pinning, hover opening and resizing are implemented and fixture-tested. |
| Multiple accounts | PAT accounts and automatic/manual selection are implemented; real multi-account verification remains pending. |
| GitHub Enterprise | HTTPS custom-host support is implemented; a live Enterprise Server has not been verified. |

Configurable shortcuts, pinning per browser window, page-display/hide patterns, folder click preferences and a persistent tree cache are also implemented. Hide rules accept existing `*` wildcards and `regex:`-prefixed JavaScript expressions without delimiters or flags; both match the full URL without its fragment, case-sensitively. Invalid expressions are rejected before saving, and malformed stored expressions are ignored during navigation. The existing limits (64 non-empty rules, 16,384 characters) and optional browser Sync apply to both rule types. OAuth is configured for both providers; live account verification remains pending. GitLab repository/MR support is an additional provider implementation, with the differences above.
