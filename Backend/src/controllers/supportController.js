import SupportSetting from '../models/SupportSetting.model.js';
import Brand from '../models/Brand.model.js';
import { supportBrandIdForCaller, PLATFORM_WIDE } from '../utils/supportBrand.js';

const DEFAULT_SETTINGS = {
  customerPhone: '+91 63774 60692',
  customerEmail: 'sreplwm@gmail.com',
  customerHours: '24/7 Priority Support',
  sellerPhone: '+91 63774 60692',
  sellerEmail: 'sreplwm@gmail.com',
  sellerHours: 'Mon - Sat (9 AM - 8 PM)',
  captainPhone: '+91 63774 60692',
  captainEmail: 'sreplwm@gmail.com',
  captainHours: '24/7 Active Dispatch Line',
  whatsappNumber: '+91 63774 60692',
  footerBrandName: 'Natural Agro Farm',
  footerTagline: 'Fresh groceries, staples and daily essentials from stores near you, delivered fast to your doorstep.',
  footerPhone: '+91 81029 14300',
  footerEmail: 'sreplwm@gmail.com',
  footerAddress: '',
  footerHours: '',
  bannerTitle: "We're here to help",
  bannerSubtitle: 'Have an issue with your order or want to share feedback? Connect with us directly.',
};

const FOOTER_FIELDS = ['footerBrandName', 'footerTagline', 'footerPhone', 'footerEmail', 'footerAddress', 'footerHours'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// What a brand may set for its own sellers and captains; everything else (customer support, website footer) stays platform-wide
const BRAND_FIELDS = ['sellerPhone', 'sellerEmail', 'sellerHours', 'captainPhone', 'captainEmail', 'captainHours'];
const PHONE_RE = /^[+\d][\d\s()-]{6,24}$/;

/** The platform-wide settings document (created with the defaults the first time). */
const loadPlatformSettings = async () => {
  let settings = await SupportSetting.findOne(PLATFORM_WIDE).lean();
  if (!settings) settings = (await SupportSetting.create({ ...DEFAULT_SETTINGS, brandId: '' })).toObject();
  const withDefaults = { ...settings };
  for (const k of FOOTER_FIELDS) if (withDefaults[k] === undefined || withDefaults[k] === null) withDefaults[k] = DEFAULT_SETTINGS[k];
  return withDefaults;
};

/** Platform settings with a brand's own seller / captain contacts laid over them (an empty brand value keeps the default). */
const effectiveSettings = async (brandId) => {
  const platform = await loadPlatformSettings();
  if (!brandId) return { settings: platform, brandOverride: null };
  const own = await SupportSetting.findOne({ brandId }).lean();
  if (!own) return { settings: { ...platform, brandId }, brandOverride: null };
  const merged = { ...platform, brandId };
  for (const k of BRAND_FIELDS) if (own[k]) merged[k] = own[k];
  const brandOverride = Object.fromEntries(BRAND_FIELDS.map((k) => [k, own[k] || '']));
  return { settings: merged, brandOverride };
};

/**
 * @desc Get support & contact settings. A signed-in seller or captain gets their brand's own contacts where the brand set them.
 * @route GET /api/support-settings
 * @access Public (optional auth)
 */
export const getSupportSettings = async (req, res) => {
  try {
    const brandId = await supportBrandIdForCaller(req);
    const { settings } = await effectiveSettings(brandId);
    res.status(200).json({ success: true, settings });
  } catch (error) {
    console.error('Error fetching support settings:', error);
    res.status(200).json({ success: true, settings: DEFAULT_SETTINGS });
  }
};

/**
 * @desc Support settings as the Admin panel edits them: the platform defaults ("All Brands") or one brand's seller / captain contacts
 * @route GET /api/support-settings/admin
 * @access Admin (brand-scoped)
 */
export const getAdminSupportSettings = async (req, res) => {
  try {
    const scope = req.scope || { isAll: true };
    const brandId = scope.isAll ? '' : scope.brandId;
    const { settings, brandOverride } = await effectiveSettings(brandId);
    res.status(200).json({
      success: true,
      settings,
      brandOverride,
      scope: scope.isAll
        ? { isAll: true, brandId: '', name: 'All Brands', city: '' }
        : { isAll: false, brandId: scope.brandId, name: scope.brand?.name || scope.brandId, city: scope.city || '' },
    });
  } catch (error) {
    console.error('Error fetching admin support settings:', error);
    res.status(500).json({ success: false, message: 'Server error fetching support settings' });
  }
};

/** Brand scope: save that brand's own seller / captain contacts only. */
const updateBrandSupportSettings = async (req, res) => {
  const brandId = req.scope.brandId;
  const values = {};
  for (const k of BRAND_FIELDS) {
    if (req.body[k] === undefined) continue;
    values[k] = String(req.body[k] ?? '').trim();
  }
  for (const k of ['sellerEmail', 'captainEmail']) {
    if (values[k] && !EMAIL_RE.test(values[k])) return res.status(400).json({ success: false, message: `${k === 'sellerEmail' ? 'Seller' : 'Captain'} support email is not a valid email address` });
  }
  for (const k of ['sellerPhone', 'captainPhone']) {
    if (values[k] && !PHONE_RE.test(values[k])) return res.status(400).json({ success: false, message: `${k === 'sellerPhone' ? 'Seller' : 'Captain'} helpline phone number is not valid` });
  }
  for (const k of ['sellerHours', 'captainHours']) {
    if (values[k] && values[k].length > 80) return res.status(400).json({ success: false, message: 'Support hours text is too long (max 80 characters)' });
  }

  let own = await SupportSetting.findOne({ brandId });
  if (!own) {
    // a new brand document holds only that brand's values: empty fields fall back to the platform default
    own = new SupportSetting({ brandId, ...Object.fromEntries(BRAND_FIELDS.map((k) => [k, ''])) });
  }
  for (const [k, v] of Object.entries(values)) own[k] = v;
  await own.save();

  const { settings, brandOverride } = await effectiveSettings(brandId);
  return res.status(200).json({
    success: true,
    message: `Seller & captain support contacts saved for ${req.scope.brand?.name || brandId}`,
    settings,
    brandOverride,
  });
};

/**
 * @desc Remove a brand's own seller / captain contacts: its sellers and captains see the platform defaults again
 * @route DELETE /api/support-settings
 * @access Admin (one brand selected)
 */
export const resetBrandSupportSettings = async (req, res) => {
  try {
    if (!req.scope || req.scope.isAll) {
      return res.status(400).json({ success: false, code: 'BRAND_SELECTION_REQUIRED', message: 'Select a brand in the header drop-down first.' });
    }
    await SupportSetting.deleteOne({ brandId: req.scope.brandId });
    const { settings } = await effectiveSettings(req.scope.brandId);
    res.status(200).json({ success: true, message: 'Brand support contacts reset to the platform defaults', settings, brandOverride: null });
  } catch (error) {
    console.error('Error resetting brand support settings:', error);
    res.status(500).json({ success: false, message: 'Server error resetting support settings' });
  }
};

/**
 * @desc Update support & contact settings: the platform defaults with "All Brands", else the selected brand's seller / captain contacts
 * @route PUT /api/support-settings
 * @access Admin
 */
export const updateSupportSettings = async (req, res) => {
  try {
    if (req.scope && !req.scope.isAll) return updateBrandSupportSettings(req, res);

    let settings = await SupportSetting.findOne(PLATFORM_WIDE);
    if (!settings) {
      settings = new SupportSetting({ ...DEFAULT_SETTINGS, brandId: '' });
    }

    const {
      customerPhone,
      customerEmail,
      customerHours,
      sellerPhone,
      sellerEmail,
      sellerHours,
      captainPhone,
      captainEmail,
      captainHours,
      whatsappNumber,
      bannerTitle,
      bannerSubtitle,
    } = req.body;

    // Website footer fields: validated before anything is saved
    const footer = {};
    for (const k of FOOTER_FIELDS) {
      if (req.body[k] === undefined) continue;
      const v = String(req.body[k] ?? '').trim();
      footer[k] = v;
    }
    if (footer.footerBrandName !== undefined && footer.footerBrandName.length === 0) return res.status(400).json({ success: false, message: 'Footer brand name cannot be empty' });
    if (footer.footerEmail !== undefined && footer.footerEmail && !EMAIL_RE.test(footer.footerEmail)) return res.status(400).json({ success: false, message: 'Footer email is not a valid email address' });
    if (footer.footerPhone !== undefined && footer.footerPhone && !/^[+\d][\d\s()-]{6,24}$/.test(footer.footerPhone)) return res.status(400).json({ success: false, message: 'Footer phone number is not valid' });
    const limits = { footerBrandName: 60, footerTagline: 240, footerPhone: 30, footerEmail: 120, footerAddress: 300, footerHours: 80 };
    for (const [k, v] of Object.entries(footer)) if (v.length > limits[k]) return res.status(400).json({ success: false, message: `${k} is too long (max ${limits[k]} characters)` });
    for (const [k, v] of Object.entries(footer)) settings[k] = v;

    if (customerPhone !== undefined) settings.customerPhone = customerPhone.trim();
    if (customerEmail !== undefined) settings.customerEmail = customerEmail.trim();
    if (customerHours !== undefined) settings.customerHours = customerHours.trim();
    if (sellerPhone !== undefined) settings.sellerPhone = sellerPhone.trim();
    if (sellerEmail !== undefined) settings.sellerEmail = sellerEmail.trim();
    if (sellerHours !== undefined) settings.sellerHours = sellerHours.trim();
    if (captainPhone !== undefined) settings.captainPhone = captainPhone.trim();
    if (captainEmail !== undefined) settings.captainEmail = captainEmail.trim();
    if (captainHours !== undefined) settings.captainHours = captainHours.trim();
    if (whatsappNumber !== undefined) settings.whatsappNumber = whatsappNumber.trim();
    if (bannerTitle !== undefined) settings.bannerTitle = bannerTitle.trim();
    if (bannerSubtitle !== undefined) settings.bannerSubtitle = bannerSubtitle.trim();

    await settings.save();

    res.status(200).json({
      success: true,
      message: 'Support settings updated successfully',
      settings,
    });
  } catch (error) {
    console.error('Error updating support settings:', error);
    res.status(500).json({ success: false, message: 'Server error updating support settings' });
  }
};
