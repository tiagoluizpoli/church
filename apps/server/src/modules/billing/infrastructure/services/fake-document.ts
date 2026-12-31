import type { FakeDocumentInput } from './fake-document.types';

/** A short page: the receipt or slip of a payment nobody really made. */
const PAGE_BOX = '[0 0 420 240]';

/**
 * A one-page PDF as a `data:` link: the fake has no site to serve one from,
 * and a link that opens nothing can't be tried on a developer's machine.
 */
export function fakeDocumentUrl({ lines }: FakeDocumentInput): string {
  const text = lines
    .map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`)
    .join(' ');
  const stream = `BT /F1 12 Tf 20 TL 24 200 Td ${text} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox ${PAGE_BOX} /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  const size = objects.length + 1;
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join('')}`;
  const end = `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`;
  const pdf = Buffer.from(file + table + end, 'latin1').toString('base64');
  return `data:application/pdf;base64,${pdf}`;
}
