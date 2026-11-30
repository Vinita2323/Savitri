/** Bills attached to a stock purchase: several files per purchase, shared by the admin and seller sides. */

export const MAX_BILL_FILES = 10;
export const BILL_TYPES_TEXT = 'PDF, JPG, PNG, WEBP, DOC or DOCX';
export const BILL_EXT = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const of = (ext) => ({ ext, mime: BILL_EXT[`.${ext}`] });
const OLE_HEADER = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The real type of a file from its content (a renamed program is refused). Needs the whole file. */
export const sniffBill = (b) => {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return of('pdf');
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return of('jpg');
  if (b.subarray(0, 8).equals(PNG_HEADER)) return of('png');
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return of('webp');
  // Old Word: the container is shared with Excel and installers, so the Word stream must be there
  if (b.subarray(0, 8).equals(OLE_HEADER)) return b.includes(Buffer.from('WordDocument', 'utf16le')) ? of('doc') : null;
  // Word: a zip holding a Word document; files carrying macros are refused
  if (b.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') return b.includes('word/document.xml') && !b.includes('vbaProject.bin') ? of('docx') : null;
  return null;
};

/** Shortens a long file name without losing its extension. */
export const shortName = (name, max = 80) => {
  const s = String(name || 'invoice');
  if (s.length <= max) return s;
  const ext = /\.[A-Za-z0-9]{2,5}$/.exec(s)?.[0] || '';
  return s.slice(0, max - ext.length) + ext;
};

/**
 * Every bill of a purchase. `field` is what points at the stored file ('url' for sellers, 'key' for admins).
 * Purchases recorded before several files were possible only have the single `invoiceFile`.
 */
export const billsOf = (purchase, field) => {
  const list = (purchase?.invoiceFiles || []).filter((f) => f?.[field]);
  if (list.length) return list;
  return purchase?.invoiceFile?.[field] ? [purchase.invoiceFile] : [];
};
