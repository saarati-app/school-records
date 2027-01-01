'use strict';
// Seal precisely the clean image's /app tree; never read mounted TLS credentials.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const MANIFEST = '.hani-code-seal.json';
const EXCLUDED = new Set([MANIFEST, '.hani-tls']);
const SHA256 = /^[0-9a-f]{64}$/;
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function fileDigest(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const hash = crypto.createHash('sha256'), buf = Buffer.allocUnsafe(128 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
function scan(root) {
  root = path.resolve(root);
  if (!fs.lstatSync(root).isDirectory()) throw Error('Application root is not a directory');
  const entries = [];
  function descend(dir, parent) {
    for (const name of fs.readdirSync(dir).sort()) {
      const rel = parent ? parent + '/' + name : name;
      if (!parent && EXCLUDED.has(name)) continue;
      const file = path.join(dir, name), info = fs.lstatSync(file), mode = info.mode & 0o7777;
      if (info.isDirectory()) { entries.push([rel, 'd', mode, info.uid, info.gid]); descend(file, rel); }
      else if (info.isFile()) entries.push([rel, 'f', mode, info.uid, info.gid, info.size, fileDigest(file)]);
      else if (info.isSymbolicLink()) {
        const target = fs.readlinkSync(file), resolved = path.resolve(dir, target);
        const targetRel = path.relative(root, resolved);
        if (path.isAbsolute(target) || !targetRel || targetRel === '..' || targetRel.startsWith('..' + path.sep) ||
            EXCLUDED.has(targetRel.split(path.sep)[0])) throw Error('Seal link escapes code tree');
        entries.push([rel, 'l', mode, info.uid, info.gid, target]);
      } else throw Error('Unexpected code-tree item');
    }
  }
  descend(root, '');
  return Buffer.from(JSON.stringify({version: 1, entries}) + '\n');
}
function seal(root) {
  const bytes = scan(root);
  fs.writeFileSync(path.join(root, MANIFEST), bytes, {flag: 'wx', mode: 0o444});
  return digest(bytes);
}
function verify(root, expected) {
  if (expected !== undefined && !SHA256.test(expected)) throw Error('Invalid independent SHA-256');
  const file = path.join(root, MANIFEST);
  if (!fs.lstatSync(file).isFile()) throw Error('Missing or invalid release seal');
  const stored = fs.readFileSync(file), actual = digest(stored);
  if (expected !== undefined && actual !== expected) throw Error('Independent release fingerprint mismatch');
  if (!scan(root).equals(stored)) throw Error('Code tree changed');
  return actual;
}
if (require.main === module) {
  try {
    const [operation, root = '/app', expected] = process.argv.slice(2);
    if (operation !== 'seal' && operation !== 'verify') throw Error('Use seal or verify');
    console.log('HANI_CODE_SEAL_SHA256=' + (operation === 'seal' ? seal(root) : verify(root, expected)));
  } catch { console.error('HANI_CODE_INTEGRITY_FAILED'); process.exitCode = 78; }
}
module.exports = {seal, verify};
