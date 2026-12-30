# Contributing to TerraNova

Thank you for helping improve TerraNova. This project edits **real Hytale World Generation V2** JSON — accuracy matters more than feature count.

## Prerequisites

| Tool | Version |
|------|---------|
| [Node.js](https://nodejs.org/) | 22.x (matches CI) |
| [pnpm](https://pnpm.io/) | 10.x (`packageManager` in `package.json`) |
| [Rust](https://rustup.rs/) | 1.77+ stable |

**Windows:** Install [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) for Tauri.

## Development

```bash
pnpm start
```

That is the whole thing. `pnpm start` checks your toolchain, installs dependencies
only when they are actually stale, verifies port **1420** is free, and launches the
desktop dev build.

| Command | What it does |
| --- | --- |
| `pnpm start` | Desktop dev build (Tauri + Vite) |
| `pnpm start --web` / `pnpm dev:web` | Browser-only Vite, no desktop shell |
| `pnpm start --lab` / `pnpm dev:lab` | Desktop, opening straight into Dev Lab |
| `pnpm start --install` | Force a dependency install first |
| `pnpm start --sync release\|pre-release` | Sync Hytale assets before starting |
| `pnpm dev:doctor` | Diagnose the environment and print remedies |

Double-click wrappers delegate to `pnpm start` and contain no logic of their own:
`dev.bat` (Windows), `dev.command` (macOS), `dev.sh` (Linux). On macOS the file needs
the executable bit once before Finder will open it:

```bash
chmod +x dev.command
```

**Only Tauri starts Vite.** `src-tauri/tauri.conf.json` sets
`beforeDevCommand: "pnpm dev"`, so nothing else should launch a dev server — starting
one manually and then running `tauri dev` produces two Vite processes competing for
port 1420, with the second silently landing elsewhere while `devUrl` still points at
1420. The launcher refuses to start when the port is already serving.

`pnpm dev` still runs Vite directly if you want it, but prefer `pnpm dev:web` so you
get the same preflight checks.

Dependencies are no longer installed on every start. The launcher fingerprints
`pnpm-lock.yaml`, `package.json`, and your Node and pnpm versions, and only runs
`pnpm install --frozen-lockfile` when that fingerprint changes, `node_modules` is
missing, or you pass `--install`.

If something will not start, run `pnpm dev:doctor` first — it reports Node, pnpm,
Rust, Cargo, the Tauri CLI, dependency freshness, port 1420, both Hytale channel
sources, and asset cache state, each with a remediation command. Paths are shown
relative to the repository or with your home directory replaced by `~`, so the output
is safe to paste into an issue.

For block icons and validation against real game data: **Settings → Assets** → point at your Hytale **release** install (`...\install\release\package\game\latest` or `Assets.zip`) and sync. See [Importing from Hytale assets](src/docs/guides/world/environments-and-weather.md#importing-from-hytale-assets).

### Preview smoke tests (contributors)

After `pnpm sync:hytale` (or Settings → Assets sync):

- `pnpm test:gallery` — shape gallery + Hytale voxel smoke tests (Hytale cases skip without cache)
- `pnpm preview:smoke:capture` — optional Playwright screenshots (`?shape-preview-gallery=1` cases)

Bundled Bridge plugin JAR for Tauri: `pnpm bridge:plugin:build` (JDK 25). CI builds and copies it before `pnpm validate`.

## Verification (before a PR)

Run the full gate locally:

```bash
pnpm validate
```

That runs: `lint`, `build`, `vitest`, `docs:check`, `changelog:check`, `cargo fmt --check`, and `cargo test`.

**Also run when you change:**

| Change | Extra check |
|--------|-------------|
| Tauri shell, IPC, filesystem, updater | `pnpm tauri build --no-sign` |
| UI/runtime behavior | Manual smoke in `pnpm tauri dev` |
| Hytale import/export | `pnpm exec vitest run src/utils/__tests__/biomeRoundTrip.test.ts src/utils/__tests__/endToEndExport.test.ts src/utils/__tests__/editsSurviveSave.test.ts` |
| User-facing features or fixes | Add bullets under `## Unreleased` in [docs/CHANGELOG.md](docs/CHANGELOG.md) |

**How tests are grouped.** `vitest.config.ts` sorts every test file into one of three groups by what it contains, so most files skip the cost of a simulated browser:

- `.tsx` tests, and `.ts` tests that start with `// @vitest-environment jsdom`, get a browser. Add that comment when a `.ts` test needs `window`, `document`, `localStorage` or `renderHook`.
- `.ts` tests that call `vi.mock`, `vi.doMock`, `vi.resetModules`, `vi.stubGlobal` or `vi.stubEnv` each get their own copy of every module.
- Every other `.ts` test shares modules with the rest of its worker. Such a test must leave shared state (stores, caches) as it found it.

`editsSurviveSave.test.ts` changes one setting at a time on every node type and saves. When it fails after an import or export change, either the edit is being lost (fix it) or the new behavior is intended (add it to the list in that file with the reason).

CI (`.github/workflows/ci.yml`) runs `pnpm validate` plus a bridge-plugin jar build on every PR to `main`/`master`.

## Commits

- **Only [McCal-Codes](https://github.com/McCal-Codes)** creates new commits on this repo: `McCal-Codes <business@mcc-cal.com>` (GitHub noreply `175259256+McCal-Codes@users.noreply.github.com` also accepted by hooks)
- Review all changes locally before committing; do not add `Co-authored-by` trailers
- One-time hook setup: `pnpm setup:hooks` (sets repo-local git identity, `.githooks/prepare-commit-msg` strips co-author trailers; `commit-msg` enforces McCal-Codes author/committer)

### History hygiene (optional)

`scripts/rewrite-history-mccal.ps1` rewrites **unlisted** author/committer lines to McCal while **preserving** these human contributors (by email):

| GitHub | Email |
|--------|-------|
| McCal-Codes | `business@mcc-cal.com` |
| nmang004 | `nmang004@gmail.com` |
| ZenithDevHQ | `scrubc1ty4ever@gmail.com`, `ZenithDevHQ@users.noreply.github.com` |
| LeoWherle | `leo.v.rentmeister@gmail.com` |
| derrickmehaffy | `derrickmehaffy@gmail.com` |

You run the script and force-push; only maintainers force-push this repo.

## Changelog

- Canonical file: [docs/CHANGELOG.md](docs/CHANGELOG.md) (also in-app via Home → Learn → Changelog)
- Add user-facing changes under `## Unreleased` as you work
- Before an alpha cut: rename Unreleased to `## [x.y.z-alpha.N] — date`, paste sections into the GitHub Release body, bump `fetchReleases` bundled fallback if needed
- Gate: `pnpm changelog:check` (included in `pnpm validate`)

## Releases and tags (GitHub + semver)

Follow [GitHub tagging guidance](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository):

| Kind | Tag example | GitHub release |
|------|-------------|----------------|
| Closed alpha | `v0.1.8-alpha.1` | **Prerelease**, **not** Latest |
| Beta / RC | `v0.2.0-beta.3`, `v1.0.0-rc.1` | Prerelease, not Latest |
| Stable | `v1.0.0` | Latest (when you publish the draft) |

Rules:

- Always prefix tags with **`v`** (`v1.0.0`, not `1.0.0`)
- Non-production builds use a **prerelease suffix** after the patch: `-alpha.N`, `-beta.N`, `-rc.N`
- Tag must match `package.json` version with the `v` prefix
- Annotated tags: `git tag -a v0.1.8-alpha.1 -m "TerraNova 0.1.8-alpha.1 closed alpha"`
- Push tag to trigger **Release** workflow: `git push origin v0.1.8-alpha.1`
- CI sets `prerelease=true` and **`latest=false`** for alpha/beta/rc so stable `v0.1.5` stays Latest

## Alpha packaging

Manual closed-alpha builds: **Actions → Alpha → Run workflow**

1. Ensure `pnpm validate` passes and Unreleased is populated
2. Enter version (e.g. `0.1.8-alpha.2`) — workflow tag becomes `v0.1.8-alpha.2`
3. Start with `publish: false` to verify builds; re-run with `publish: true` for a draft prerelease

## Hytale fidelity guidelines

- Align import, export, asset sync, and validation with the user's **release** game install unless a task explicitly targets pre-release.
- Material **Constant** nodes use **block IDs** (e.g. `Rock_Stone`, `Soil_Grass`) from synced assets — not invented `hytale:` URIs or a separate materials tree.
- Export biomes with **Export Asset Pack** (`Ctrl+Shift+E`) as `{Group}.{Name}/Server/HytaleGenerator/...`, not loose JSON dropped into `mods/`.
- Preview is approximate for some node types (yellow badge); in-game testing remains the source of truth.
- Preserve `$NodeEditorMetadata` (`$WorkspaceID`, `$Links`, `$FloatingNodes`, comments, frames) on round-trip.

## Planning docs (local-only)

- Do not commit `tsconfig.tsbuildinfo` or local editor hook state unless intentional.
- Paths under **Local-only planning artifacts** in `.gitignore` stay on your machine; do not add them to public PRs unless a maintainer explicitly asks.

## Documentation

In-app docs live under `src/docs/`. After editing guides, run:

```bash
pnpm docs:check
```

Root `docs/` is planning and release notes; user-facing tutorials are under `src/docs/walkthroughs/` and `src/docs/guides/`.
