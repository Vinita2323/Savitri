import mongoose from 'mongoose';
import Faq from '../models/Faq.model.js';
import Brand from '../models/Brand.model.js';
import { supportBrandIdForCaller, PLATFORM_WIDE } from '../utils/supportBrand.js';

// In-memory cache for fast public FAQ delivery (5s short TTL for real-time responsiveness), one entry per brand ('' = platform only)
const cachedFaqs = new Map();
const FAQ_CACHE_TTL = 5 * 1000;
const clearFaqCache = () => cachedFaqs.clear();

// A brand's own FAQs are for its sellers and captains (customer pages are not tied to one brand)
const BRAND_CATEGORIES = ['Seller', 'Delivery Captain', 'General'];

const DEFAULT_FAQS = [
  { category: 'General', question: 'How do I place an order on Savitri?', answer: 'To place an order, browse products, add them to your cart, select your delivery address, and complete payment.' },
  { category: 'Customer', question: 'How can I track my shipment live?', answer: 'Go to your Orders section or enter your tracking ID on the Track Order page for real-time GPS tracking updates.' },
  { category: 'Seller', question: 'What is the settlement payout cycle for sellers?', answer: 'Payouts are automatically generated every Monday directly into your registered bank account.' },
  { category: 'Delivery Captain', question: 'How do I accept delivery requests?', answer: 'Toggle your status to Available in the Captain app to receive nearby instant delivery alerts.' },
  { category: 'General', question: 'What payment options are supported?', answer: 'Savitri supports credit/debit cards, UPI, net banking, wallet balances, and Cash on Delivery.' }
];

const seedDefaultFaqsIfEmpty = async () => {
  const count = await Faq.countDocuments();
  if (count === 0) {
    await Faq.insertMany(DEFAULT_FAQS);
  }
};

/** The brand the admin is working in ('' = "All Brands", where the platform-wide FAQs are edited). */
const scopeBrandId = (req) => (req.scope && !req.scope.isAll ? req.scope.brandId : '');

/** An FAQ may be changed only from its own view: platform FAQs under "All Brands", a brand's FAQs with that brand selected. */
const editableHere = (faq, req) => String(faq.brandId || '') === scopeBrandId(req);

const wrongViewMessage = (faq) => (faq.brandId
  ? 'This question belongs to one brand. Select that brand in the header drop-down to change it.'
  : 'This question is shared by all brands. Choose "All Brands" in the header drop-down to change it.');

const findFaq = async (id) => {
  if (mongoose.Types.ObjectId.isValid(id)) {
    const byId = await Faq.findById(id);
    if (byId) return byId;
  }
  return Faq.findOne({ question: id });
};

/** Adds brandName to brand FAQs for the admin list. */
const withBrandNames = async (faqs) => {
  const ids = [...new Set(faqs.map((f) => f.brandId).filter(Boolean))];
  if (!ids.length) return faqs;
  const brands = await Brand.find({ brandId: { $in: ids } }).select('brandId name city').lean();
  const names = new Map(brands.map((b) => [b.brandId, b.city ? `${b.name} (${b.city})` : b.name]));
  return faqs.map((f) => (f.brandId ? { ...f, brandName: names.get(f.brandId) || f.brandId } : f));
};

/**
 * @desc Get all active public FAQs: the platform-wide ones, plus the caller's own brand FAQs for a signed-in seller / captain
 * @route GET /api/faqs
 * @access Public (optional auth)
 */
export const getPublicFaqs = async (req, res) => {
  try {
    const brandId = await supportBrandIdForCaller(req);
    const now = Date.now();
    const hit = cachedFaqs.get(brandId);
    if (hit && now - hit.at < FAQ_CACHE_TTL) {
      return res.status(200).json({ success: true, count: hit.faqs.length, faqs: hit.faqs });
    }

    await seedDefaultFaqsIfEmpty();
    const filter = brandId
      ? { isActive: true, $or: [...PLATFORM_WIDE.$or, { brandId }] }
      : { isActive: true, ...PLATFORM_WIDE };
    const faqs = await Faq.find(filter).sort({ order: 1, createdAt: 1 }).lean();

    cachedFaqs.set(brandId, { faqs, at: now });
    res.status(200).json({ success: true, count: faqs.length, faqs });
  } catch (error) {
    console.error('Error fetching public FAQs:', error);
    res.status(500).json({ success: false, message: 'Server error fetching FAQs' });
  }
};

/**
 * @desc FAQs for Admin. "All Brands": every FAQ (platform and brand). One brand: the platform FAQs plus that brand's own.
 * @route GET /api/faqs/admin
 * @access Admin (brand-scoped)
 */
export const getAdminFaqs = async (req, res) => {
  try {
    await seedDefaultFaqsIfEmpty();
    const brandId = scopeBrandId(req);
    const filter = brandId ? { $or: [...PLATFORM_WIDE.$or, { brandId }] } : {};
    const faqs = await withBrandNames(await Faq.find(filter).sort({ order: 1, createdAt: -1 }).lean());
    res.status(200).json({
      success: true,
      count: faqs.length,
      faqs,
      scope: brandId
        ? { isAll: false, brandId, name: req.scope.brand?.name || brandId, city: req.scope.city || '' }
        : { isAll: true, brandId: '', name: 'All Brands', city: '' },
    });
  } catch (error) {
    console.error('Error fetching admin FAQs:', error);
    res.status(500).json({ success: false, message: 'Server error fetching FAQs' });
  }
};

/**
 * @desc Create new FAQ: platform-wide under "All Brands", else for the selected brand's sellers / captains
 * @route POST /api/faqs
 * @access Admin
 */
export const createFaq = async (req, res) => {
  try {
    const { question, answer, category, order, isActive } = req.body;
    if (!question || !answer) {
      return res.status(400).json({ success: false, message: 'Question and answer are required' });
    }
    const brandId = scopeBrandId(req);
    const cat = category ? String(category).trim() : 'General';
    if (brandId && !BRAND_CATEGORIES.includes(cat)) {
      return res.status(400).json({ success: false, message: 'A brand\'s own questions are for its Seller or Captain app (or General for both). Customer questions are added under "All Brands".' });
    }

    const faq = await Faq.create({
      question: question.trim(),
      answer: answer.trim(),
      category: cat,
      order: order !== undefined ? Number(order) : 0,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      brandId,
    });

    clearFaqCache();
    const [withName] = await withBrandNames([faq.toObject()]);
    res.status(201).json({ success: true, message: 'FAQ created successfully', faq: withName });
  } catch (error) {
    console.error('Error creating FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error creating FAQ' });
  }
};

/**
 * @desc Update FAQ
 * @route PUT /api/faqs/:id
 * @access Admin
 */
export const updateFaq = async (req, res) => {
  try {
    const { question, answer, category, order, isActive } = req.body;
    const faq = await findFaq(req.params.id);
    if (!faq) {
      return res.status(404).json({ success: false, message: 'FAQ not found' });
    }
    if (!editableHere(faq, req)) {
      return res.status(400).json({ success: false, code: 'BRAND_SELECTION_REQUIRED', message: wrongViewMessage(faq) });
    }
    if (category && faq.brandId && !BRAND_CATEGORIES.includes(String(category).trim())) {
      return res.status(400).json({ success: false, message: 'A brand\'s own questions are for its Seller or Captain app (or General for both).' });
    }

    if (question) faq.question = question.trim();
    if (answer) faq.answer = answer.trim();
    if (category) faq.category = category.trim();
    if (order !== undefined) faq.order = Number(order);
    if (isActive !== undefined) faq.isActive = Boolean(isActive);

    await faq.save();
    clearFaqCache();
    const [withName] = await withBrandNames([faq.toObject()]);
    res.status(200).json({ success: true, message: 'FAQ updated successfully', faq: withName });
  } catch (error) {
    console.error('Error updating FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error updating FAQ' });
  }
};

/**
 * @desc Delete FAQ
 * @route DELETE /api/faqs/:id
 * @access Admin
 */
export const deleteFaq = async (req, res) => {
  try {
    const faq = await findFaq(req.params.id);
    if (!faq) {
      return res.status(404).json({ success: false, message: 'FAQ not found' });
    }
    if (!editableHere(faq, req)) {
      return res.status(400).json({ success: false, code: 'BRAND_SELECTION_REQUIRED', message: wrongViewMessage(faq) });
    }
    await faq.deleteOne();
    clearFaqCache();

    res.status(200).json({ success: true, message: 'FAQ deleted successfully' });
  } catch (error) {
    console.error('Error deleting FAQ:', error);
    res.status(500).json({ success: false, message: 'Server error deleting FAQ' });
  }
};
