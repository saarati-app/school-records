'use strict';

const { execFile } = require('node:child_process');

const MAX_PDF_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_BYTES = 512 * 1024;
const EDGE = 384;
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const BWRAP_ARGS = Object.freeze([
  '--unshare-all', '--disable-userns', '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
  '--clearenv', '--setenv', 'PATH', '/usr/bin', '--setenv', 'HOME', '/tmp',
  '--setenv', 'LC_ALL', 'C', '--setenv', 'XDG_CACHE_HOME', '/tmp',
  '--ro-bind', '/usr/lib', '/usr/lib', '--ro-bind', '/usr/lib64', '/usr/lib64',
  '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
  '--ro-bind', '/usr/bin/pdftoppm', '/usr/bin/pdftoppm',
  '--ro-bind-try', '/etc/fonts', '/etc/fonts',
  '--ro-bind-try', '/usr/share/fonts', '/usr/share/fonts',
  '--dev', '/dev', '--size', '16777216', '--tmpfs', '/tmp', '--chdir', '/tmp', '--',
  '/usr/bin/pdftoppm', '-f', '1', '-l', '1', '-scale-to', String(EDGE), '-png', '-',
]);
function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function renderIsolated(pdf) {
  return new Promise((resolve, reject) => {
    const child = execFile('/usr/bin/prlimit', [
      '--as=268435456:268435456', '--cpu=2:3', '--core=0:0', '--',
      '/usr/bin/bwrap', ...BWRAP_ARGS,
    ], {
      env: { PATH: '/usr/bin', LC_ALL: 'C' },
      encoding: 'buffer', timeout: 3500, maxBuffer: MAX_IMAGE_BYTES, killSignal: 'SIGKILL',
    }, (error, output, stderr) => {
      if (!error) return resolve(output);
      // A missing/denied sandbox never falls back to an unrestricted process.
      if (error.code === 'ENOENT' || error.code === 'EACCES' ||
          /^(?:prlimit|bwrap):/m.test(String(stderr ?? ''))) {
        return reject(fail(503, 'Thumbnail renderer unavailable'));
      }
      reject(fail(422, 'Thumbnail could not be rendered'));
    });
    child.stdin.on('error', () => {}); // The child may quit before consuming the PDF.
    child.stdin.end(pdf);
  });
}

function createRenderer(run = renderIsolated) {
  let inFlight = 0;
  return async (loadPdf) => {
    // Bound concurrent DB byte loads as well as child processes; do not queue.
    if (inFlight >= 2) throw fail(503, 'Thumbnail renderer busy');
    inFlight++;
    try {
      const pdf = await loadPdf();
      if (!Buffer.isBuffer(pdf) || pdf.length < 5 || pdf.subarray(0, 5).toString() !== '%PDF-') {
        throw fail(422, 'Invalid archived PDF');
      }
      if (pdf.length > MAX_PDF_BYTES) throw fail(413, 'Archived PDF is too large');
      const png = await run(pdf);
      if (!Buffer.isBuffer(png) || png.length < 33 || png.length > MAX_IMAGE_BYTES ||
          !png.subarray(0, 8).equals(PNG_MAGIC) || png.readUInt32BE(8) !== 13 ||
          png.toString('ascii', 12, 16) !== 'IHDR') throw fail(422, 'Invalid thumbnail image');
      const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
      if (!width || !height || width > EDGE || height > EDGE) throw fail(422, 'Invalid thumbnail image');
      return png;
    } finally {
      inFlight--;
    }
  };
}
module.exports = { createRenderer, MAX_PDF_BYTES };
