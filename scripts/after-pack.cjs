'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * electron-builder hook: verify bundled tools and keep them executable.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;
  const resourcesDir = path.join(context.appOutDir, 'resources');
  for (const name of ['ffmpeg', 'ffprobe']) {
    const binary = path.join(resourcesDir, 'bin', name);
    if (!fs.existsSync(binary)) {
      throw new Error(`Packaging check failed: missing bundled ${name} at ${binary}`);
    }
    fs.chmodSync(binary, 0o755);
  }
  const localesDir = path.join(resourcesDir, 'locales');
  for (const locale of ['en.json', 'ar.json']) {
    const localePath = path.join(localesDir, locale);
    if (!fs.existsSync(localePath)) {
      throw new Error(`Packaging check failed: missing locale file at ${localePath}`);
    }
  }
};
