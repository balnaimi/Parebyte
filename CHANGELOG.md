# Changelog

All notable changes to Parebyte are recorded here. The project follows Semantic Versioning.

## [2.1.4] - 2026-12-29

### Changed

- Clarified the project note on the website and in the README: Parebyte is a personal project built for the author's own use and as a way to learn how to make software. It is shared in case someone finds it useful, wants something similar, or wants to learn from it, and it is not a general-purpose product that covers everyone's requirements.

## [2.1.3] - 2026-12-29

### Changed

- Documented that Parebyte is made for personal use and learning in the README and on the website.

## [2.1.2] - 2026-12-26

### Changed

- Removed the remaining narrow/mobile layout rules and the renderer viewport metadata. The interface now stays on its desktop layout down to the enforced 1120×720 minimum window size, and only the Linux x64 AppImage desktop target is built.
- Made the desktop-only requirement explicit in the README, the in-app user guide, the download page, and the project metadata. Added a regression test that guards the desktop-only packaging, window limits, and stylesheet breakpoints.

## [2.1.1] - 2026-12-26

### Fixed

- Increased the maximum timeline zoom so long recordings can be edited at a much finer scale. The timeline now supports up to 4,000 pixels per second, a 20,000× zoom factor, and a 24,000,000 px content width (well below Chromium's element-width limit). A 15-minute recording can now be viewed with a fraction of a second across the timeline, making precise In/Out selection practical.

### Changed

- Added zoom guidance to the user guide and documented the deeper zoom on the website.

## [2.1.0] - 2026-12-25

### Added

- In-app update checks. Parebyte checks GitHub Releases shortly after launch and every six hours while it stays open; a manual check is available from the refresh button in the top bar.
- An update banner that shows the new version and lets the user download the latest Linux x64 AppImage directly into their Downloads folder, with progress, cancellation, retry, and a Show in folder action.
- SHA-256 verification of the downloaded AppImage against the checksum published on the release. Updates are not installed automatically; Parebyte explains that the user should close it and run the new AppImage.
- A new Updates section in the bilingual user guide, plus update-check, download, and error messages in English and Arabic.

## [2.0.1] - 2026-12-25

### Fixed

- Replaced the prefixed license file with the unmodified GNU GPL version 3 text so license scanners and GitHub recognize the project as GPL-3.0. The `GPL-3.0-or-later` grant remains in package metadata, README, website, release notes, and the in-app guide.

## [2.0.0] - 2026-12-25

### Changed

- Relicensed the Parebyte application and website from MIT to **GPL-3.0-or-later**. Releases up to 1.3.0 remain available under MIT; 2.0.0 and later are licensed under the GNU General Public License, version 3 or later. Third-party components keep their own licenses.

## [1.3.0] - 2026-12-25

### Added

- Added a complete built-in user guide. It covers the five-step first workflow, the workspace layout, selecting and previewing ranges, clips and removals, export and lossless formats, session and undo behavior, keyboard shortcuts, and troubleshooting.
- The guide has section navigation, a responsive scrolling content area, and dedicated English and Arabic text.
- The guide opens from the book button in the top bar, the **Open user guide** button on the empty screen, and the `F1` shortcut.

### Changed

- The previous Help and shortcuts dialog was expanded into the full user guide; the existing shortcut, lossless, format, and credits information remain available inside it.

## [1.2.0] - 2026-12-25

### Added

- Automatic workspace session saving and restore. The current file, named clips, removed sections, active tab, selection, and draft clip name are stored locally; a saved workspace with clips or removals reopens on launch and shows a short restored-session notice.
- Undo and redo for adding or deleting clips and removals, renaming clips, and changing the draft clip name. Header buttons and `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, and `Ctrl/Cmd+Y` shortcuts are available.
- Selection preview controls: play from In, loop the selected range, and step video by one frame. Frame stepping is also bound to `Alt+Left` and `Alt+Right`. The stop-at-selection switch is disabled while range looping is active.
- Selection panel now previews the keyframe-adjusted clip start and removal end before saving.
- Help lists the undo, redo, and frame-step shortcuts.

## [1.1.0] - 2026-12-25

### Added

- Added a persisted **Stop at selection end** switch to the timeline header. Playback stops at the selected Out point by default so the end of a range can be checked in place; switch it off to let playback continue past the selection.
- Older settings files automatically enable the new option when they are loaded.

## [1.0.0] - 2026-12-25

Initial public release.

### Added

- Lossless audio and video cutting with a waveform timeline, video preview, keyframe-aware ranges, named clips, and cut-out export.
- Stream-copy export for MP4, M4V, MOV, MKV, WebM, AVI, MP3, M4A, M4B, AAC, WAV, OGG, OGA, Opus, AIFF, and AIF.
- English and Arabic application interface with right-to-left layout and persistent language selection.
- Cut-out joins, output name handling, overwrite protection, export validation, progress, and cancellation.
- Drag-and-drop opening, keyboard shortcuts, dark and light themes, and local-only processing.
- GitHub Pages landing page with an English default and an Arabic language switch.
- Static AppImage runtime with zstd compression for fast startup without a libfuse2 dependency.
- Versioning policy, changelog, and GitHub Releases workflow.

### Packaging

- Bundled Electron, FFmpeg 7.0.2, and FFprobe 7.0.2 as a Linux x64 AppImage.
- Added a SHA-256 checksum for the AppImage release asset.
