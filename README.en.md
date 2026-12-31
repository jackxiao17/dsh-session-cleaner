# dsh-session-cleaner

**[简体中文](README.md) | English**

A DSH (DeepSeek Harness) desktop plugin that puts a **"DSH Session Cleaner"** into the app: every session's `···` menu gets a red **Delete** item (currently before "Archive") that moves the session into a recycle bin, and the sidebar footer gets a **Session Recycle Bin** entry with search, restore and permanent deletion.

Version 0.8.9 is the next release after GitHub's 0.8.8 and consolidates the DSH `0.4.0-rc.2` adaptation, official menus/theme and deletion reservations, active-session force deletion, recycle-bin experience and data-safety fixes. The recycle-bin entry uses a trash-can icon and does not steal focus into the search field on open; the search and filter/sort areas are grouped, fixed-width selects keep the direction button from wrapping, and long workspace paths are middle-elided with the full path on hover. The conversation log shows “You / Assistant” labels while keeping blue user text and green assistant text. `engines.dsh` declares only the lower bound `>=0.4.0-rc.2` with no upper bound; 0.8.8 remains the last release supporting DSH 0.2/0.3.

## Screenshots

![A red Delete item added to the session ··· menu](assets/menu-delete.jpg)

A red **Delete** appears in the session `···` menu (currently before "Archive").

![Session recycle bin panel: title and full-text search, workspace filter, sorting, restore and permanent delete](assets/recycle-bin.jpg)

The **session recycle bin**: title/full-text search, workspace filter, sorting, restore and permanent delete.

![Chat log viewer: per-turn questions and assistant replies](assets/chat-log.jpg)

**View chat log**: per-turn questions and assistant replies, rendered as Markdown, with long replies elided in the middle.

These images are declared by `screenshots.json` in the repository root (plugin marketplaces use it for their detail pages); the paths are relative to that file and point at images inside this repository.

## Download

Grab the latest archive from the [Releases page](https://github.com/jackxiao17/dsh-session-cleaner/releases/latest) and unpack it to get a `dsh-session-cleaner/` folder; `git clone` works too.

## Install

1. Copy the whole `dsh-session-cleaner/` folder into `~/.dsh/profiles/desktop/local/` (on Windows: `C:\Users\you\.dsh\profiles\desktop\local\dsh-session-cleaner\`)
2. Edit `~/.dsh/profiles/desktop/package.json`:
   - add `"dsh-session-cleaner": "file:./local/dsh-session-cleaner"` to `dependencies`
   - add `"dsh-session-cleaner"` to the `dsh.profile.bundles` array
3. Run DSH's bundled pnpm once in that directory:
   ```
   node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop
   ```
4. Restart DSH; the plugin shows up on DSH's plugin management page

## Compatibility

- **Version terminology:** `engines.dsh` is `>=0.4.0-rc.2`, a lower bound only with **no upper bound**. The **verification baseline** is the running local `0.4.0-rc.2`, checked item by item and aligned with that lower bound. Version 0.8.9 uses 0.4's official menu, theme and deletion-reservation APIs, so older 0.2/0.3 hosts do not load it; stay on 0.8.8 if you need those hosts.
- **Supported:** the default JSONL Session backend and default sessions root; projection caches use the default JSON storage layout. Subagent and `origin: side` session trees are handled together.
- **Fail-closed:** ordinary deletion asks for confirmation when a session is live. Force deletion returns `409` if an active job or terminal remains, or if no official disposal handle is available. SQLite, an unknown Session backend, or a custom sessions root is refused too.
- **Node.js:** `^24.22.3 || >=26.13.1`, matching the verified DSH baseline.
- **Verification status:** automated commands are listed below; real-machine platforms, coverage and results are recorded in the corresponding release notes.
- **Hosts below the lower bound do not load:** `engines.dsh` explicitly refuses hosts before DSH 0.4.0-rc.2, avoiding silent degradation or false success on an old host. There is no upper bound: 0.4.x and later hosts still load, with a fail-closed design on newer hosts. If the menu is absent or an action fails, upgrade the plugin first; recycle-bin data remains under `~/.dsh/dsh-session-cleaner/trash/`.

## Usage

1. Session `···` → **Delete**: a cold session moves straight into the recycle bin; the host-native toast offers a **View recycle bin** action.
2. Open/recently viewed sessions: ordinary deletion shows a second warning. After “Force delete” is confirmed, the plugin stops and closes the session through DSH's official handle before moving it to the bin. This may interrupt the current answer. Forked sessions are covered too. If no official handle was captured, the plugin asks you to fully restart DSH and retry; Agents registered directly through unsupported entry points do not support force deletion.
3. **Session recycle bin** (sidebar footer button):
   - Opening the bin does not autofocus the search field; Tab still enters at the search field, and Escape layering/focus return are unchanged
   - Search: the title filters live; tick “Content” to match your questions and the assistant's replies. The placeholder is shortened to “Search titles” in English and “搜索标题” in Chinese
   - Workspace filter and sorting by deletion time / title / size / turns (both directions); the search group shrinks while workspace, sort key and direction form a non-wrapping filter group so the direction button never wraps alone
   - The workspace select is fixed at 200px wide; long paths keep the drive and tail directory around a middle ellipsis and show the full path on hover, while the sort select is fixed at 118px
   - Restore one item directly, or select items and use **Restore selected / Delete selected forever** (with confirmation), or empty the whole bin; changing a filter clears the selection and bulk actions only touch visible checked rows
   - The sidebar footer keeps 0.8.8's raised action, centered label and 38px height, with a trash-can icon matching the plugin's delete menu and no count badge; list failures offer Retry, filter misses say “No matching sessions” with Clear filters, and an empty list is only called empty when it really is
4. **View chat log**: each session's “view chat log” opens the per-turn questions with the assistant's replies (Markdown rendered, long replies elided in the middle, body keywords still searchable). The body follows the borderless layout, shows “You / Assistant” labels, and uses blue user text and green assistant text. Turn headers are native buttons with `aria-expanded`; dialogs have a focus trap, Escape handling and focus return.
5. Restore: the directory moves back, the workspace accounting is re-attached **at its original slot**, the projection-cache row and pin/archive state come back, and schedules paused at delete time are re-enabled.
6. The bin keeps items for **30 days**: it is purged once at startup and then every **6 hours**; the panel shows the next purge time.

## What each step touches

| Where | Delete (to bin) | Restore | Permanent delete |
|---|---|---|---|
| `<dshHome>/sessions/<proj>/<id>/` | renamed into the bin (same-volume, atomic, never copied) | moved back | removed |
| `sessionPersistence.reserveDeletion()` | acquired for the root and every discovered descendant before the move; released in reverse order afterwards | — | — |
| Workspace accounting slot in `workspace.json` → the workspace's `sessionIds` | detached (the following session is recorded as an anchor) | re-attached **at its original position** | — |
| Global archive set `archivedSessionIds` | removed (whether it was archived is recorded) | restored as it was | — |
| Global pin set `pinnedSessionIds` | removed (its rank is recorded) | restored at its rank | — |
| Projection-cache row `storages/session_projcache/sessions/<id>.json` | removed through the host storage domain, snapshot kept verbatim | written back (file + host memory table) | re-checked, plus `<id>.json.bak.*` |
| Schedules bound to the session (`schedule` domain) | active tasks paused, history retained | tasks that were active at delete time are re-enabled | removed (active, paused and ended rows) |
| Its child sessions (`origin: subagent` / `side` + `parentSession` pointing at it) | moved into the bin item's `.children/`, each with its own snapshot | restored with it (directory / slot / cache row / pin / archive) | removed with it (cache row + schedules + emptied project dir) |
| `<dshHome>/sessions/<proj>/` project directory | — | recreated when needed | removed once empty |

## Known limits

- The 0.8.9 UI uses only DSH 0.4's official menu, theme hook and semantic tokens; the remaining private compatibility gaps (Cordis Proxy unwrapping, cache flush/table access and exact pin order) live in `lib/host-compat.js` and were re-checked on rc.2.
- The bin occupies disk space (the panel shows the total) and is capped by the 30-day retention.
- **Live sessions require confirmation:** ordinary deletion never tears down a live Agent directly. Force deletion requires an official `AgentHandle`, closes children before parents, then re-checks jobs and terminals. A missing handle, timeout or still-live registry refuses to move files. Force deletion is not transactional: if a post-close check fails, the session may already be closed but will not move to the recycle bin.
- **Subagent safety gate:** official catalogs and `drainDescendants` are used; a still-running catalog or nonzero capacity refuses deletion. Non-root subagents are not force-deleted directly, avoiding damage to siblings in the same tree.
- **Live sessions without an official handle:** the plugin captures the official `AgentHandle` returned by 0.4's `ctx.agents.create`, `resume` and `createFromData`, covering ordinary creation, resumption and Fork, and shares that capture by `AgentRegistry` identity in a process-global WeakMap that survives DSH HMR module re-evaluation and in-process plugin reloads. Agents registered directly by other plugins outside those entry points still have no handle and must be closed or DSH restarted before deletion; the first upgrade from a version before 0.8.9 cannot migrate handles out of the old instance's private closure and needs one full DSH restart. Ordinary cold-session deletion is unaffected.
- **Default JSONL + default sessions root only:** SQLite, an unknown backend or a custom sessions root returns `409` instead of creating a “successful” bin entry while the real log stays untouched. Custom storage routes are outside the supported scope.
- **Session ID scope:** recycle-bin and metadata files use the raw session id, so filesystem-safe ids such as standard `session-<uuid>` values are supported. Configured/imported ids containing Unicode, path separators or Windows-special characters are explicitly refused.
- **Concurrency boundary:** before a move the plugin acquires `reserveDeletion()` for the root and every discovered descendant, then captures, moves and rolls back while holding those locks. Any member already open or being written refuses the operation. External programs that bypass DSH persistence are outside that lock's protection.
- **Schedule reversibility:** active tasks are paused on delete and restored on restore. A one-shot task whose execution time has already passed may not recover its original timing semantics; the UI reports that explicitly. Permanent delete removes tasks for good.
- **Restore is not guaranteed to be byte-identical:** archived sessions still return to the archive; if the original anchor was deleted, the session returns to the top of the sidebar and the result says so. If the original workspace was deleted, files still return to their original directory and the restore succeeds as a degraded result with a warning instead of leaving a permanently stuck snapshot.
- **Blank sessions not yet written to disk:** a newly created pending JSONL session has no disk artifact. Deleting it returns `409 session-pending` and asks you to send one message so it materializes; it is no longer misreported as an unsupported backend and no files are moved.
- **Two log directories for the same id are refused:** paths are listed so one copy is not deleted while another survives behind a success result.
- **Crash safety:** the snapshot is written before the move; startup reconciles both halves and rolls incomplete moves back all-or-nothing. If a restore brought files home before metadata finished, startup resumes cache, workspace, pin/archive and schedule restoration from the snapshot instead of discarding it.
- **0.7.0 removed two HTTP endpoints nobody called:** `POST /delete` and `POST /status`. Deletion now has one path: move to the bin → delete forever.
- The implementation uses cross-platform `node:fs` / `node:path` APIs; real-machine platforms and results are recorded in the release notes.

## Uninstall / rollback

1. Remove the `dsh-session-cleaner` line from `dependencies` and from `dsh.profile.bundles` in `~/.dsh/profiles/desktop/package.json`
2. Run `pnpm install` in that directory (using DSH's bundled one: `node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop`)
3. Restart DSH. The local folder `~/.dsh/profiles/desktop/local/dsh-session-cleaner\` can be deleted entirely

Note: anything still in the recycle bin stays under `~/.dsh/dsh-session-cleaner/trash/` after uninstalling; with the plugin gone DSH no longer lists those sessions, so move them back by hand (`trash/items/<id>/` → `sessions/<proj>/<id>/`) if you need them.

## Development and syncing (when you iterate on the source)

This repository is the plugin's source. After changing code, DSH does **not** load the new version by itself: you must copy the whole plugin folder over **both** of these, then restart DSH:

1. `~/.dsh/profiles/desktop/local/dsh-session-cleaner\` (the install source; on Windows under `C:\Users\you\.dsh\profiles\desktop\local\`)
2. `~/.dsh/profiles/desktop/node_modules/dsh-session-cleaner\` (the directory DSH actually loads)

Key points:

- **Pure code changes need no `pnpm install`** — overwrite the files and restart DSH. Only the first install, or a change to `package.json` dependencies, needs another run: `node "%DSH_HOME%\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.cjs" install -C %DSH_HOME%\profiles\desktop`
- **Why both copies**: the same-named files in those two directories are hard links (one copy of the data on disk), but a copy method that deletes the old file first (what many tools' "safe save" does) breaks the link, leaving `local` new and `node_modules` old — DSH then keeps loading the old code. Overwriting both avoids this.
- **Bump the version in both places while iterating**: `version` in `package.json` and `buildId` in `lib/index.js`. The plugin logs `dsh-session-cleaner v<version>` at startup, so one look at the log after a restart tells you whether the new version really took effect (in 2026-10 a bumped `package.json` with a forgotten `buildId` left the log showing the old number — always change both).
- Once the change is verified, commit and push to this repository so GitHub matches what you run locally; keep the tag, the Release and the version inside the zip aligned too.

### One-command release script

`scripts/release.ps1` (Windows) and `scripts/release.macos.sh` (macOS) are maintainer tools; they do not take part in the plugin's runtime and are not packed into the release. `package.json`'s `files` includes `lib`, `cordis.patch.yml`, `icon.svg`, `locale`, `assets`, `screenshots.json` and both READMEs. Both scripts do these steps in order:

1. Verify that `package.json#version` and `lib/index.js#buildId` agree (it aborts otherwise, to prevent the "log shows the old version" problem again)
2. Build `dsh-session-cleaner-<version>.zip` and print its SHA256
3. Overwrite both directories under `~/.dsh/profiles/desktop/` (`local/` and `node_modules/`)
4. `git commit` → tag `v<version>` → push `main` and the tag
5. Update the repository About (from `package.json#about`, falling back to `description`; aborts if it exceeds GitHub's 350-character limit)
6. Create the Release (title always `dsh-session-cleaner v<version>`) and upload the zip

Windows (PowerShell):

```powershell
# Dry run first: shows the plan and builds the local zip, but changes no profile, Git state or remote
pwsh -NoProfile -File scripts/release.ps1 -DryRun

# Real release
pwsh -NoProfile -File scripts/release.ps1
```

macOS:

```bash
# Dry run first: shows the plan and builds the local zip, but changes no profile, Git state or remote
bash scripts/release.macos.sh --dry-run

# Real release
bash scripts/release.macos.sh
```

Windows flags: `-SkipGit`, `-SkipSync`, `-SkipAbout`, `-SkipRelease` skip individual steps; `-Proxy ''` disables the proxy (default `http://127.0.0.1:7890`); `-Token` or the `GH_TOKEN` environment variable supplies a token — otherwise the script tries the `git:https://github.com` credential in Windows Credential Manager (kept in a process environment variable only: never printed, never in shell history). If no token is found it skips About/Release and prints the manual upload hint.

macOS flags: `--dry-run`, `--skip-git`, `--skip-sync`, `--skip-about`, `--skip-release` skip individual steps; `--proxy URL` sets an HTTP(S) proxy for GitHub API calls (direct by default, following curl's environment proxy); `--dsh-home DIR` sets the DSH home (default `${DSH_HOME:-~/.dsh}`). Git pushes use the existing remote (SSH is enough); About/Release need a signed-in `gh`, or `GH_TOKEN`/`GITHUB_TOKEN`, or a GitHub HTTPS credential in macOS Keychain. With only an SSH key those two steps are skipped with manual instructions.

### Run the verification harness before releasing

From the repository root:

```powershell
npm test
```

Or run the maintainer scripts separately (they do not take part in the runtime and are not packed into the release):

```powershell
node scripts/verify-compat.mjs
node scripts/verify.mjs
node scripts/verify-safety.mjs
node scripts/verify-force-delete.mjs
node scripts/verify-deletion-lock.mjs
node scripts/verify-client-layout.mjs
node scripts/verify-client-behavior.mjs
```

`verify-compat.mjs` locks the lower-bound-only range starting at 0.4.0-rc.2 (no upper bound), the rc.2 baseline and official UI dependencies. `verify.mjs` covers core delete/restore/cache/locking/reconciliation/retention paths, workspace v3, official menu registration and reservation calls. `verify-safety.mjs` covers live sessions, backends, schedules, Fork force deletion, the `ctx.agents` handle path and interrupted-restore safety. `verify-force-delete.mjs` locks official-handle capture and forced teardown boundaries. `verify-deletion-lock.mjs` covers reservation order, rollback and release. `verify-client-layout.mjs` locks semantic tokens, contrast pairings, focus styles and footer hierarchy. `verify-client-behavior.mjs` locks filter selection, empty states, dialog behavior, per-row restore and permanent-delete feedback. Release only after all seven pass.

## Changelog

### 0.8.9 (DSH 0.4.0-rc.2 verification baseline: recycle bin, official deletion reservations and UI update)

- **DSH 0.4 official UI and deletion reservations:** session deletion is now a `ctx.contextMenus.register()` session contribution with a host-native toast (including View recycle bin), and its icon registers through `contextMenu.icon`. Theme branching uses official `useTheme` and every color consumes `--dsw-alias-*` tokens; the legacy menu slot and Client UI component dependency are gone. Before moving files, the plugin calls `sessionPersistence.reserveDeletion()` for the root and every descendant, holding the reservations across snapshot, schedule pause, move and rollback; a release failure never overwrites an already successful result.
- **Active-session force deletion fixed:** a side-effect-free live preflight preserves `forceAvailable`; after confirmation, official `AgentHandle.dispose()` closes children before parents, then the reservations are acquired and files move. Handle capture covers `ctx.agents.create` / `resume` / `createFromData` and is shared per `AgentRegistry` instance in a process-global WeakMap, so DSH HMR module re-evaluation and plugin reloads keep old handles officially disposable. The first upgrade from a version before 0.8.9 still needs one full DSH restart to recapture already-open sessions. A missing official handle, close timeout, still-live session or remaining background job refuses the file move.
- **List refresh, feedback and race fixes:** successful delete, restore and plugin reload call the public Sessions `refresh()` so no “Ungrouped” ghost remains; opening the recycle bin clears stale content hits and an obsolete workspace filter is corrected; batch restore attempts every row and summarizes all failures, and a fully failed batch still refreshes stale rows. The chat log uses a latest-wins token: Back, Escape or closing the panel invalidates old responses. Non-2xx HTTP responses are parsed first: structured 409 JSON (including `code` and `forceAvailable`) returns unchanged, while plain-text 401/403 failures still become readable errors.
- **Recycle-bin entry, toolbar and accessibility:** the sidebar footer keeps 0.8.8's raised surface, 38px height and centered layout, now with the same trash-can icon as the delete menu and no count badge; focused inputs/selects highlight only their own border. Opening the bin focuses the dialog container instead of `autoFocus`-ing the search field; Tab from the panel enters the search field, Escape closes the top modal and returns focus, and IME composition is protected. The search area shrinks while workspace, sort key and direction form a non-wrapping filter group; the workspace select is fixed at 200px, the sort select at 118px. Long paths keep the drive and tail directory around a middle ellipsis (at most 26 characters), with the full path on hover. Chinese placeholder becomes “搜索标题”; English becomes “Search titles / Content”, with the full explanation kept as its tooltip.
- **Conversation log and dialog styling:** the chat log shows “You / Assistant” labels (collapsed rows show “You:”), blue user text, green assistant text and no left rule; token mixes preserve WCAG AA contrast in rc.2's light/dark themes. Turn headers are native buttons with `aria-expanded` and the whole turn card remains clickable. Recycle-bin and confirm dialogs restore 0.8.8's neutral filled buttons, transparent red destructive actions, compact spacing and visible code surfaces; only the final Confirm/Force delete button stays solid danger (with theme foreground in dark mode for contrast).
- **Data safety and restore boundaries:** when a parent and only some children reached the bin, startup rollback runs in reverse workspace-index order (children before parent) and keeps the `prepared` snapshot if any member fails; `origin: side` sessions cascade with their parent like subagents (fork/rewind do not); reservations release in reverse order. Archived sessions resume schedules before re-archiving. If the original workspace was deleted, files still return home and restore succeeds as a degraded result with a warning, clearing the snapshot; a missing anchor no longer calls `insertSessionBefore` (which may detach the session first). A pending default-JSONL blank session returns `409 session-pending` and asks for one message; startup reconciles before retention purge; a post-commit schedule count failure no longer turns a committed trash into a 500; successful restore removes empty project directories.
- **Compatibility:** the running local DSH `0.4.0-rc.2` is the item-by-item verification baseline. `engines.dsh` is `>=0.4.0-rc.2` with a lower bound only and no upper bound; Node is `^24.22.3 || >=26.13.1`. Version 0.8.9 uses DSH 0.4's official menu, theme and deletion-reservation APIs, so older 0.2/0.3 hosts do not load it—stay on 0.8.8 for those. Higher hosts fail closed: worst case is degraded functionality or a refused operation, never silent data loss.
- **Verification:** 331 main checks, 68 safety checks, 15 force-delete checks, 6 deletion-lock checks and 52 client-layout checks pass, along with client behavior and compatibility. On live DSH 0.4.0-rc.2 the run verified recycle-bin open focus, Tab entering the search field, abbreviated long workspace paths with full tooltips, one-row toolbar geometry, visible chat-log role labels and the active-session force-delete confirmation.

### 0.8.8 (DSH 0.4.0-rc.1 verification baseline; fix force delete on the new host)

- **Fixed official-handle capture for DSH 0.4.0:** the new `AgentLoop` no longer exposes `createAgent` / `resume` / `createFromData`; `AgentHandle` is returned by `ctx.agents.create()` / `resume()` / `createFromData()`. The plugin now has an `AgentRegistry` capture path: on legacy hosts it keeps wrapping `AgentLoop` (unchanged behavior), and when it detects the 0.4.0 `AgentLoop` shape it wraps the three `ctx.agents` creation methods instead. Ordinary deletion of an open session again reports `forceAvailable`; after confirmation it still closes through the official `AgentHandle.dispose()` before moving the session to the recycle bin. Forks (`createFromData`) are covered too.
- **Workspace storage domain v3 compatibility:** after `Workspace.path` was removed, delete snapshots now record the workspace main directory from `registry.environments.mainDirectory(defaultEnvironmentId)`; restore still uses `workspaceId` first and keeps a main-directory fallback.
- **Verification baseline advanced to DSH 0.4.0-rc.1:** checked the `v0.4.0-alpha.1` through `v0.4.0-alpha.3` upgrade guides plus the running Host / Client services, events, storage and UI slots; Session v4, JSONL paths, projection cache, schedule v3, workspace accounting and Client loading remain compatible. `engines.dsh` still declares only the lower bound `>=0.2.2-rc.5`, with no upper bound.
- **Added regressions:** `verify-compat.mjs` / `verify-force-delete.mjs` cover 0.4.0 `ctx.agents` handle capture, argument forwarding and uninstall restoration; `verify-safety.mjs` adds `create` / `resume` / `createFromData` force-delete paths without legacy `AgentLoop` creation methods and a workspace v3 scenario; `verify.mjs` adds the workspace v3 main-directory snapshot case. All automated checks pass.

### 0.8.7 (DSH 0.3.0-rc.5 verification baseline; fix force delete for Fork sessions)

- **Fixed official-handle capture for Forked sessions:** In 0.3.0, a Session Fork creates its Agent through `ctx.agents.createFromData()`. The plugin only wrapped `agentLoop.createAgent` / `resume`, so it did not record the `AgentHandle` returned by `createFromData`; a live fork was therefore reported as missing an official handle and blamed on a config-driven Agent. All three entry points are now captured; older hosts without `createFromData` still load and capture the other two. The error message no longer attributes the failure to a config-driven Agent.
- **Verification baseline advanced to DSH 0.3.0-rc.5:** Host services, events, client slots, ui-primitives exports, Session v4 and the projection-cache layout were re-checked; rc2 → rc5 has no other interface change affecting this plugin. `engines.dsh` remains `>=0.2.2-rc.5`, with no upper bound.
- **Version terminology clarified:** `engines.dsh` is the loadable range lower bound; the verification baseline is the host version actually re-checked item by item, not a minimum supported version.
- **Added regressions:** `verify-force-delete.mjs` tests `createFromData` handle capture and uninstall restoration; `verify-safety.mjs` covers the live Fork → forced close → recycle-bin API path. All 413 automated checks pass.

### 0.8.6 (DSH 0.3.0-rc.2 re-check, side/rewind sessions and cross-platform tests)

- **Baseline advanced to DSH 0.3.0-rc.2:** the upstream rc.1 → rc.2 upgrade item concerns Computer Use only; after re-checking Host services, events, client slots, ui-primitives exports, Session v4 and the projection-cache layout, delete/restore needs no further change.
- **Fixed v4 header `origin` compatibility:** the `origin` check now accepts `subagent` / `side` / `rewind`, matching DSH 0.3.0's `SessionOrigin`. Previously `side` / `rewind` sessions failed in artifact discovery with "会话工件 v4 header 校验失败" and could not be deleted; unknown origins are still refused.
- **Cross-platform verification scripts:** fixtures in `verify.mjs` and `verify-safety.mjs` now choose an absolute `cwd` for the current platform instead of hard-coding a Windows drive path; added header-parsing and delete/restore regression cases for `side` / `rewind`.
- **Verification:** the full automated regression suite passes, including the new `side` / `rewind` parsing and delete/restore cases.
- **Maintenance:** added `scripts/release.macos.sh`, which runs the same release flow on macOS (version check, zip, profile sync, git tag/push; About/Release need a signed-in `gh` or `GH_TOKEN`, and are skipped with instructions when only an SSH key is available).
- **Everything else unchanged:** delete/restore/purge, recycle-bin data and the HTTP API are untouched; `engines.dsh` still declares only the lower bound `>=0.2.2-rc.5`.

### 0.8.5 (advance the compatibility baseline to DSH 0.3.0-rc.1)

- **Baseline updated:** every surface re-verified item by item against a live `0.3.0-rc.1` install — Host services (webServer / workspaceRegistry / sessions / agents / sessionPersistence / schedule / subagents / terminals / jobs / storageDomain / dshHomePath / connection), events (agent/disposed, session/disposed), client slots (shell.overlay, sidebar.footer.action, sidebar.workspaces.session.menu.item) and the ui-primitives component exports all line up; the session log format is still v4 and the `session_projcache/sessions` storage layout is unchanged.
- **Official-handle capture re-checked:** since the 0.2.3 alpha line the `AgentLoop` factory methods are internal and handles are dispatched through the `ctx.agents` registry; the registry reads the host methods dynamically through its factory shims, so the plugin's wrapper capture and the `AgentHandle.dispose()` force-delete chain remain effective on 0.3.0-rc.1.
- **Lower-bound-only version range:** `engines.dsh` moves from `>=0.2.2-rc.5 <0.3.0` to `>=0.2.2-rc.5`, so the host will no longer refuse to load this plugin on version grounds (effective from 0.3.0 final onward). With no upper bound, the plugin keeps loading on future major hosts; the fail-closed design means the worst case is degraded or refused behavior, never data damage. An upper bound is only re-pinned when a major actually breaks compatibility or older hosts are dropped.
- **Known differences (no functional impact):** the client `sessions` service dropped `refresh()` in 0.3.x, so post-restore sidebar visibility now relies on the host's own push streams (a DSH restart always refreshes; no data impact); the host's `sessionProjectionCache.remove()` is gone, and the plugin's existing storage-domain-table + file-removal fallback path is unaffected.
- **No code-logic change:** delete/restore/purge, recycle-bin data and the HTTP API are untouched; verification-bench assertions were updated to the new version and range.

### 0.8.4 (align dialog colors with DSH layer scale; fix dark-theme stepping)

- **Fixed dark-mode color stepping:** the recycle-bin/detail/confirm dialog panel used `--dsw-alias-bg-overlay` (dark = 700 mid-gray), which reads washed-out and "patch-like" against the app's near-black base; controls used `--dsw-alias-bg-base` (dark = 950), a second step inside the dialog.
- **Layer-scale tokens:** the panel now uses `--dsw-alias-bg-layer-2` (dark = 850, same family as app surfaces; light = 00, a pure-white dialog), controls now use `--dsw-alias-bg-layer-3` (dark = 800, matching DSH content-page card tiers; light = 00, unchanged), with a layer-2 fallback background on `.scl-panel`.
- **No functional change:** only palette colors and one CSS fallback; delete/restore/purge logic, the HTTP API and locales are untouched. Client regression (layout/behavior/compat) passes; the full suite runs as part of the release flow.

### 0.8.3 (fix alpha.2 Connection dynamic injection)

- **Fixed Issue #1:** every delete operation on alpha.2 failed with `cannot get property "connection.authentication" without inject`. The 0.8.2 admission gate accessed the nested authentication service through Cordis's traceable proxy without the matching injected context.
- **Dynamic optional injection:** rc5 continues to call `connection.admit()` directly. When the host provides `connection.authentication`, the plugin dynamically injects the full context before calling `connection.admit()`. The nested service is not a top-level hard dependency, so rc5 still loads normally.
- **Regression and integration verification:** added an Issue #1 regression case, verified `/health` with the real alpha.2 Cordis + Connection services (200 OK), and confirmed rc5 delete/restore on a real machine. All 394 checks pass.

### 0.8.2 (restore DSH 0.2.2-rc.5 stable compatibility)

- **Fixed the plugin being disabled after rolling back to stable:** `engines.dsh` now targets stable releases with `>=0.2.2-rc.5 <0.3.0`, and the Node baseline is aligned to `>=24.9.0`. After reinstalling DSH, make sure the plugin remains in the profile's bundles list.
- **Clarified the compatibility policy:** stable releases are the only maintenance target, with rc5 as the current baseline; alpha builds are untested and not promised support, so prerelease compatibility is no longer declared through the version range.
- **Fixed force delete being refused on rc5:** rc5 provides `listDescendants` / `drainDescendants` but not the newer hosts' `capacityOf`. When available, capacity is still checked; otherwise the plugin verifies the official live Agent/Session registries after drain and refuses to close the root or move files if any known subagent remains live.
- **No safety downgrade:** official-catalog diagnostics, depth overflow, post-drain running state, nonzero capacity and live residue all remain fail-closed.
- **Added a post-dispose terminal check:** after forced disposal, `terminals.hasOwnerActivity` is called again with the original Agent object; an active terminal refuses file movement, and the confirmation copy explains that the session may already be closed without reaching the bin.
- **Protected the HTTP API with host admission:** every endpoint now passes through `connection.admit` for Host/Origin and browser authentication checks; unauthenticated requests receive 401/403 instead of bypassing DSH's `/api` protections.
- **Added optimistic concurrency to permanent schedule deletion:** `edit(delete)` carries `expectedUpdatedAt`; a task edited or retargeted after listing causes a conflict and preserves the recycle-bin snapshot.
- **Used the official archive lifecycle:** trash/restore prefer `workspaceRegistry.unarchiveSession` / `archiveSession`, so other plugins receive the expected archive events.
- **Added a final cold-session barrier before moving:** after schedule pauses and metadata writes, Agent/Session, jobs and terminals are checked again immediately before rename, preventing a newly resumed session from being moved.
- **Improved current-session guidance:** sessions opened before the plugin loaded now explicitly ask for a full DSH restart, and error toasts show only one X icon.
- **Expanded regressions:** covers rc5 without `capacityOf`, live residue, late children, post-dispose terminals, API admission, schedule conflicts, archive events and a session resumed before rename; all 391 checks pass.

### 0.8.1 (force delete open/recently viewed sessions)

- **Fixed existing sessions that could not be deleted:** the current session and sessions left in recent views remain live in DSH. Ordinary deletion now shows an explicit warning; after confirmation it closes the session through official `AgentHandle.dispose()` before moving it to the bin.
- **No safety downgrade:** missing handles, identity mismatch, disposal timeout, disposal rejection or a still-live registry all refuse to move files and report a specific error.
- **Child-before-parent processing:** force deletion preflights the whole subagent tree; if any live member lacks an official handle, nothing is torn down. A live root uses official `drainDescendants`, and a still-running catalog or nonzero capacity refuses deletion.
- **Deterministic cache checkpoint:** family Sessions are checkpointed through the official projection-cache write after disposal and before the snapshot is read, avoiding stale cache data on restore.
- **Added a confirmation overlay:** it reuses the active theme and `shell.overlay`, disables buttons while busy, and prevents duplicate submission.
- **Expanded regressions:** official-handle capture, disposal order, timeout, rejection, still-live state, active jobs and Client confirmation are covered; all 360 checks pass.
- **Real-machine force-delete verification passed:** on Windows Desktop + the then-current `0.2.3` prerelease test host, a real JSONL v4/zstd session was opened, left in recent views, force-deleted to the bin and restored to the sidebar. Log and cache SHA256 values matched byte-for-byte, and the bin snapshot/directory were cleaned correctly. This is a historical result only; current alpha builds are untested.

### 0.8.0 (safety-first)

- **Fixed the interrupted-restore crash window:** when files are home but metadata restoration did not finish, startup reconciliation resumes cache, workspace, pin/archive and schedule restoration from the snapshot. Partial child restores are retryable, family slots restore child-before-parent, incomplete metadata keeps the snapshot, and duplicate home/bin copies are refused instead of overwritten.
- **Permanent delete no longer reports false success:** the Client checks every `deleted` result and reports the exact failed items if any delete or empty-bin operation is only partially complete.
- **Restored the full button width:** the recycle-bin slot now fills the remaining space in the host footer Flex row instead of shrinking to its label, while the theme toggle keeps its own seat.
- **Kept the 36px rail footprint:** the collapsed sidebar still uses a fixed 36px icon slot and does not stretch with the wide layout.
- **Added layout and behavior regressions:** `npm test` now runs core, safety, Client layout and permanent-delete feedback suites.

- **Cold sessions only:** a live Agent, a Session that has not shut down cleanly, or an active subagent tree returns `409`; `scope.dispose + store.delete` is no longer used to bypass the host lifecycle.
- **Fail-closed storage backends:** only the default JSONL backend and default storage root are supported; SQLite, unknown backends and custom roots are refused instead of producing false success.
- **Reversible schedules:** active tasks are paused on delete and re-enabled on restore; only permanent delete removes them.
- **Stronger events and validation:** cold sessions no longer emit a fabricated `session/disposed`; v4 headers, subagent `origin`, path identity and depth checks are tightened.
- **Menu and docs aligned:** Delete currently appears before Archive; the Node requirement is now `^24.22.3 || >=26.13.1`; at the time, only the `0.2.3` prerelease test host was declared, and DSH 0.2.2 or earlier was no longer declared compatible. Version 0.8.2 replaces that range with the stable-release policy.
- **Verification upgraded:** `scripts/verify-safety.mjs`, `scripts/verify-client-layout.mjs` and `scripts/verify-client-behavior.mjs` add safety, Client layout and batch-delete feedback regressions; `npm test` runs all four.
- **Real-machine verification passed:** Windows Desktop + the then-current `0.2.3` prerelease test host; a dedicated JSONL v4/zstd cold session completed delete → restore → delete again → permanent delete, log and cache hashes matched byte-for-byte, a live session was safely refused with `409` and no side effects, and all test data was removed. This is a historical result only; current alpha builds are untested.

### 0.7.9 (DSH 0.2.2-rc.5 adaptation + three data-safety fixes)

- **Compatibility re-checked against DeepSeek Harness `0.2.2-rc.5`** (full source audit plus live probes: `/session-cleaner/api/health` and `/trash/list` both return 200): between `0.2.2-rc.2` and `0.2.2-rc.5` only the `v0.2.2-rc.3` / `v0.2.2-rc.4` upgrade guides exist and neither touches session lifecycle or storage; every Host service, client slot, log format v4, projection-cache domain, `schedule` and `webServer` contract is aligned — nothing incompatible
- **Fixed a "delete that never finished" being purged as a committed entry** (the most serious one): on Windows `rename` can hit EBUSY, leaving an entry whose snapshot was written but whose files never moved into the bin (`stage=prepared`). Such an entry was previously treated by retention cleanup and "Empty Recycle Bin" as a deleted session, wiping the projection-cache row and every schedule of a session that still lived at home. Prepared entries now stay out of the listing and out of auto-cleanup, and a permanent delete applies the same adjudication startup reconciliation uses: roll back what can be rolled back, drop the snapshot, and only purge once everything is in the bin
- **Bounded retry on all four rename points** for the transient codes Windows throws (EBUSY / EPERM / ENOTEMPTY / EACCES, up to 8 attempts, 50ms exponential backoff capped at 2s) — which removes the main trigger behind the item above
- **Scheduled tasks that are still running are stopped when a session enters the bin**: its log is about to leave its slot, so due tasks would only fail one by one (the host records a warn, retries nothing, deletes no row). History rows stay untouched until permanent delete, which still clears them. Task creation cannot reproduce one verbatim, so this step is irreversible — but it follows the exact path the host's own archive uses
- **`readMeta` tolerates truncated or corrupt snapshots**: a damaged meta now yields the same 404 session-not-found as "no such entry" instead of a bare 500; the detail and restore endpoints no longer leak a raw SyntaxError to callers
- The verification harness adds prepared-misdelete, interrupted-restore residue and corrupt-snapshot cases: **248 passed / 0 failed**

### 0.7.8 (DSH 0.2.2-rc.2 adaptation + macOS overlay drag regions)

- **Compatibility re-checked against DeepSeek Harness `0.2.2-rc.2`** (source audit plus live probes: `/session-cleaner/api/health` and `/trash/list` both return 200): all 19 `rc.1 → rc.2` upgrade items were reviewed, and only `window-drag-regions` affected this plugin
- **Fixed the recycle-bin overlay dragging the window on macOS** (`0.2.2-rc.2`'s `window-drag-regions`): Electron app-regions are geometry-based, so an overlay that covers `data-window-drag` rows must declare its own exclusion. All three full-screen layers (bin list, chat detail, confirm dialog) now carry `data-window-drag-exclude`, so the top strip no longer falls through to the sidebar's drag region
- **The `session/disposed` fallback now passes the real Session**: the host signature is `(session: Session)` and the projection cache keys by object identity; when a live handle exists it is emitted, and only a cold session falls back to the id-only shape
- **Artifact scan covers the older formats**: `ARTIFACT_NAMES` now includes `session.v1.jsonl(.zstd)` and the plaintext variants of v2–v4, so profiles with `compression: 'none'` and leftover v1 directories are recognized too
- **macOS glass fills now use host tokens**: `--dsw-specific-sidebar-glass-fill` / `hover` / `collapsed-*`, so light, dark and the collapsed rail all follow the theme instead of four hard-coded hex values
- `package.json` gained `engines.dsh: ">=0.2.2-rc.2 <0.3.0"`, so the host's plugin compatibility check can flag a mismatch instead of loading silently
- The verification harness now asserts the overlay drag attributes and the legacy artifact names: **226 passed / 0 failed**

### 0.7.7 (plugin page shows a short intro again, not the whole README)

- **Fixed the plugin page rendering the full README as its detail document**: the host resolves a bundle's detail in the order "`meta.detail` in `locale/<language>.json` → the package README → the repo README (market entries only)". With no `meta.detail`, the page fell back to the package README and showed the install section and changelog.
- Added `locale/detail.zh.md` / `locale/detail.en.md` and pointed `meta.detail` at them in both locale files; the page now shows a short intro plus a link to the full GitHub documentation, while the README stays in the repo and the release zip.
- Packaging now carries `locale/*.md`: `files` switched to the whole `locale` directory and `exports` gained `./locale/*.md`.

### 0.7.6 (DSH 0.2.2-rc.1 adaptation + schedule ownership fix)

- **Compatibility re-checked against DeepSeek Harness `0.2.2-rc.1`** (full source audit plus live probes: `/session-cleaner/api/health` and `/trash/list` both return 200): the `workspaceRegistry` / `sessions` / `agents` / `storageDomain` / `webServer` services, the projection-cache domain, session log format v4, and the client slots plus `__ModuleLoader__` — nothing incompatible
- **Fixed the `0.2.2-rc.1` regression where "delete forever" no longer cleared scheduled tasks**: the host moved a task's session binding from the top-level `sessionId` to `target.sessionId` (the old field is kept only for legacy rows), so the previous filter matched nothing and the bin showed no schedules for the session; both shapes are now recognized
- **Followed the host's single-row delete change**: `0.2.2-rc.1` removed `schedule.delete({sessionId,id})` in favor of `edit({id, action:"delete"})`, and `list()` no longer filters by `sessionId` (pagination only). The plugin prefers `edit`, filters the page itself, and still falls back to `schedule.delete` on older hosts
- The verification harness now models the `0.2.2-rc.1` task shape (`target.sessionId` plus one legacy row) and adds a legacy-host fallback case: **214 passed / 0 failed**

### 0.7.5 (macOS layering restored for the sidebar button)

- **Fixed the sidebar "Session Recycle Bin" button looking more opaque than the native New Session button on macOS**: 0.7.4 moved the button onto product tokens, which already matched the light/dark fill, but the host additionally layers a translucent overlay on New Session under macOS (light `#ffffff8c`, hover `#ffffff4d`; dark `#ffffff26`, hover `#ffffff33`, all scoped to `[data-platform=darwin]`). That layer does not live in the tokens, so without it the button rendered as opaque white and looked noticeably brighter than the native one against the sidebar gradient. 0.7.5 restores those four rules in the host's own order
- The collapsed (rail) state now overrides border color only (`border-color:transparent`, keeping the base `.5px` width), matching the host's `.kB3qhq_collapsed` rule — so even the quirk where macOS dark + collapsed keeps a 15% white fill now matches the native button exactly
- **Zero impact on Windows / Linux**: every added rule is scoped to `[data-platform=darwin]`, the same check the host itself uses (`document.documentElement.dataset.platform === "darwin"`), so nothing matches off macOS; verified identical to 0.7.4 in both light and dark Windows themes

### 0.7.4 (sidebar button aligned with New Session + rc.5 re-check)

- **The sidebar "Session Recycle Bin" button now follows the product's New Session button**: the hard-coded light/dark colors are gone in favor of product tokens (`--dsw-alias-button-elevated-fill`, `--dsw-alias-border-l3`, `--dsw-alias-label-primary`, `--dsw-alias-interactive-bg-hover`), and its metrics match (`.5px` hairline, `radius-md` 12px, 38px height, `floating-hover` on hover) — default and hover states track the native button under any theme (including the dsh-ocean-theme shallow/deep variants)
- Compatibility re-checked against DeepSeek Harness **0.2.1-rc.5** (full source audit plus live probes: `/session-cleaner/api/health` and `/trash/list` both return 200): nothing incompatible
- Cleanup: dropped the `@deepseek-ai/dsh-client-ui-slots` entry from `dsh.client.inject` (that package no longer exists on rc.5), removed the now-dead `scl-themeLight` / `scl-themeDark` class names, and aligned `buildId` with 0.7.4

### 0.7.3 (0.2.1-rc.3 adaptation + dead-call cleanup)

- Compatibility audited against DeepSeek Harness **0.2.1-rc.3** source (host services, session log format v4, the projection-cache domain, client slots and `__ModuleLoader__`): nothing incompatible, and the plugin was exercised live on that build
- **Removed two client calls that no longer exist on rc.3**: the rc.3 session-list snapshot has no `current` field, the `sessions` service has no `clear()`, and the `workspaces` service has no `refresh()` — all three were best-effort calls for clearing the main view after a delete and refreshing the sidebar, silently skipped on rc.3. Clearing the main view of a deleted session is left entirely to the host's `session/disposed → api-session/removed` push; the post-restore sidebar refresh still uses `sessions.refresh()` (present on rc.3). The client-side `inject` drops `workspaces` accordingly

### 0.7.2 (plugin-page icon & localization + two fixes)

- **The plugin page now has its own icon, title and description**: added `icon.svg` plus `meta.title` / `meta.description` in `locale/zh.json` and `locale/en.json`, so DSH shows "会话清理 / Session Cleaner" in the current UI language; the release script also packs the icon and locale files into the zip, so people who download the release artifact see them too
- **Fixed a bloated recycle-bin list response**: `/trash/list` used to include each session's verbatim projection-cache row (`projcacheRow`, potentially large), contradicting the "display fields only" intent; the list no longer carries it (restore / permanent delete still read it from the meta file)
- **Fixed a half-broken state on reconciliation rollback**: if the process crashed right after moving the parent but before moving its children, the rollback only renamed the directory back, losing the projection-cache row, sidebar accounting and pin/archive flags; the rollback now reuses the restore path and brings those back too
- Added an assertion that locks the "list carries no projection-cache row" behavior (208 total)

### 0.7.1 (subagent cascade + alignment with 0.2.1)

- **A session's subagents are handled with it**: the host cascades agent disposal only, so a child session's log directory, accounting and projection-cache row used to survive the parent. Descendants are now discovered the way the host decides parentage (`origin: 'subagent'` + `parentSession`), and the whole tree moves to the bin, back, and out for good together; child directories live under the parent item's `.children/`, and startup reconciliation rolls back a half-moved tree all-or-nothing
- **Fixed an encoding mismatch**: the session directory name now mirrors the host's `encodeSegment()` (safe code units literal, everything else `~XXXX`); it previously mirrored the project-level `projectKey()` (`--…--` form). Host-minted ids are all safe characters so there was no practical impact, but an id needing escaping would not have been found
- **Removed two host-detached code paths**: `persistence.resolveLog` no longer exists in current builds, and `locate({id})` needs the stored header's `cwd` to name the project segment (an id alone resolves to `_no-cwd`). Directory discovery now follows the host's own path computation instead
- **Dropped a peerDependency pointing at the wrong package**: it declared the unscoped `cordis` (an unrelated third-party package) while DSH ships `@deepseek-ai/cordis`, and the plugin imports neither. Leaving it in could pull an extra package into someone's install
- Compatibility audited against DeepSeek Harness **0.2.1-rc.2** end to end (log format v4, zstd frame layout, projection-cache domain v7, workspaceRegistry / schedule / storageDomain / webServer contracts, client slots and `__ModuleLoader__`): nothing incompatible, and the whole delete → restore → permanent-delete cycle was exercised live on that build (subagent cascade included, plus a residue scan)
- The verification harness grew to **207 assertions**, adding the subagent cascade, half-move crash rollback, encoder alignment and the three projection-cache deletion paths

### 0.7.0 (deep cleaning)

- **The projection-cache row is really deleted now**: previously only the uncalled `/delete` endpoint removed it and every path reachable from the UI skipped it; it is now removed through the host storage domain when a session is moved to the bin, along with the host's `<id>.json.bak.*` backups
- **A pin no longer becomes a dangling reference**: `pinnedSessionIds` is cleared on delete and restored at its original rank
- **Restore returns the session to its original sidebar position**: the following session is recorded as an anchor and `insertSessionBefore` puts it back (`attachSession` only ever prepends)
- **Restore brings back the archive flag**: a session that was archived returns to the archive, and the toast says so
- **Permanent delete clears the schedules bound to the session** (active plus already-ended rows) and removes the emptied project directory
- **Retention went from "startup only" to "startup + every 6 hours"**, and the panel shows the next purge time
- **Crash safety and startup reconciliation**: the snapshot is written before the move; startup reconciles both halves — rolled-back phantom entries, adopted orphan directories, cleaned-up temporary files
- **Two log directories for one id are refused** with the paths listed, instead of deleting one and reporting success
- **Locking is unified per session id**: restore and permanent delete can no longer interleave; batch operations take the batch slot first and each session slot afterwards
- Removed the two uncalled endpoints `POST /delete` and `POST /status`
- Fixed the stale source header comment claiming running sessions are always refused (the real behaviour is: the current turn is ended, then the session is deleted)

## License

[MIT](LICENSE)
