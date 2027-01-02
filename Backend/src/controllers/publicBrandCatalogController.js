import Brand from '../models/Brand.model.js';
import Seller from '../models/Seller.model.js';
import Product from '../models/Product.model.js';
import { getEffectiveStock } from '../utils/productStock.js';
import { isPlaceholderImage } from '../utils/productImage.js';

const APPROVED_SELLER_FILTER = {
  $or: [{ status: 'approved' }, { accountStatus: 'approved' }],
  status: { $nin: ['rejected', 'suspended'] },
  accountStatus: { $nin: ['rejected', 'suspended'] },
};

const PUBLIC_PRODUCT_BASE = {
  status: 'Published',
  isPublished: { $ne: false },
  adminBlocked: { $ne: true },
  stock: { $gt: 0 },
};

/**
 * GET /api/brands/storefront
 * Lists all active brands with public seller & published product counts (no N+1 queries).
 */
export const getStorefrontBrands = async (req, res) => {
  try {
    const brands = await Brand.find({ status: 'Active' })
      .select('brandId name city state address location')
      .sort({ name: 1 })
      .lean();

    if (!brands.length) {
      return res.json({ success: true, count: 0, brands: [] });
    }

    const brandIds = brands.map((b) => b.brandId).filter(Boolean);
    const sellers = await Seller.find({ ...APPROVED_SELLER_FILTER, brandId: { $in: brandIds } })
      .select('_id brandId')
      .lean();

    const sellerCountByBrand = new Map();
    const sellerBrandById = new Map();
    for (const s of sellers) {
      sellerCountByBrand.set(s.brandId, (sellerCountByBrand.get(s.brandId) || 0) + 1);
      sellerBrandById.set(String(s._id), s.brandId);
    }

    const sellerObjectIds = sellers.map((s) => s._id);
    const prodCounts = sellerObjectIds.length
      ? await Product.aggregate([
          {
            $match: {
              sellerId: { $in: sellerObjectIds },
              ...PUBLIC_PRODUCT_BASE,
              salePrice: { $gt: 0 },
            },
          },
          { $group: { _id: '$sellerId', count: { $sum: 1 } } },
        ])
      : [];

    const productCountByBrand = new Map();
    for (const row of prodCounts) {
      const bId = sellerBrandById.get(String(row._id));
      if (bId) productCountByBrand.set(bId, (productCountByBrand.get(bId) || 0) + row.count);
    }

    const result = brands.map((b) => {
      const coords = Array.isArray(b.location?.coordinates) ? b.location.coordinates : [];
      return {
        _id: String(b._id),
        brandId: b.brandId,
        name: b.name,
        city: b.city || '',
        state: b.state || '',
        address: b.address || '',
        longitude: coords.length >= 2 ? Number(coords[0]) : null,
        latitude: coords.length >= 2 ? Number(coords[1]) : null,
        sellerCount: sellerCountByBrand.get(b.brandId) || 0,
        productCount: productCountByBrand.get(b.brandId) || 0,
      };
    });

    return res.json({ success: true, count: result.length, brands: result });
  } catch (err) {
    console.error('[PublicBrandCatalog] getStorefrontBrands:', err);
    return res.status(500).json({ success: false, message: 'Could not load brands.' });
  }
};

/**
 * GET /api/brands/storefront/:brandId/catalog
 * Returns public-safe sellers and published in-stock products belonging to one active brand.
 */
export const getBrandCatalog = async (req, res) => {
  try {
    const brandId = String(req.params.brandId || '').trim();
    if (!brandId) return res.status(400).json({ success: false, message: 'Brand ID is required.' });

    const brand = await Brand.findOne({ brandId, status: 'Active' })
      .select('brandId name city state address location')
      .lean();
    if (!brand) return res.status(404).json({ success: false, message: 'Brand not found.' });

    const sellers = await Seller.find({ ...APPROVED_SELLER_FILTER, brandId: brand.brandId })
      .select('businessName storeLogo businessType tagline categories warehouseLocation rating reviewsCount serviceRadius isOnline')
      .sort({ businessName: 1 })
      .lean();

    const sellerIds = sellers.map((s) => s._id);
    const sellerNameById = new Map(sellers.map((s) => [String(s._id), s.businessName || 'Store']));

    const rawProducts = sellerIds.length
      ? await Product.find({
          sellerId: { $in: sellerIds },
          ...PUBLIC_PRODUCT_BASE,
        })
          .select('name category subCategory salePrice mrp stock unit mainImage seller sellerId sku hasVariants variants')
          .sort({ createdAt: -1 })
          .limit(200)
          .lean()
      : [];

    const products = rawProducts
      .filter((p) =>
        Array.isArray(p.variants) && p.variants.length
          ? p.variants.some((v) => Number(v?.price) > 0 || Number(p.salePrice) > 0)
          : Number(p.salePrice) > 0
      )
      .map((p) => ({
        _id: String(p._id),
        id: String(p._id),
        name: p.name,
        category: p.category || '',
        subCategory: p.subCategory || '',
        salePrice: Number(p.salePrice || 0),
        mrp: Number(p.mrp || p.salePrice || 0),
        stock: getEffectiveStock(p),
        unit: p.unit || '',
        mainImage: isPlaceholderImage(p.mainImage) ? '' : p.mainImage || '',
        sellerId: p.sellerId ? String(p.sellerId) : '',
        sellerName: (p.sellerId && sellerNameById.get(String(p.sellerId))) || p.seller || 'Store',
        sku: p.sku || '',
      }));

    const coords = Array.isArray(brand.location?.coordinates) ? brand.location.coordinates : [];
    return res.json({
      success: true,
      brand: {
        _id: String(brand._id),
        brandId: brand.brandId,
        name: brand.name,
        city: brand.city || '',
        state: brand.state || '',
        address: brand.address || '',
        longitude: coords.length >= 2 ? Number(coords[0]) : null,
        latitude: coords.length >= 2 ? Number(coords[1]) : null,
      },
      sellers: sellers.map((s) => ({
        _id: String(s._id),
        id: String(s._id),
        businessName: s.businessName || 'Store',
        storeLogo:
          s.storeLogo && typeof s.storeLogo === 'string' && !s.storeLogo.startsWith('data:image/')
            ? s.storeLogo
            : '',
        businessType: s.businessType || 'Retail Store',
        tagline: s.tagline || '',
        categories: Array.isArray(s.categories) ? s.categories : [],
        city: s.warehouseLocation?.city || '',
        area: s.warehouseLocation?.locality || '',
        rating: s.rating || 4.8,
        reviewsCount: s.reviewsCount || 0,
        serviceRadius: s.serviceRadius || 5,
        isOnline: Boolean(s.isOnline),
      })),
      products,
    });
  } catch (err) {
    console.error('[PublicBrandCatalog] getBrandCatalog:', err);
    return res.status(500).json({ success: false, message: 'Could not load brand catalog.' });
  }
};
