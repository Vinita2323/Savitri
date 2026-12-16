/**
 * A seller can raise the stock of an existing product only by recording a Stock Purchase, so every increase has a supplier,
 * price and date. Editing a product may keep or lower the stock (wrong count, damaged goods), never raise it.
 */
import { getEffectiveStock } from './productStock.js';

export const STOCK_RAISE_MESSAGE = 'Stock can only be increased from Stock Purchases, so that the supplier and price are recorded. Here you can keep or lower it. If it changed while you were editing, reload the page.';

const findVariant = (list, v) =>
  list.find((x) => v._id && x._id && String(x._id) === String(v._id)) || list.find((x) => v.sku && x.sku === v.sku);

/** Would saving `update` (stock and / or variants) on top of `product` add stock? */
export const raisesStock = (product, update = {}) => {
  const total = getEffectiveStock(product);
  if (update.stock !== undefined && update.stock !== null && Number(update.stock) > total) return true;
  if (!Array.isArray(update.variants) || update.variants.length === 0) return false;

  // the variants together must not hold more than before, and no existing variant may go up
  const before = Array.from(product.variants || []);
  if (getEffectiveStock({ hasVariants: true, variants: update.variants }) > total) return true;
  return update.variants.some((v) => {
    const old = findVariant(before, v);
    return Boolean(old) && Number(v.stock || 0) > Number(old.stock || 0);
  });
};
