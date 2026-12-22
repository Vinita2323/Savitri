import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import multer from 'multer';
import Employee from '../models/Employee.model.js';
import EmployeeDocument, { EMP_DOC_CATEGORIES } from '../models/EmployeeDocument.model.js';

/**
 * "My documents" of an employee.
 * - Employees see the documents they saved themselves and what they submitted at registration. Nobody else can see or open them.
 * - Files are stored outside the public uploads folder; the type comes from the file's own bytes.
 */
export const EMP_DOC_ROOT = path.resolve(process.env.EMPLOYEE_DOC_STORAGE_DIR || path.join(process.cwd(), 'private_uploads', 'employee_documents'));
export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const MAX_SELF_DOCS = 40;

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const oid = (id) => mongoose.Types.ObjectId.isValid(id);

const sniff = (b) => {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  if (b.slice(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
};

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_DOC_BYTES, files: 1 } }).single('file');
export const uploadMiddleware = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return fail(res, 413, 'The file is larger than 5 MB.');
    return fail(res, 400, 'The file could not be read. Send one PDF, JPG, PNG or WEBP file.');
  });

const safeName = (n) => String(n || 'document').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 80) || 'document';
const keyFor = (owner, ext) => path.posix.join(String(owner), `${crypto.randomBytes(16).toString('hex')}.${ext}`);
const fullPath = (key) => {
  const full = path.resolve(EMP_DOC_ROOT, key);
  return full.startsWith(EMP_DOC_ROOT + path.sep) ? full : null;
};
const removeFile = async (key) => { const f = fullPath(key); if (f) await fs.promises.unlink(f).catch(() => {}); };

const shape = (d) => ({
  id: String(d._id), source: d.source, title: d.title, category: d.category, documentNumber: d.documentNumber, expiryDate: d.expiryDate, notes: d.notes,
  fileName: d.fileName, mime: d.mime, size: d.size, uploadedAt: d.createdAt, updatedAt: d.updatedAt, uploadedByName: d.source === 'COMPANY' ? d.uploadedBy?.name || 'Company' : 'You',
});

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime());

const readFields = (b, { creating }) => {
  const out = {};
  if (b.title !== undefined || creating) {
    out.title = String(b.title || '').trim();
    if (!out.title) return { error: 'Give the document a title (for example "Aadhaar card").' };
    if (out.title.length > 120) return { error: 'The title is too long (120 characters at most).' };
  }
  if (b.category !== undefined || creating) {
    out.category = b.category || 'Other';
    if (!EMP_DOC_CATEGORIES.includes(out.category)) return { error: 'Choose a valid document type.' };
  }
  if (b.documentNumber !== undefined) out.documentNumber = String(b.documentNumber).trim().slice(0, 60);
  if (b.notes !== undefined) out.notes = String(b.notes).trim().slice(0, 500);
  if (b.expiryDate !== undefined) {
    const v = String(b.expiryDate || '').trim();
    if (v && !isDay(v)) return { error: 'The expiry date is not valid.' };
    out.expiryDate = v;
  }
  return { fields: out };
};

const storeFile = async (ownerId, file) => {
  const type = sniff(file.buffer);
  if (!type) return { error: 'Only PDF, JPG, PNG or WEBP files are accepted. This file is not one of them.' };
  const key = keyFor(ownerId, type.ext);
  const full = fullPath(key);
  await fs.promises.mkdir(path.dirname(full), { recursive: true });
  await fs.promises.writeFile(full, file.buffer, { flag: 'wx' });
  return { key, mime: type.mime, fileName: safeName(file.originalname), size: file.size, hash: crypto.createHash('sha256').update(file.buffer).digest('hex') };
};

const sendFile = async (req, res, doc) => {
  const full = fullPath(doc.fileKey);
  if (!full || !fs.existsSync(full)) return fail(res, 410, 'The stored file is missing. Please upload this document again.');
  res.setHeader('Content-Type', doc.mime);
  res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${doc.fileName.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  return fs.createReadStream(full).pipe(res);
};

// ───────────── employee side ─────────────

/** What the employee submitted at registration: links, shown read-only */
const registrationDocs = (emp) => {
  const out = [];
  if (emp.idProof?.documentUrl) out.push({ id: 'reg-id', source: 'REGISTRATION', title: emp.idProof.type || 'Identity proof', category: 'Identity proof', url: emp.idProof.documentUrl, uploadedAt: emp.createdAt, uploadedByName: 'You (at registration)' });
  (emp.additionalDocuments || []).forEach((d, i) => { if (d.url) out.push({ id: `reg-${i}`, source: 'REGISTRATION', title: d.name || d.label || 'Document', category: d.label || 'Other', url: d.url, uploadedAt: d.uploadedAt || emp.createdAt, uploadedByName: 'You (at registration)' }); });
  return out;
};

export const listMine = async (req, res) => {
  try {
    const docs = await EmployeeDocument.find({ employee: req.employee._id, source: 'SELF' }).sort({ createdAt: -1 }).lean();
    const emp = await Employee.findById(req.employee._id).select('idProof additionalDocuments createdAt').lean();
    return res.json({ success: true, documents: docs.map(shape), registration: registrationDocs(emp || {}), categories: EMP_DOC_CATEGORIES, maxBytes: MAX_DOC_BYTES, max: MAX_SELF_DOCS, today: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) });
  } catch (err) { console.error('[EmployeeDocuments] list', err); return fail(res, 500, 'Could not load your documents.'); }
};

export const addMine = async (req, res) => {
  try {
    const { fields, error } = readFields(req.body || {}, { creating: true });
    if (error) return fail(res, 400, error);
    if (!req.file) return fail(res, 400, 'Choose a file to upload (PDF, JPG, PNG or WEBP, up to 5 MB).');
    if ((await EmployeeDocument.countDocuments({ employee: req.employee._id, source: 'SELF' })) >= MAX_SELF_DOCS) return fail(res, 409, `You can keep up to ${MAX_SELF_DOCS} documents. Delete one you no longer need first.`);
    const f = await storeFile(req.employee._id, req.file);
    if (f.error) return fail(res, 400, f.error);
    let doc;
    try {
      doc = await EmployeeDocument.create({ employee: req.employee._id, brandId: req.employee.brandId || '', source: 'SELF', ...fields, fileKey: f.key, fileName: f.fileName, mime: f.mime, size: f.size, hash: f.hash, uploadedBy: { id: String(req.employee._id), name: req.employee.fullName, role: 'employee' } });
    } catch (err) { await removeFile(f.key); throw err; }
    return res.status(201).json({ success: true, document: shape(doc) });
  } catch (err) { console.error('[EmployeeDocuments] add', err); return fail(res, 500, 'Could not save the document. Please try again.'); }
};

export const updateMine = async (req, res) => {
  try {
    if (!oid(req.params.id)) return fail(res, 404, 'Document not found.');
    const doc = await EmployeeDocument.findOne({ _id: req.params.id, employee: req.employee._id, source: 'SELF' });
    if (!doc) return fail(res, 404, 'Document not found.');
    const { fields, error } = readFields(req.body || {}, { creating: false });
    if (error) return fail(res, 400, error);
    let oldKey = null; let newKey = null;
    if (req.file) {
      const f = await storeFile(req.employee._id, req.file);
      if (f.error) return fail(res, 400, f.error);
      newKey = f.key; oldKey = doc.fileKey;
      Object.assign(doc, { fileKey: f.key, fileName: f.fileName, mime: f.mime, size: f.size, hash: f.hash });
    }
    Object.assign(doc, fields);
    try { await doc.save(); } catch (err) { if (newKey) await removeFile(newKey); throw err; }
    if (oldKey) await removeFile(oldKey);
    return res.json({ success: true, document: shape(doc) });
  } catch (err) { console.error('[EmployeeDocuments] update', err); return fail(res, 500, 'Could not update the document.'); }
};

export const deleteMine = async (req, res) => {
  try {
    if (!oid(req.params.id)) return fail(res, 404, 'Document not found.');
    const doc = await EmployeeDocument.findOne({ _id: req.params.id, employee: req.employee._id, source: 'SELF' });
    if (!doc) return fail(res, 404, 'Document not found.');
    await doc.deleteOne();
    await removeFile(doc.fileKey);
    return res.json({ success: true });
  } catch (err) { console.error('[EmployeeDocuments] delete', err); return fail(res, 500, 'Could not delete the document.'); }
};

export const fileMine = async (req, res) => {
  try {
    if (!oid(req.params.id)) return fail(res, 404, 'Document not found.');
    const doc = await EmployeeDocument.findOne({ _id: req.params.id, employee: req.employee._id, source: 'SELF' }).lean();
    if (!doc) return fail(res, 404, 'Document not found.');
    return sendFile(req, res, doc);
  } catch (err) { console.error('[EmployeeDocuments] file', err); return fail(res, 500, 'Could not open the document.'); }
};
