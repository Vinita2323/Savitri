import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { BILL_TYPES_TEXT, shortName, sniffBill } from './billFiles.js';

/** A vendor's papers (GST certificate, PAN ...). Private: served only through the API. */
export const VENDOR_DOC_ROOT = path.resolve(process.env.VENDOR_DOC_STORAGE_DIR || path.join(process.cwd(), 'private_uploads', 'vendor_documents'));
export const VENDOR_DOC_MAX = 5 * 1024 * 1024;
export const MAX_VENDOR_DOCS = 10;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: VENDOR_DOC_MAX, files: 1 } }).single('file');
export const vendorDocUploadMiddleware = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'The file is larger than 5 MB.' });
    return res.status(400).json({ success: false, message: `The file could not be read. Send one ${BILL_TYPES_TEXT} file.` });
  });

export const vendorDocPath = (key) => { const f = path.resolve(VENDOR_DOC_ROOT, String(key || '')); return f.startsWith(VENDOR_DOC_ROOT + path.sep) ? f : null; };

/** Stores the file and returns what to keep on the vendor, or null when its content is not an accepted type. */
export const saveVendorDoc = async (file) => {
  const type = sniffBill(file.buffer);
  if (!type) return null;
  const key = `${crypto.randomBytes(16).toString('hex')}.${type.ext}`;
  await fs.promises.mkdir(VENDOR_DOC_ROOT, { recursive: true });
  await fs.promises.writeFile(vendorDocPath(key), file.buffer, { flag: 'wx' });
  return { key, name: shortName(String(file.originalname || 'document').replace(/[^A-Za-z0-9._ -]/g, '_')), mime: type.mime, size: file.size };
};

export const removeVendorDoc = (key) => fs.promises.unlink(vendorDocPath(key)).catch(() => {});
