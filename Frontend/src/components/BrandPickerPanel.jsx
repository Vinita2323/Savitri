import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Loader2, MapPin, Package, Search, Store, AlertCircle, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import API from '../services/api';
import { getImageUrl } from '../utils/imageUtils';

/**
 * Brand directory & live brand catalog panel shown inside the customer header modal.
 * Users can browse all active brands, click one to view all of its sellers & products,
 * or confirm that brand as their active storefront selection.
 */
const BrandPickerPanel = ({ accentColor = '#689A2B', initialBrandId = '', onSelectBrand, onClose }) => {
  const navigate = useNavigate();
  const [brands, setBrands] = useState([]);
  const [loadingBrands, setLoadingBrands] = useState(true);
  const [brandQuery, setBrandQuery] = useState('');
  const [error, setError] = useState('');

  const [activeBrand, setActiveBrand] = useState(null);
  const [catalog, setCatalog] = useState(null); // { brand, sellers, products }
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoadingBrands(true);
    setError('');
    API.get('/brands/storefront')
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res.data?.brands) ? res.data.brands : [];
        setBrands(list);
        if (initialBrandId) {
          const hit = list.find((b) => b.brandId === initialBrandId);
          if (hit) setActiveBrand(hit);
        }
      })
      .catch((err) => {
        if (alive) setError(err.response?.data?.message || 'Could not load brands.');
      })
      .finally(() => {
        if (alive) setLoadingBrands(false);
      });
    return () => { alive = false; };
  }, [initialBrandId]);

  useEffect(() => {
    if (!activeBrand?.brandId) {
      setCatalog(null);
      return undefined;
    }
    let alive = true;
    setLoadingCatalog(true);
    setError('');
    API.get(`/brands/storefront/${encodeURIComponent(activeBrand.brandId)}/catalog`)
      .then((res) => {
        if (alive) setCatalog(res.data);
      })
      .catch((err) => {
        if (alive) setError(err.response?.data?.message || 'Could not load sellers and products for this brand.');
      })
      .finally(() => {
        if (alive) setLoadingCatalog(false);
      });
    return () => { alive = false; };
  }, [activeBrand?.brandId]);

  const filteredBrands = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter((b) =>
      `${b.name} ${b.city} ${b.state}`.toLowerCase().includes(q)
    );
  }, [brands, brandQuery]);

  const confirmActiveBrand = (brand) => {
    const b = brand || catalog?.brand || activeBrand;
    if (!b) return;
    onSelectBrand({
      isBrandSelection: true,
      brandId: b.brandId,
      brandName: b.name,
      addressType: 'BRAND',
      type: 'BRAND',
      addressLine1: b.name,
      area: b.city || b.name,
      city: b.city || '',
      state: b.state || '',
      address: b.address || [b.city, b.state].filter(Boolean).join(', ') || b.name,
      formattedAddress: b.address || [b.name, b.city, b.state].filter(Boolean).join(', '),
      latitude: b.latitude ?? 0,
      longitude: b.longitude ?? 0,
      lat: b.latitude ?? 0,
      lng: b.longitude ?? 0,
    });
    onClose();
  };

  const openPath = (path) => {
    if (activeBrand) confirmActiveBrand(activeBrand);
    else onClose();
    navigate(path);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Top Search / Back Bar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 shrink-0">
        {activeBrand ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => { setActiveBrand(null); setCatalog(null); setError(''); }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-xl px-3 py-2 cursor-pointer"
            >
              <ArrowLeft size={14} /> All Brands
            </button>
            <div className="min-w-0 flex-1 text-right">
              <div className="text-sm font-extrabold text-slate-900 truncate">{activeBrand.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {[activeBrand.city, activeBrand.state].filter(Boolean).join(', ') || 'Active Brand'}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative flex items-center bg-white border-2 rounded-2xl shadow-2xs" style={{ borderColor: accentColor }}>
            <Search size={17} className="absolute left-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={brandQuery}
              onChange={(e) => setBrandQuery(e.target.value)}
              placeholder="Search brand name or city..."
              className="w-full bg-transparent border-none py-3 pl-10 pr-4 text-[13px] font-semibold text-slate-800 outline-none placeholder:text-slate-400 placeholder:font-normal"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-red-700 text-xs shrink-0">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-[220px] max-h-[420px]">
        {!activeBrand ? (
          loadingBrands ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-400">
              <Loader2 size={24} className="animate-spin" style={{ color: accentColor }} />
              <span className="text-xs font-medium">Loading all brands...</span>
            </div>
          ) : filteredBrands.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs font-medium">
              No active brands match your search.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredBrands.map((b) => (
                <button
                  key={b.brandId}
                  type="button"
                  onClick={() => setActiveBrand(b)}
                  data-testid={`brand-option-${b.brandId}`}
                  className="w-full text-left p-3.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition-all cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 mt-0.5"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Store size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold text-slate-900 truncate">{b.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <MapPin size={11} className="shrink-0" />
                        <span>{[b.city, b.state].filter(Boolean).join(', ') || 'Store location'}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 text-[10.5px] font-bold">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {b.sellerCount} Seller{b.sellerCount === 1 ? '' : 's'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                          {b.productCount} Product{b.productCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={17} className="text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )
        ) : loadingCatalog ? (
          <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-400">
            <Loader2 size={24} className="animate-spin" style={{ color: accentColor }} />
            <span className="text-xs font-medium">Loading sellers &amp; products for {activeBrand.name}...</span>
          </div>
        ) : catalog ? (
          <>
            {/* Sellers Section */}
            <div className="space-y-2">
              <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Store size={14} style={{ color: accentColor }} />
                Sellers ({catalog.sellers.length})
              </h3>
              {catalog.sellers.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                  No approved sellers under this brand yet.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {catalog.sellers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openPath(`/store/${s.id}`)}
                      className="w-full text-left p-3 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30 transition-all cursor-pointer flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {s.storeLogo ? (
                          <img
                            src={getImageUrl(s.storeLogo)}
                            alt={s.businessName}
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                            <Store size={16} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{s.businessName}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {[s.area, s.city].filter(Boolean).join(', ') || s.businessType}
                            {s.categories?.length > 0 ? ` · ${s.categories.slice(0, 3).join(', ')}` : ''}
                          </div>
                        </div>
                      </div>
                      <ChevronRight size={15} className="text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Products Section */}
            <div className="space-y-2">
              <h3 className="m-0 text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Package size={14} style={{ color: accentColor }} />
                Products ({catalog.products.length})
              </h3>
              {catalog.products.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                  No published in-stock products under this brand yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {catalog.products.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openPath(`/product/${p.id}`)}
                      className="text-left p-2.5 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30 transition-all cursor-pointer flex items-center gap-2.5 min-w-0"
                    >
                      {p.mainImage ? (
                        <img
                          src={getImageUrl(p.mainImage)}
                          alt={p.name}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                          <Package size={18} />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 line-clamp-1">{p.name}</div>
                        <div className="text-[10.5px] text-slate-500 truncate">{p.sellerName}{p.category ? ` · ${p.category}` : ''}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-xs font-extrabold text-emerald-700">₹{p.salePrice}</span>
                          {p.mrp > p.salePrice && (
                            <span className="text-[10px] text-slate-400 line-through">₹{p.mrp}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Footer Confirm Brand Button */}
      {activeBrand && (
        <div className="p-4 bg-white border-t border-slate-100 shrink-0">
          <button
            type="button"
            onClick={() => confirmActiveBrand(activeBrand)}
            data-testid="confirm-brand-btn"
            className="w-full py-3 rounded-xl text-sm font-bold text-white shadow-md flex items-center justify-center gap-2 cursor-pointer border-none transition-all active:scale-[0.98]"
            style={{ backgroundColor: accentColor }}
          >
            <Check size={17} />
            Shop {activeBrand.name}
          </button>
        </div>
      )}
    </div>
  );
};

export default BrandPickerPanel;
