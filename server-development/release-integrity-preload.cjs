'use strict';
// Loaded by Node before the normal start.cjs entry point; no duplicated runtime.
try {
  const root = require('node:path').resolve(__dirname, '..');
  const fingerprint = require('./release-integrity.cjs').verify(root, process.env.HANI_EXPECTED_CODE_SEAL_SHA256);
  console.log('HANI_CODE_SEAL_OK=' + fingerprint);
} catch {
  // Do not print paths, source contents or runtime environment.
  console.error('HANI_CODE_INTEGRITY_FAILED; refusing to start');
  process.exit(78);
}
