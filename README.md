# Parebyte

**A local, offline lossless audio and video cutter for Linux desktop.**

[Website](https://balnaimi.github.io/Parebyte/) · [Releases](https://github.com/balnaimi/Parebyte/releases) · [Repository](https://github.com/balnaimi/Parebyte) · [License](https://github.com/balnaimi/Parebyte/blob/main/LICENSE) · [Contact](mailto:bghub@balnaimi.com)

Parebyte is free software licensed under the [GNU General Public License, version 3 or later](LICENSE).

**A personal project.** I built Parebyte for my own use and as a way to learn how to make software. It follows my own needs and workflow rather than a general-purpose brief, so it may not cover everyone's requirements. I shared it in case someone finds it useful, wants something similar, or wants to learn from it too.

Parebyte lets you preview a recording, pick exact ranges on a waveform timeline, save several named clips from one long file, or mark unwanted ranges and export a cut-out with those ranges removed. Media is copied instead of being rendered again, so the result keeps the original quality.

Parebyte is a desktop application only; there are no Android, iOS, or browser builds.

The name is pronounced *pair-bite*: **pare** means to trim away the outer edge, and **byte** recalls the bit-exact copy the app makes.

The interface is available in English and Arabic, starts in English, and remembers your language, theme, playback options, and saved workspace. A built-in user guide is available in both languages.

The public website is English by default and has a language button that switches the full page to Arabic.

![Parebyte workspace](docs/screenshots/workspace.png)

## Features

- Video workspace with a video preview, transport controls, frame stepping, and keyframe-aware timeline.
- Audio workspace with a waveform timeline and enough precision for short takes.
- Named clips: save any number of clips from the same recording.
- Cut-out export: mark one or more sections for removal and join the remaining parts into one file.
- Stream-copy export for MP4, MOV, M4V, MKV, WebM, AVI, MP3, M4A, M4B, AAC, WAV, OGG, OGA, Opus, AIFF, and AIF.
- Precise preview controls: play from In, loop the selected range, frame-step video, and optionally stop at Out.
- Deep timeline zoom for long recordings, with pointer-anchored Ctrl/Cmd+scroll, plus/minus, and fit controls.
- Built-in user guide with a workspace tour, five-step workflow, playback and selection help, export and format notes, session and undo scope, update handling, shortcuts, and troubleshooting. Open it from the empty screen, the top-bar book button, or F1.
- Built-in update check: checks GitHub Releases shortly after launch and every six hours while Parebyte stays open, can be triggered manually from the top bar, shows an update banner with the new version, and downloads the new AppImage to Downloads with SHA-256 verification. The app does not replace itself while running; run the downloaded AppImage after closing Parebyte.
- Undo and redo for adding or deleting clips and removals, renaming clips, and draft clip names, with header buttons and keyboard shortcuts.
- Keyframe snap preview in the Selection panel before saving a clip or removal.
- Automatic workspace session: the current file, clips, removals, active tab, selection, and draft clip name are saved. A workspace containing clips or removals is restored on launch.
- Quick shortcuts for preview, setting In/Out, playback, seeking, frame stepping, and timeline zoom.
- Drag and drop anywhere in the window, or use the native file picker.
- Local output names, collision handling, and optional overwrite switch.
- Progress, cancellation, and validation of every exported file.
- English and Arabic interface with right-to-left layout. Arabic app strings live only in `resources/locales/ar.json`; the user guide is translated into both languages.
- Dark and light themes; language, theme, playback preferences, and the saved workspace persist between launches.
- Media processing is local; the app does not upload or download your media. Update checks contact GitHub's public Releases API, and an update is downloaded only when you choose Download update.

## Screenshots

### Export

![Export dialog](docs/screenshots/export.png)

### Start screen

![Start screen](docs/screenshots/empty.png)

## Download and run

Download the latest release from [GitHub Releases](https://github.com/balnaimi/Parebyte/releases). Each release includes the AppImage, its SHA-256 checksum, and the release changelog.

For a local build, run `npm run dist` (see [Build the AppImage](#build-the-appimage)); the output is `release/Parebyte-<version>-x86_64.AppImage`.

```bash
chmod +x Parebyte-2.1.4-x86_64.AppImage
./Parebyte-2.1.4-x86_64.AppImage
```

The AppImage uses the static AppImage runtime with a zstd-compressed SquashFS, so
it does not require the legacy `libfuse2` package. It mounts through the
system's FUSE stack. If `/dev/fuse` is unavailable, for example inside a
restricted container, use the runtime's extraction fallback:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 ./Parebyte-2.1.4-x86_64.AppImage
```

That fallback is fast with the zstd-compressed image: on the development
machine a complete extract-and-run launch reached the window in about one
second, compared with roughly eight seconds for the earlier xz-compressed
legacy runtime.

The AppImage includes Electron, FFmpeg, FFprobe, the locale files, and the icon. Nothing needs to be installed globally.

## Supported formats

| Kind | Containers |
| --- | --- |
| Video | MP4, M4V, MOV, MKV, WebM, AVI |
| Audio | MP3, M4A, M4B, AAC, WAV, FLAC, OGG, OGA, Opus, AIFF, AIF |

Only the primary video stream and the primary audio stream are copied. Subtitles, chapters, extra audio tracks, and cover art are not included in the output.

## Lossless behavior and limitations

- **Video clips** use stream copy. A clip start snaps back to the previous keyframe, and a removal end extends forward to the next keyframe. The Selection panel previews the effective clip start and removal end before saving; the values shown in the lists are the values that are exported.
- **Audio clips and cut-outs** use stream copy for non-FLAC formats. Seeking happens after the input for Ogg-style formats so frame-level timestamps and duration metadata stay correct.
- **FLAC** outputs are re-encoded losslessly. FLAC durations are stored in the stream header, and stream-copying cut FLAC files can leave an incorrect duration. The audio samples are preserved, but this is technically an encoder pass. For example, a stream-copied FLAC clip would declare the duration of the whole source file.
- **MKV and WebM** are remuxed into a temporary working copy when opened. This makes keyframe seeking reliable for the stream-copy cuts. Finished files are remuxed back to the original container; audio and video are still copied, not re-encoded.
- **Preview copies** are generated only when the Chromium player cannot play the source directly. Proxies are cached locally and are never used as export sources.
- **Joining parts** can shift audio and video by a small amount, and a stream-copy cut may keep one or two boundary frames at a join. To avoid join shifts, export separate clips.
- **Frame stepping** uses the frame rate reported by FFprobe. Variable-frame-rate sources can drift slightly between single-frame moves; the time fields remain exact.
- **Undo/redo history** covers the clip and removal lists, clip names, and the draft clip name. It resets when another file is opened and is not restored after restarting the app.
- **Workspace session.** The current file, named clips, removed sections, active tab, selection, and draft clip name are saved automatically. A saved workspace with clips or removals opens automatically on launch; the source file must still exist at its original path. Opening another file replaces the saved workspace. A portable project file is not yet available.

## Development

### Requirements

- Linux desktop x64 (the Electron window cannot be narrower than 1120 px or shorter than 720 px)
- Node.js 22 or newer and npm
- An X11 or XWayland display for the Playwright desktop tests
- `ffmpeg-static`, `ffprobe`, and the Electron runtime are resolved from the project

### Install and run from source

```bash
npm install
npm run setup:ffprobe   # only needed if vendor/bin/ffprobe is missing
npm run build
npm start
```

`npm install` needs the install scripts for Electron, esbuild, and ffmpeg-static. The exact versions are approved in the `allowScripts` section of `package.json`. If npm blocks them, list the scripts with `npm install-scripts ls`, approve the listed packages, and run `npm install` again:

```bash
npm install-scripts ls
npm install-scripts approve electron esbuild ffmpeg-static
npm install
```

### Checks

```bash
npm run typecheck       # Electron, renderer, and test type checks
npm test                # unit tests and FFmpeg engine integration tests
npm run test:e2e        # Playwright Electron tests, needs a display
```

On a headless machine, run the desktop tests with a virtual display, for example `xvfb-run -a npm run test:e2e`.

The update tests point the app at a local mock Releases API; set `PAREBYTE_UPDATE_API_URL` and `PAREBYTE_UPDATE_DOWNLOAD_DIR` to reproduce that flow manually against another release feed and download directory.

The unit suite covers time formatting/parsing, range math, naming, playback classification, settings defaults and persistence, license metadata, desktop-only packaging and layout guards, update version comparison, update checking and checksum verification, timeline zoom limits, workspace session validation, history snapshot helpers, locale key parity, website dictionary parity, the default-English website contract, and the rule that Arabic text appears only in the Arabic locale files. The engine suite generates real media and verifies probes, keyframe detection, waveforms, clips, cut-outs, multi-format exports, work copies, proxy previews, overwrite conflicts, source protection, cancellation, and video without an audio track. The desktop suite launches the real Electron window and covers English/Arabic switching, user-guide navigation, update checking with a mock release server, verified AppImage download, manual update checks, deep timeline zoom on a 15-minute recording, theme persistence, stop-at-selection playback, play-from-In, range looping, frame stepping, session restore, undo/redo, keyframe snap previews, error toasts, drag and drop, video and audio workspaces, proxy preview, export, output verification, and the replace-media confirmation. It also opens the website in a plain Electron window and checks the default English page and the language switch.

### Build the AppImage

```bash
npm run dist
```

The build writes `release/Parebyte-2.1.4-x86_64.AppImage`. Electron, FFmpeg, FFprobe, locales, icons, and third-party notices are bundled. The build is configured for Linux x64 in `electron-builder.yml`, using electron-builder's static AppImage runtime 1.0.3 and zstd image compression.

## Architecture

- `src/main` - Electron main process: window setup, settings, saved workspace session storage, locale loading, IPC, media probing, work copies, proxy previews, export, and update checks/downloads.
- `src/preload` - context-isolated API bridge. The preload is bundled by esbuild because sandboxed preload scripts cannot require local modules.
- `src/renderer` - React 19 renderer: empty state, header, preview, waveform timeline, selection/list panels, export dialog, user guide, and update banner.
- `src/shared` - shared types, IPC channel names, time/range/naming logic, and version comparison.
- `resources/locales` - `en.json` and `ar.json`. The renderer fetches them through IPC from disk; they are not compiled into the renderer bundle.
- `vendor/bin/ffprobe` - matching FFprobe 7.0.2 binary. `scripts/fetch-ffprobe.mjs` downloads it again if the asset is missing.
- `tests/unit`, `tests/engine`, `tests/e2e` - Vitest and Playwright test suites.
- `tests/support/mediaFixtures.ts` - generates an 8 second color/tone fixture and format variants for the test suites.
- `docs` - GitHub Pages landing page, website screenshots, fonts, and its `en.json` / `ar.json` dictionaries.
- `CHANGELOG.md` - release history, one entry per version.

The renderer displays local media through a custom `parebyte://media/<token>` protocol with byte-range support. This keeps sources outside the application bundle and allows Chromium to seek normally.

## Localization

- English is the default and fallback locale.
- The app language menu lists every locale file found in `resources/locales`. Adding a language means adding one JSON file with `meta` and `messages`; no renderer code changes are needed.
- The website reads `docs/locales/en.json` and `docs/locales/ar.json` at runtime. It does not follow the browser language automatically; a new visitor gets English, and the header button switches the whole page to Arabic and back.
- The right-to-left layout is driven by `meta.direction` in each locale file.
- The only files in the repository allowed to contain Arabic characters are `resources/locales/ar.json` and `docs/locales/ar.json`. This is enforced by a test. The timeline itself stays left-to-right in every language so time always moves in the same direction.

## Versioning and releases

Parebyte follows [Semantic Versioning](https://semver.org/) with versions of the form `MAJOR.MINOR.PATCH`:

- **MAJOR** for incompatible changes to exported files, saved settings, protocols, IPC, licensing terms, or other public behavior.
- **MINOR** for new user-facing features, supported formats, languages, or other backward-compatible additions.
- **PATCH** for fixes, performance and packaging changes, documentation, tests, and website updates.

Every change that ships is versioned as part of the same change:

1. Update `version` in `package.json`, the website version, and the AppImage/download references.
2. Add the matching entry to `CHANGELOG.md`.
3. Run `npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run dist`.
4. Commit, tag `vX.Y.Z`, push, and publish a GitHub Release with the AppImage, the SHA-256 checksum, and the changelog.

The site is published from the `docs` folder on the `main` branch by GitHub Pages.

## Inspiration, licenses, and notices

Parebyte was inspired by ideas from [LosslessCut](https://github.com/mifi/lossless-cut), especially keyframe-aware cuts and a fast waveform timeline. No LosslessCut code is included.

- Parebyte application code and website: GPL-3.0-or-later, see `LICENSE`.
- FFmpeg and FFprobe: GPL-3.0-or-later, bundled as standalone executables.
- Electron, React, Lucide, Inter, and Noto Sans Arabic: see `resources/licenses/THIRD_PARTY_NOTICES.md` and the license files next to it.

FFmpeg binaries are distributed separately from the application code; their source is available at https://ffmpeg.org.
