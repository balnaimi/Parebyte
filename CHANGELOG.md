# Changelog

All notable changes to Parebyte are recorded here. The project follows Semantic Versioning.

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
