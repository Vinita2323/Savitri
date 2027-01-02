import express from 'express';
import { simpleRateLimit } from '../middleware/simpleRateLimit.js';
import { getRegistrationCities, getEligibleBrands } from '../controllers/brandController.js';
import { getStorefrontBrands, getBrandCatalog } from '../controllers/publicBrandCatalogController.js';

const router = express.Router();

// Public (pre-registration) brand discovery. Returns only public-safe brand fields.
const limiter = simpleRateLimit({ windowMs: 60_000, max: 30 });
const storefrontLimiter = simpleRateLimit({ windowMs: 60_000, max: 90 });

router.get('/cities', limiter, getRegistrationCities);
router.get('/eligible', limiter, getEligibleBrands);
router.get('/storefront', storefrontLimiter, getStorefrontBrands);
router.get('/storefront/:brandId/catalog', storefrontLimiter, getBrandCatalog);

export default router;
