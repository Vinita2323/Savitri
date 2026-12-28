import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { shortName, sniffBill } from './billFiles.js';

/** Proof of one payment (UPI screenshot, bank slip, signed cash receipt). Private: served only through the API. */
export const RECEIPT_ROOT = path.resolve(process.env.PAYMENT_RECEIPT_STORAGE_DIR || path.join(process.cwd(), 'private_uploads', 'payment_receipts'));
export const RECEIPT_MAX = 5 * 1024 * 1024;
const ALLOWED = ['pdf', 'jpg', 'png', 'webp'];

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: RECEIPT_MAX, files: 1 } }).single('receipt');
export const receiptUploadMiddleware = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'The receipt is larger than 5 MB.' });
    return res.status(400).json({ success: false, message: 'The receipt could not be read. Send one PDF, JPG, PNG or WEBP file.' });
  });

/** Several proofs on one record (same field name, same size limit for each). */
export const PROOFS_MAX = 5;
const many = multer({ storage: multer.memoryStorage(), limits: { fileSize: RECEIPT_MAX, files: PROOFS_MAX } }).array('receipt', PROOFS_MAX);
export const proofsUploadMiddleware = (req, res, next) =>
  many(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'Each file must be 5 MB or smaller.' });
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ success: false, message: `Attach at most ${PROOFS_MAX} files.` });
    return res.status(400).json({ success: false, message: 'The files could not be read. Send PDF, JPG, PNG or WEBP files.' });
  });

/** Dung purchase upload: optional dung photo (`receipt`) and optional/conditional payment bill proof (`billProof`). */
const dungFields = multer({ storage: multer.memoryStorage(), limits: { fileSize: RECEIPT_MAX, files: 2 } }).fields([
  { name: 'receipt', maxCount: 1 },
  { name: 'billProof', maxCount: 1 },
]);
export const dungUploadMiddleware = (req, res, next) =>
  dungFields(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'Each file must be 5 MB or smaller.' });
    return res.status(400).json({ success: false, message: 'The files could not be read. Send JPG, PNG, WEBP or PDF files.' });
  });

/** The real type from the file's content, or null when it is not an accepted receipt. */
export const receiptType = (buffer) => { const t = sniffBill(buffer); return t && ALLOWED.includes(t.ext) ? t : null; };

export const receiptPath = (key) => { const f = path.resolve(RECEIPT_ROOT, String(key || '')); return f.startsWith(RECEIPT_ROOT + path.sep) ? f : null; };

export const saveReceipt = async (file, type) => {
  const key = `${crypto.randomBytes(16).toString('hex')}.${type.ext}`;
  await fs.promises.mkdir(RECEIPT_ROOT, { recursive: true });
  await fs.promises.writeFile(receiptPath(key), file.buffer, { flag: 'wx' });
  return { key, name: shortName(String(file.originalname || 'receipt').replace(/[^A-Za-z0-9._ -]/g, '_')), mime: type.mime, size: file.size };
};

export const removeReceipt = (key) => fs.promises.unlink(receiptPath(key)).catch(() => {});

/** What the client is told about a receipt: never where it is stored. */
export const publicReceipt = (r) => (r?.key ? { name: r.name, mime: r.mime, size: r.size } : null);
