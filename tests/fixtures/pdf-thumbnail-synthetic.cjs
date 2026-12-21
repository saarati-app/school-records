'use strict';

// Deterministic, original, data-free fixtures. No renderer or school DB required.
const { createHash } = require('node:crypto');
const COLORS = Object.freeze({
  red: [1, 0, 0],
  blue: [0, 0, 1],
  green: [0, 0.65, 0],
});
function pdf(pages) {
  const objects = [];
  const put = (n, s) => { objects[n] = s; };
  const font = 3 + pages.length * 2;
  put(1, '<< /Type /Catalog /Pages 2 0 R >>');
  put(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' +
    pages.map((_, i) => (3 + i * 2) + ' 0 R').join(' ') + '] >>');
  for (const [i, p] of pages.entries()) {
    const n = 3 + i * 2;
    const [w, h] = p.size || [240, 160];
    const fill = COLORS[p.color].join(' ');
    const stream = 'q\n' + fill + ' rg\n0 0 ' + w + ' ' + h +
      ' re f\nQ\nBT /F1 14 Tf 1 1 1 rg 20 20 Td (' + p.label + ') Tj ET\n';
    put(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h +
      '] /Rotate ' + (p.rotate || 0) + ' /Resources << /Font << /F1 ' + font +
      ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>');
    put(n + 1, '<< /Length ' + Buffer.byteLength(stream, 'ascii') +
      ' >>\nstream\n' + stream + 'endstream');
  }
  put(font, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let body = '%PDF-1.4\n';
  const offsets = [];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = Buffer.byteLength(body, 'ascii');
    body += n + ' 0 obj\n' + objects[n] + '\nendobj\n';
  }
  const startxref = Buffer.byteLength(body, 'ascii');
  body += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' +
    startxref + '\n%%EOF\n';
  return Buffer.from(body, 'ascii');
}

const specs = Object.freeze({
  version1: { pages: [{ color: 'red', label: 'VERSION 1 PAGE 1' }, { color: 'blue', label: 'VERSION 1 PAGE 2' }], firstPage: 'red', firstPageSize: [240,160] },
  version2: { pages: [{ color: 'green', label: 'VERSION 2 PAGE 1' }, { color: 'blue', label: 'VERSION 2 PAGE 2' }], firstPage: 'green', firstPageSize: [240,160] },
  rotated: { pages: [{ color: 'red', label: 'ROTATED PAGE', rotate: 90 }], firstPage: 'red', firstPageSize: [160,240] },
  enormousPage: { pages: [{ color: 'blue', label: 'LARGE PAGE', size: [14400,14400] }], firstPage: 'blue', firstPageSize: [14400,14400] },
});

function fixture(name) {
  if (name === 'malformed') return { bytes: Buffer.from('%PDF-1.4\nmissing body and trailer\n'), expected: { valid: false } };
  const spec = Object.prototype.hasOwnProperty.call(specs, name) && specs[name];
  if (!spec) throw new RangeError('Unknown synthetic PDF fixture');
  const bytes = pdf(spec.pages);
  return { bytes, expected: { valid: true, pageCount: spec.pages.length, firstPage: spec.firstPage, firstPageSize: [...spec.firstPageSize], sha256: createHash('sha256').update(bytes).digest('hex') } };
}
module.exports = { fixture };
