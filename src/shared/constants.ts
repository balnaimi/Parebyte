export const SUPPORTED_VIDEO_EXTENSIONS = ["mp4", "m4v", "mov", "mkv", "webm", "avi"] as const;
export const SUPPORTED_AUDIO_EXTENSIONS = [
  "mp3",
  "m4a",
  "m4b",
  "aac",
  "wav",
  "flac",
  "ogg",
  "oga",
  "opus",
  "aiff",
  "aif",
] as const;

export const SUPPORTED_EXTENSIONS: readonly string[] = [
  ...SUPPORTED_VIDEO_EXTENSIONS,
  ...SUPPORTED_AUDIO_EXTENSIONS,
];

export const APP_NAME = "Parebyte";
export const APP_ID = "com.parebyte.app";
export const MEDIA_SCHEME = "parebyte";
export const MEDIA_HOST = "media";
