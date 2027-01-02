import React, { useState, useEffect, useRef } from 'react';
import { GST_RATES, cleanHsnInput, rateDigits, validHsn } from '../../../utils/gst';
import { 
  FileText, Upload, Tag, DollarSign, Boxes, CheckCircle, Package, Plus, ArrowLeft, ShieldCheck, RotateCcw, AlertCircle, Sparkles, Truck, ChevronDown
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { categoryService, productService, authService, bannerService } from '../../../services/authService';
import { compressAndResizeImage, isPlaceholderImage } from '../../../utils/imageUtils';
import ProductVariantBuilder from '../components/ProductVariantBuilder';

const AddProduct = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const editId = id || searchParams.get('id') || searchParams.get('edit');
  const isEditMode = Boolean(editId);
  const [loadingProduct, setLoadingProduct] = useState(isEditMode);

  // Get Logged-in Seller Info
  const [sellerInfo, setSellerInfo] = useState(() => {
    try {
      const cached = localStorage.getItem('savitri_seller_data');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });

  useEffect(() => {
    const fetchSeller = async () => {
      try {
        const res = await authService.getSellerProfile();
        if (res?.seller) setSellerInfo(res.seller);
      } catch (err) {}
    };
    fetchSeller();
  }, []);

  const defaultSellerName = sellerInfo?.businessName || sellerInfo?.ownerName || 'Seller Merchant';

  const initialData = {
    name: '',
    category: 'Groceries & Grains',
    subCategory: 'Grains & Pulses',
    brand: '',
    unitValue: '1',
    unitType: 'kg',
    description: '',
    mrp: '',
    salePrice: '',
    taxRate: '',
    hsnCode: '',
    stock: '',
    minStockLimit: '10',
    sku: '',
    seller: defaultSellerName,
    status: 'Published',
    isFeatured: false,
    isReturnable: true,
    returnWindow: '7',
    returnPolicy: '7 Days Returnable / Replacement',
    mainImage: '',
    mainImageFile: null,
    galleryImages: [],
    hasVariants: false,
    variantOptions: [],
    variants: [],
    // Shipping & package details (optional; only validated when courier shipping is enabled)
    shippingEnabled: false,
    fulfillmentType: 'INSTANT',
    weightKg: '',
    length: '',
    breadth: '',
    height: '',
    countryOfOrigin: '',
    isFragile: false,
    requiresSpecialHandling: false
  };


  const [formData, setFormData] = useState(initialData);
  const [shipOpen, setShipOpen] = useState(false);

  // Courier shipping needs weight + all three dimensions; mirrors the backend rule
  const shippingProblems = (() => {
    const wantsCourier = formData.shippingEnabled && formData.fulfillmentType !== 'INSTANT';
    if (!wantsCourier) return [];
    const bad = (v) => !(Number(v) > 0);
    const p = [];
    if (bad(formData.weightKg)) p.push('Weight (kg) must be greater than 0');
    if (bad(formData.length)) p.push('Length (cm) must be greater than 0');
    if (bad(formData.breadth)) p.push('Breadth (cm) must be greater than 0');
    if (bad(formData.height)) p.push('Height (cm) must be greater than 0');
    if (!/^\d{4,8}$/.test(String(formData.hsnCode || '').trim())) p.push('HSN code (4 to 8 digits) is required');
    return p;
  })();

  // Stock as saved. When editing, stock can be kept or lowered here; it is added only through Stock Purchases.
  const [savedStock, setSavedStock] = useState({ total: 0, hasVariants: false, variants: {} });
  const [variantStock, setVariantStock] = useState({}); // quantities typed per variant
  const variantKey = (v) => String(v._id || v.sku || v.title);
  const stockOfVariant = (v) => {
    const key = variantKey(v);
    return variantStock[key] ?? String(savedStock.variants[key] ?? 0);
  };
  const variantTotal = () => (formData.variants || []).reduce((sum, v) => sum + (v.active === false ? 0 : Math.max(0, Number(stockOfVariant(v)) || 0)), 0);

  // Fetch product to edit if in Edit Mode
  useEffect(() => {
    if (!editId) return;

    let isMounted = true;
    const fetchProductToEdit = async () => {
      setLoadingProduct(true);
      try {
        let prod = null;
        try {
          const res = await productService.getProductById(editId);
          if (res?.product) prod = res.product;
          else if (res?.data) prod = res.data;
        } catch (e) {
          console.warn('Backend getProductById error, fallback to local:', e.message);
        }

        if (!prod) {
          const localProds = JSON.parse(localStorage.getItem('savitri_custom_products') || '[]');
          prod = localProds.find(p => (p._id && p._id === editId) || p.id === editId || p.sku === editId);
        }

        if (prod && isMounted) {
          const loadedVariants = Array.isArray(prod.variants) ? prod.variants : [];
          setSavedStock({
            total: Number(prod.stock) || 0,
            hasVariants: Boolean(prod.hasVariants || loadedVariants.length > 0),
            variants: Object.fromEntries(loadedVariants.map((v) => [variantKey(v), Number(v.stock) || 0])),
          });
          setVariantStock({});
          setFormData({
            name: prod.name || '',
            category: prod.category || 'Groceries & Grains',
            subCategory: prod.subCategory || '',
            brand: prod.brand || '',
            unitValue: String(prod.unitValue || (prod.unit ? prod.unit.split(' ')[0] : '1')),
            unitType: String(prod.unitType || (prod.unit ? prod.unit.split(' ')[1] : 'kg')),
            description: prod.description || '',
            mrp: prod.mrp !== undefined ? String(prod.mrp) : '',
            salePrice: prod.salePrice !== undefined ? String(prod.salePrice) : (prod.price !== undefined ? String(prod.price) : ''),
            taxRate: rateDigits(prod.taxRate) ? `${rateDigits(prod.taxRate)}%` : '',
            hsnCode: prod.hsnCode || '',
            stock: prod.stock !== undefined ? String(prod.stock) : '',
            minStockLimit: prod.minStockLimit !== undefined ? String(prod.minStockLimit) : '10',
            sku: prod.sku || prod.id || '',
            seller: prod.seller || defaultSellerName,
            status: prod.status || 'Published',
            isFeatured: Boolean(prod.isFeatured),
            isReturnable: prod.isReturnable !== undefined ? Boolean(prod.isReturnable) : true,
            returnWindow: String(prod.returnWindow || '7'),
            returnPolicy: prod.returnPolicy || '7 Days Returnable / Replacement',
            mainImage: [prod.mainImage, prod.image].find((x) => x && !isPlaceholderImage(x)) || '',
            mainImageFile: null,
            galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
            hasVariants: Boolean(prod.hasVariants || (Array.isArray(prod.variants) && prod.variants.length > 0)),
            variantOptions: Array.isArray(prod.variantOptions) ? prod.variantOptions : [],
            variants: Array.isArray(prod.variants) ? prod.variants : [],
            shippingEnabled: Boolean(prod.shippingEnabled),
            fulfillmentType: prod.fulfillmentType || 'INSTANT',
            weightKg: prod.weightKg ? String(prod.weightKg) : '',
            length: prod.length ? String(prod.length) : '',
            breadth: prod.breadth ? String(prod.breadth) : '',
            height: prod.height ? String(prod.height) : '',
            countryOfOrigin: prod.countryOfOrigin || '',
            isFragile: Boolean(prod.isFragile),
            requiresSpecialHandling: Boolean(prod.requiresSpecialHandling)
          });
          if (prod.shippingEnabled || (prod.fulfillmentType && prod.fulfillmentType !== 'INSTANT')) setShipOpen(true);

          if (Array.isArray(prod.homeSections) && prod.homeSections.length > 0) {
            setSelectedHomeSections(prod.homeSections);
          }
        }
      } catch (err) {
        console.error('Failed to load product for editing:', err);
      } finally {
        if (isMounted) setLoadingProduct(false);
      }
    };

    fetchProductToEdit();
    return () => { isMounted = false; };
  }, [editId]);

  // Dynamic Categories State
  const [dynamicCategoryMap, setDynamicCategoryMap] = useState({});
  const [registeredCategories, setRegisteredCategories] = useState([]);

  useEffect(() => {
    const fetchRegisteredCategories = async () => {
      try {
        const res = await categoryService.getCategories();
        if (res && res.categories && res.categories.length > 0) {
          const flat = res.categories;
          const map = {};
          const idToName = {};
          
          flat.forEach(c => {
            idToName[c._id] = c.name;
            if (!c.parent) {
              map[c.name] = [];
            }
          });
          
          flat.forEach(c => {
            if (c.parent) {
              const parentName = idToName[c.parent];
              if (parentName && map[parentName]) {
                map[parentName].push(c.name);
              }
            }
          });
          
          setDynamicCategoryMap(map);
          const keys = Object.keys(map);
          setRegisteredCategories(keys);
          
          if (keys.length > 0) {
            const firstCat = keys[0];
            const firstSub = map[firstCat].length > 0 ? map[firstCat][0] : 'None';
            setFormData(prev => {
              if (isEditMode && prev.name) {
                return prev;
              }
              return {
                ...prev,
                category: prev.category && map[prev.category] ? prev.category : firstCat,
                subCategory: prev.category && map[prev.category] ? (map[prev.category].length > 0 ? map[prev.category][0] : 'None') : firstSub
              };
            });
          }
        }
      } catch (err) {
        console.warn('Using registered category catalog fallback:', err.message);
      }
    };
    fetchRegisteredCategories();
  }, [isEditMode]);

  const handleCategorySelectChange = (newCategory) => {
    const availableSubs = dynamicCategoryMap[newCategory] || [];
    setFormData(prev => ({
      ...prev,
      category: newCategory,
      subCategory: availableSubs.length > 0 ? availableSubs[0] : 'None'
    }));
  };

  const currentSubCategories = dynamicCategoryMap[formData.category] || [];
  const displaySubCategories = currentSubCategories.length > 0 ? currentSubCategories : ['None'];

  // Homepage Sections Selection
  const [selectedHomeSections, setSelectedHomeSections] = useState(['flash_sale', 'bestseller']);
  const [toast, setToast] = useState(null); // { message, type: 'success' | 'error' | 'info' }
  const toastTimerRef = useRef(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdSuccessModal, setCreatedSuccessModal] = useState(null);

  const fileInputRef = useRef(null);
  const multipleFileInputRef = useRef(null);
  const taxRateRef = useRef(null);
  const hsnCodeRef = useRef(null);

  // Customer Home only loads flash_sale + bestseller — keep picker in sync
  const availableSections = [
    { id: 'flash_sale', name: 'Flash Sale', description: 'Limited-time deals with countdown timer', badge: 'Flash Sale' },
    { id: 'bestseller', name: 'Bestseller', description: 'Showcase in Top Bestseller carousel cards', badge: 'Bestseller' },
  ];

  const toggleHomeSection = (sectionId) => {
    setSelectedHomeSections(prev => 
      prev.includes(sectionId) 
        ? prev.filter(id => id !== sectionId)
        : [...prev, sectionId]
    );
  };

  const showToast = (message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), type === 'error' ? 6000 : 4000);
  };

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const resetForm = () => {
    setFormData({
      ...initialData,
      seller: defaultSellerName
    });
    setFieldErrors({});
    setSubmitError('');
    setCreatedSuccessModal(null);
  };

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const [uploadingImage, setUploadingImage] = useState(false);

  const handleMultipleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    const maxFiles = files.slice(0, 3);
    
    setUploadingImage(true);
    showToast(`Optimizing & uploading ${maxFiles.length} gallery image(s)...`, 'info');

    for (const file of maxFiles) {
      try {
        const compressed = await compressAndResizeImage(file, 1000, 1000, 0.75);
        if (compressed) {
          let finalUrl = compressed.dataUrl;
          try {
            const formDataUpload = new FormData();
            formDataUpload.append('image', compressed.file || file);
            const uploadRes = await bannerService.uploadImage(formDataUpload, 'products');
            if (uploadRes?.imageUrl || uploadRes?.filePath) {
              finalUrl = uploadRes.imageUrl || uploadRes.filePath;
            }
          } catch (uploadErr) {
            console.warn('Direct upload fallback to compressed image:', uploadErr.message);
          }

          setFormData(prev => {
            const newGallery = [...(prev.galleryImages || [])];
            if (newGallery.length < 3) {
              newGallery.push(finalUrl);
            }
            return { ...prev, galleryImages: newGallery };
          });
        }
      } catch (err) {
        console.error('Error processing gallery image:', err);
      }
    }
    setUploadingImage(false);
    showToast(`${maxFiles.length} gallery image(s) processed!`, 'success');
  };

  const removeGalleryImage = (indexToRemove) => {
    setFormData(prev => ({
      ...prev,
      galleryImages: prev.galleryImages.filter((_, idx) => idx !== indexToRemove)
    }));
  };

  const handleDeviceFileUpload = async (e, field) => {
    const file = e.target.files && e.target.files[0];
    if (file) {
      try {
        setUploadingImage(true);
        showToast(`Optimizing & uploading "${file.name}"...`, 'info');
        const compressed = await compressAndResizeImage(file, 1000, 1000, 0.75);
        if (compressed) {
          let finalUrl = compressed.dataUrl;
          try {
            const formDataUpload = new FormData();
            formDataUpload.append('image', compressed.file || file);
            const uploadRes = await bannerService.uploadImage(formDataUpload, 'products');
            if (uploadRes?.imageUrl || uploadRes?.filePath) {
              finalUrl = uploadRes.imageUrl || uploadRes.filePath;
            }
          } catch (uploadErr) {
            console.warn('Direct upload fallback to compressed image:', uploadErr.message);
          }

          setFormData(prev => ({
            ...prev,
            [field]: finalUrl,
            [`${field}File`]: file.name
          }));
          showToast(`Image "${file.name}" uploaded successfully!`, 'success');
        }
      } catch (err) {
        console.error('Error uploading image:', err);
        showToast('Error optimizing image. Please try another file.', 'error');
      } finally {
        setUploadingImage(false);
      }
    }
  };

  const handleFormSubmit = async (e, statusToSave = 'Published') => {
    e.preventDefault();
    setSubmitError('');

    // Validate all mandatory fields together so every missing field is highlighted
    const errors = {};
    if (!rateDigits(formData.taxRate)) {
      errors.taxRate = 'Select the GST tax rate for this product.';
    }
    if (!validHsn(String(formData.hsnCode || '').trim())) {
      errors.hsnCode = 'Enter a valid HSN code (4 to 8 digits).';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const summary = [
        errors.taxRate ? 'GST Rate' : null,
        errors.hsnCode ? 'HSN Code (4–8 digits)' : null,
      ].filter(Boolean).join(' and ');
      const msg = `Please complete required field${Object.keys(errors).length > 1 ? 's' : ''}: ${summary}.`;
      setSubmitError(msg);
      showToast(msg, 'error');
      const targetRef = errors.taxRate ? taxRateRef : hsnCodeRef;
      targetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetRef.current?.focus();
      return;
    }
    setFieldErrors({});

    if (shippingProblems.length > 0) {
      setShipOpen(true);
      setSubmitError(shippingProblems[0]);
      showToast(shippingProblems[0], 'error');
      return;
    }

    // same rule as the server, checked here so the message appears before anything is sent
    if (isEditMode) {
      const usesVariants = formData.hasVariants && (formData.variants || []).length > 0;
      const wanted = usesVariants ? variantTotal() : Number(formData.stock || 0);
      const raised = usesVariants && formData.variants.some((v) => savedStock.variants[variantKey(v)] !== undefined && Number(stockOfVariant(v)) > savedStock.variants[variantKey(v)]);
      if (raised || wanted > savedStock.total) {
        const stockMsg = 'Stock can only be increased from Stock Purchases.';
        setSubmitError(stockMsg);
        showToast(stockMsg, 'error');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      let cleanMainImage = formData.mainImage;
      // a picture that is too large is left out rather than replaced by a stand-in photo
      if (typeof cleanMainImage === 'string' && cleanMainImage.startsWith('data:image/') && cleanMainImage.length > 500000) {
        cleanMainImage = '';
      }
      if (!cleanMainImage || isPlaceholderImage(cleanMainImage)) {
        cleanMainImage = '';
      }

      const finalSalePrice = Number(formData.salePrice !== '' && !isNaN(formData.salePrice) ? formData.salePrice : 0);
      const finalMrp = Number(formData.mrp !== '' && !isNaN(formData.mrp) ? formData.mrp : finalSalePrice);
      const finalStock = Number(formData.stock !== '' && !isNaN(formData.stock) ? formData.stock : 0);
      const finalSku = formData.sku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`;

      // Filter out empty options with 0 values
      const cleanVariantOptions = formData.hasVariants && Array.isArray(formData.variantOptions)
        ? formData.variantOptions.filter(o => o.name && o.name.trim() && Array.isArray(o.values) && o.values.length > 0)
        : [];

      // Sync variants with standard product price and stock (avoid heavy duplicated base64 images)
      const syncedVariants = (formData.hasVariants && Array.isArray(formData.variants))
        ? formData.variants.map(v => ({
            ...v,
            price: finalSalePrice,
            originalPrice: finalMrp,
            // a new product starts with its opening stock; an edit keeps each variant's own quantity
            stock: isEditMode ? Math.max(0, Number(stockOfVariant(v)) || 0) : finalStock,
            image: v.image || ''
          }))
        : [];

      const firstActiveVariant = (formData.hasVariants && Array.isArray(syncedVariants) && syncedVariants.length > 0)
        ? (syncedVariants.find(v => v.active !== false) || syncedVariants[0])
        : null;

      const finalVariation = formData.hasVariants && firstActiveVariant 
        ? firstActiveVariant.title 
        : `${formData.unitValue || 1} ${formData.unitType || 'kg'}`;

      const payload = {
        ...formData,
        mainImage: cleanMainImage,
        seller: formData.seller || defaultSellerName,
        sellerId: sellerInfo?._id || sellerInfo?.id,
        homeSections: selectedHomeSections,
        status: statusToSave,
        sku: finalSku,
        mrp: finalMrp,
        salePrice: finalSalePrice,
        stock: finalStock,
        hasVariants: Boolean(formData.hasVariants && cleanVariantOptions.length > 0),
        variantOptions: cleanVariantOptions,
        variants: syncedVariants
      };

      if (isEditMode) {
        if (syncedVariants.length > 0) payload.stock = variantTotal();
        // untouched stock is not sent, so sales made while the form was open are not overwritten
        else if (!savedStock.hasVariants && finalStock === savedStock.total) delete payload.stock;
        const res = await productService.updateProduct(editId, payload);
        if (!res || res.success === false) {
          throw new Error(res?.message || 'The server did not confirm the product update.');
        }
        console.log('Product updated in DB:', res);

        const updatedProd = res?.product || payload;
        const targetObj = {
          ...updatedProd,
          _id: editId,
          id: editId,
          name: formData.name,
          category: formData.category,
          subCategory: formData.subCategory,
          image: cleanMainImage,
          stock: finalStock,
          status: statusToSave,
          mrp: finalMrp,
          salePrice: finalSalePrice,
          hasVariants: Boolean(formData.hasVariants && cleanVariantOptions.length > 0),
          variantOptions: cleanVariantOptions,
          variants: syncedVariants
        };

        const existingLocal = JSON.parse(localStorage.getItem('savitri_custom_products') || '[]');
        const updatedLocal = existingLocal.map(p => 
          ((p._id && p._id === editId) || p.id === editId || p.sku === formData.sku) ? { ...p, ...targetObj } : p
        );
        localStorage.setItem('savitri_custom_products', JSON.stringify(updatedLocal));

        showToast(`Product "${formData.name || updatedProd.name}" updated successfully!`, 'success');
        setTimeout(() => {
          navigate('/seller/products');
        }, 1200);
      } else {
        const res = await productService.createProduct(payload);
        const createdProd = res?.product;
        if (!res || res.success === false || !createdProd?._id) {
          throw new Error(res?.message || 'The server did not confirm product creation. Your form has not been reset.');
        }
        console.log('Product saved to DB:', res);

        const generatedSku = createdProd.sku || finalSku;
        const newProductObj = {
          _id: createdProd._id,
          id: createdProd._id,
          name: createdProd.name || formData.name || 'New Product',
          seller: formData.seller || defaultSellerName,
          category: createdProd.category || formData.category,
          subCategory: createdProd.subCategory ?? formData.subCategory,
          image: createdProd.mainImage || formData.mainImage || '',
          galleryImages: createdProd.galleryImages || formData.galleryImages || [],
          variation: finalVariation,
          stock: createdProd.stock ?? finalStock,
          status: createdProd.status || statusToSave,
          mrp: createdProd.mrp ?? finalMrp,
          salePrice: createdProd.salePrice ?? finalSalePrice,
          sku: generatedSku,
          homeSections: selectedHomeSections,
          hasVariants: Boolean(formData.hasVariants && cleanVariantOptions.length > 0),
          variantOptions: cleanVariantOptions,
          variants: syncedVariants
        };

        const existingLocal = JSON.parse(localStorage.getItem('savitri_custom_products') || '[]');
        const updatedLocal = [newProductObj, ...existingLocal.filter(p => p.id !== newProductObj.id)];
        localStorage.setItem('savitri_custom_products', JSON.stringify(updatedLocal));

        setCreatedSuccessModal(newProductObj);
        showToast(`Product "${newProductObj.name}" saved successfully!`, 'success');
      }
    } catch (err) {
      console.error('Error saving product to backend DB:', err);
      const data = err.response?.data;
      const errMsg =
        data?.message ||
        (Array.isArray(data?.errors) && data.errors[0]) ||
        (err.message === 'Network Error'
          ? 'Network error — could not reach the server. Please check your connection and try again.'
          : err.message) ||
        'Could not save the product. Please review the form and try again.';

      // Highlight server-reported HSN / GST errors directly on the fields
      const serverFieldErrors = {};
      if (/hsn/i.test(errMsg)) serverFieldErrors.hsnCode = errMsg;
      if (/gst|tax/i.test(errMsg)) serverFieldErrors.taxRate = errMsg;
      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(prev => ({ ...prev, ...serverFieldErrors }));
        (serverFieldErrors.taxRate ? taxRateRef : hsnCodeRef).current?.focus();
      }

      // Never reset the form when saving fails
      setSubmitError(errMsg);
      showToast(errMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-16 font-sans relative w-full">
      {/* Product Creation Success Modal */}
      {createdSuccessModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5 animate-scaleUp border border-slate-100">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle size={36} />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-xl font-extrabold text-slate-900 m-0">Product Added Successfully!</h3>
              <p className="text-xs text-slate-500">The product has been saved and is now listed in your product catalog.</p>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center gap-3.5">
              <img 
                src={createdSuccessModal.image} 
                alt={createdSuccessModal.name} 
                className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0" 
              />
              <div className="space-y-0.5 flex-1 min-w-0">
                <h4 className="text-sm font-bold text-slate-900 m-0 truncate">{createdSuccessModal.name}</h4>
                <p className="text-[11px] font-mono text-slate-400 m-0">SKU: <span className="font-semibold text-slate-700">{createdSuccessModal.id}</span></p>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-xs font-extrabold text-[#F7941D]">₹{createdSuccessModal.salePrice}</span>
                  <span className="text-[10px] text-slate-400 line-through">₹{createdSuccessModal.mrp}</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-1.5 py-0.2 rounded">
                    Stock: {createdSuccessModal.stock}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button 
                type="button"
                onClick={() => navigate('/seller/products')}
                className="flex-1 px-4 py-3 bg-[#79B433] hover:bg-[#689A2B] text-white text-xs font-bold rounded-xl border-none cursor-pointer shadow-md transition-all text-center flex items-center justify-center gap-1.5"
              >
                <Package size={16} /> View Products List
              </button>
              <button 
                type="button"
                onClick={resetForm}
                className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 cursor-pointer transition-all text-center flex items-center justify-center gap-1.5"
              >
                <Plus size={16} /> Add Another Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          data-testid={`product-toast-${toast.type}`}
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 border max-w-md ${
            toast.type === 'error'
              ? 'bg-rose-950 text-rose-50 border-rose-500'
              : toast.type === 'success'
              ? 'bg-slate-900 text-white border-emerald-500'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle size={18} className="text-rose-400 shrink-0" />
          ) : toast.type === 'success' ? (
            <CheckCircle size={18} className="text-emerald-400 shrink-0" />
          ) : (
            <Sparkles size={18} className="text-sky-400 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Page Header Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">
              {isEditMode ? 'Edit Product' : 'Add New Product'}
            </h2>
            {isEditMode && (
              <span className="px-2.5 py-0.5 text-xs font-mono font-bold bg-[#79B433]/10 text-[#F7941D] rounded-full border border-[#F7941D]/20">
                {formData.sku || editId}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isEditMode 
              ? 'Modify and update product details, pricing, inventory stock, media, and homepage placement' 
              : 'Create and list new items with pricing, stock limits, media, and homepage section mapping'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isEditMode && (
            <button
              type="button"
              onClick={() => navigate('/seller/products/bulk-upload')}
              className="flex items-center gap-2 text-white font-bold text-xs bg-[#F7941D] hover:bg-[#e0850f] cursor-pointer border-none px-3.5 py-2 rounded-xl transition-all shrink-0 w-fit"
            >
              <Upload size={16} /> Upload products in bulk
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/seller/products')}
            className="flex items-center gap-2 text-slate-700 font-bold text-xs hover:text-[#F7941D] cursor-pointer border border-slate-200 bg-slate-50 px-3.5 py-2 rounded-xl transition-all shrink-0 w-fit"
          >
            <ArrowLeft size={16} /> Back to Product List
          </button>
        </div>
      </div>

      {loadingProduct && (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 shadow-sm text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-[#F7941D] border-t-transparent mb-3"></div>
          <p className="text-sm font-semibold text-slate-700">Loading product details for editing...</p>
        </div>
      )}

      <form onSubmit={(e) => handleFormSubmit(e, 'Published')} className="w-full space-y-6">
        {/* Card 1: Basic Information */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
            <FileText size={18} className="text-[#F7941D]" /> General Product Information
          </h3>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Product Name *</label>
            <input 
              type="text" 
              placeholder="e.g. Premium Organics Basmati Rice"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#F7941D]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Registered Category *</label>
              <select 
                value={formData.category}
                onChange={(e) => handleCategorySelectChange(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#F7941D]"
              >
                {registeredCategories.length > 0 ? (
                  registeredCategories.map(catName => (
                    <option key={catName} value={catName}>{catName}</option>
                  ))
                ) : (
                  <>
                    <option value="Groceries & Grains">Groceries & Grains</option>
                    <option value="Edible Oils & Ghee">Edible Oils & Ghee</option>
                    <option value="Spices & Masala">Spices & Masala</option>
                    <option value="Pulses & Rice">Pulses & Rice</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Sub-Category *</label>
              <select 
                value={formData.subCategory}
                onChange={(e) => handleInputChange('subCategory', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
              >
                {displaySubCategories.map(subName => (
                  <option key={subName} value={subName}>{subName}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Brand</label>
              <input 
                type="text" 
                placeholder="e.g. Fortune / Daawat"
                value={formData.brand}
                onChange={(e) => handleInputChange('brand', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Seller Store Name</label>
              <input
                type="text" 
                readOnly
                value={formData.seller}
                className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Product Description</label>
            <textarea 
              rows={4}
              placeholder="Write a brief overview of product freshness, origin, quality certification..."
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
            />
          </div>
        </div>

        {/* Card 2: Dynamic Product Variants System */}
        <ProductVariantBuilder 
          category={formData.category}
          basePrice={formData.salePrice}
          baseMrp={formData.mrp}
          baseStock={formData.stock}
          baseSku={formData.sku}
          productName={formData.name}
          unitValue={formData.unitValue}
          unitType={formData.unitType}
          onUnitChange={(field, val) => handleInputChange(field, val)}
          hasVariants={formData.hasVariants}
          onHasVariantsChange={(val) => handleInputChange('hasVariants', val)}
          variantOptions={formData.variantOptions}
          onVariantOptionsChange={(opts) => handleInputChange('variantOptions', opts)}
          variants={formData.variants}
          onVariantsChange={(vars) => handleInputChange('variants', vars)}
          availableImages={[formData.mainImage, ...(formData.galleryImages || [])].filter(Boolean)}
        />

        {/* Card 2: Primary Image Upload */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
            <Upload size={18} className="text-[#F7941D]" /> Product Image Upload
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Upload Primary Image from Device *</label>
              <input 
                type="file" 
                ref={fileInputRef}
                accept="image/*"
                onClick={(e) => { e.target.value = null; }}
                onChange={(e) => handleDeviceFileUpload(e, 'mainImage')}
                className="hidden"
              />
              <div 
                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                className="border-2 border-dashed border-slate-300 hover:border-[#F7941D] bg-slate-50 hover:bg-orange-50/40 rounded-2xl p-6 text-center cursor-pointer transition-all space-y-2 group"
              >
                <div className="w-12 h-12 rounded-full bg-orange-100 group-hover:bg-[#79B433] text-[#F7941D] group-hover:text-white flex items-center justify-center mx-auto transition-colors">
                  <Upload size={22} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800 group-hover:text-[#F7941D]">
                    Click to Browse or Upload Image
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">Supports PNG, JPG, WEBP from your computer device</p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Device Upload Preview</label>
              <div className="h-44 w-full rounded-2xl overflow-hidden border border-slate-200 relative group bg-slate-100 flex items-center justify-center">
                {formData.mainImage ? (
                  <>
                    <img src={formData.mainImage} alt="Uploaded Product" className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <button 
                        type="button"
                        onClick={() => fileInputRef.current && fileInputRef.current.click()}
                        className="px-3.5 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-semibold border-none cursor-pointer shadow-md"
                      >
                        Change Image
                      </button>
                    </div>
                  </>
                ) : (
                  <span className="text-xs text-slate-400 font-medium">No Image Selected</span>
                )}
              </div>
              {formData.mainImageFile && (
                <p className="text-xs font-mono text-emerald-600 font-medium mt-1">Selected file: {formData.mainImageFile}</p>
              )}
            </div>
          </div>
        </div>

        {/* Card 2.5: Product Gallery Images (Max 3) */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
            <Upload size={18} className="text-[#F7941D]" /> Product Gallery Images
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Upload up to 3 Gallery Images</label>
              <input 
                type="file" 
                ref={multipleFileInputRef}
                accept="image/*"
                multiple
                onClick={(e) => { e.target.value = null; }}
                onChange={handleMultipleFileUpload}
                className="hidden"
              />
              <div 
                onClick={() => multipleFileInputRef.current && multipleFileInputRef.current.click()}
                className="border-2 border-dashed border-slate-300 hover:border-[#F7941D] bg-slate-50 hover:bg-orange-50/40 rounded-2xl p-6 text-center cursor-pointer transition-all space-y-2 group"
              >
                <div className="w-12 h-12 rounded-full bg-orange-100 group-hover:bg-[#79B433] text-[#F7941D] group-hover:text-white flex items-center justify-center mx-auto transition-colors">
                  <Upload size={22} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-800 group-hover:text-[#F7941D]">
                    Select Multiple Images
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">Supports PNG, JPG, WEBP</p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Gallery Preview ({formData.galleryImages?.length || 0}/3)</label>
              <div className="flex flex-wrap gap-3">
                {formData.galleryImages && formData.galleryImages.length > 0 ? (
                  formData.galleryImages.map((imgBase64, idx) => (
                    <div key={idx} className="h-24 w-24 rounded-xl overflow-hidden border border-slate-200 relative group">
                      <img src={imgBase64} alt={`Gallery ${idx+1}`} className="h-full w-full object-cover" />
                      <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button 
                          type="button"
                          onClick={() => removeGalleryImage(idx)}
                          className="w-6 h-6 rounded-full bg-white text-red-600 flex items-center justify-center shadow hover:bg-red-50 hover:text-red-700 cursor-pointer border-none"
                        >
                          &times;
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="h-24 w-full rounded-xl bg-slate-50 border border-slate-200 border-dashed flex items-center justify-center text-slate-400 text-xs font-medium">
                    No gallery images uploaded
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Homepage Section Selection */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Tag size={18} className="text-[#F7941D]" /> Display on Homepage Sections
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Select one or multiple sections on the Customer App Homepage where this product will be shown.</p>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-orange-100 text-[#F7941D]">
              {selectedHomeSections.length} Selected
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            {availableSections.map(sec => {
              const isSelected = selectedHomeSections.includes(sec.id);
              return (
                <div 
                  key={sec.id}
                  onClick={() => toggleHomeSection(sec.id)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                    isSelected 
                      ? 'bg-orange-50/60 border-[#F7941D] shadow-2xs' 
                      : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input 
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {}} // Handled by parent div
                    className="mt-1 w-4 h-4 accent-[#79B433] cursor-pointer"
                  />
                  <div className="flex-1 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{sec.name}</span>
                      <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-white text-slate-600 border border-slate-200">
                        {sec.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 m-0">{sec.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 4: Pricing & Tax */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <DollarSign size={18} className="text-[#F7941D]" /> Pricing, Discounts & Taxation
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                MRP Price (₹) *
              </label>
              <input 
                type="number" 
                placeholder="95.00"
                value={formData.mrp}
                onChange={(e) => handleInputChange('mrp', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F7941D]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Selling Price (₹) *
              </label>
              <input 
                type="number" 
                placeholder="75.00"
                value={formData.salePrice}
                onChange={(e) => handleInputChange('salePrice', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#F7941D] focus:outline-none focus:border-[#F7941D]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">GST Tax Rate *</label>
              <select
                ref={taxRateRef}
                value={formData.taxRate}
                aria-invalid={Boolean(fieldErrors.taxRate)}
                onChange={(e) => handleInputChange('taxRate', e.target.value)}
                className={`w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none border ${
                  fieldErrors.taxRate
                    ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-100 focus:border-rose-600'
                    : 'bg-slate-50 border-slate-200 focus:border-[#F7941D]'
                }`}
              >
                <option value="">Select GST rate…</option>
                {GST_RATES.map((r) => <option key={r} value={`${r}%`}>{r === '0' ? '0% (Exempt)' : `${r}% GST`}</option>)}
              </select>
              {fieldErrors.taxRate && (
                <p className="mt-1 mb-0 text-xs font-medium text-rose-600 flex items-center gap-1" role="alert">
                  <AlertCircle size={13} className="shrink-0" /> {fieldErrors.taxRate}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">HSN Code *</label>
              <input
                ref={hsnCodeRef}
                type="text"
                placeholder="e.g. 0713"
                value={formData.hsnCode}
                aria-invalid={Boolean(fieldErrors.hsnCode)}
                onChange={(e) => handleInputChange('hsnCode', cleanHsnInput(e.target.value))}
                className={`w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none border ${
                  fieldErrors.hsnCode
                    ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-100 focus:border-rose-600'
                    : 'bg-slate-50 border-slate-200 focus:border-[#F7941D]'
                }`}
              />
              {fieldErrors.hsnCode && (
                <p className="mt-1 mb-0 text-xs font-medium text-rose-600 flex items-center gap-1" role="alert">
                  <AlertCircle size={13} className="shrink-0" /> {fieldErrors.hsnCode}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Shipping & Package Details (collapsible) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <button
            type="button"
            onClick={() => setShipOpen(o => !o)}
            className="w-full flex items-center justify-between gap-3 p-6 text-left cursor-pointer bg-transparent border-none"
            aria-expanded={shipOpen}
          >
            <span className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Truck size={18} className="text-[#F7941D]" /> Shipping & Package Details
              {shippingProblems.length > 0 && <span className="text-xs font-semibold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">Incomplete</span>}
            </span>
            <ChevronDown size={18} className={`text-slate-500 transition-transform ${shipOpen ? 'rotate-180' : ''}`} />
          </button>
          {shipOpen && (
            <div className="px-6 pb-6 space-y-4 border-t border-slate-100 pt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Fulfillment Type</label>
                  <select
                    value={formData.fulfillmentType}
                    onChange={(e) => handleInputChange('fulfillmentType', e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
                  >
                    <option value="INSTANT">Instant (local delivery)</option>
                    <option value="STANDARD">Standard (courier shipping)</option>
                    <option value="BOTH">Both</option>
                  </select>
                </div>
                <label className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 cursor-pointer md:mt-6">
                  <span className="text-sm font-medium text-slate-700">Shipping enabled</span>
                  <input
                    type="checkbox"
                    checked={formData.shippingEnabled}
                    onChange={(e) => handleInputChange('shippingEnabled', e.target.checked)}
                    className="h-4 w-4 accent-[#F7941D]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  ['weightKg', 'Weight (kg)', 'e.g. 0.5'],
                  ['length', 'Length (cm)', 'e.g. 20'],
                  ['breadth', 'Breadth (cm)', 'e.g. 15'],
                  ['height', 'Height (cm)', 'e.g. 10'],
                ].map(([key, label, ph]) => (
                  <div key={key}>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">{label}</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      placeholder={ph}
                      value={formData[key]}
                      onChange={(e) => handleInputChange(key, e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Country of Origin (optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. India"
                    value={formData.countryOfOrigin}
                    onChange={(e) => handleInputChange('countryOfOrigin', e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
                  />
                </div>
                <p className="text-xs text-slate-500 md:mt-7">HSN code is set in the Pricing &amp; Tax section above. These are product/package details; final shipment packaging may be confirmed while packing.</p>
              </div>


              {shippingProblems.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-sm text-rose-700" role="alert">
                  <p className="font-semibold mb-1 flex items-center gap-1.5"><AlertCircle size={14} /> Complete these to enable standard shipping:</p>
                  <ul className="list-disc pl-5 space-y-0.5">{shippingProblems.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 5: Inventory & SKU */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Boxes size={18} className="text-[#F7941D]" /> Inventory & Stock Control
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {isEditMode ? 'Stock Quantity' : 'Initial Stock Quantity *'}
              </label>
              {isEditMode && formData.hasVariants && (formData.variants || []).length > 0 ? (
                <div className="space-y-2">
                  {formData.variants.map((v) => (
                    <div key={variantKey(v)} className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-600">{v.title || v.sku}</span>
                      <input
                        type="number"
                        min="0"
                        value={stockOfVariant(v)}
                        onChange={(e) => setVariantStock((all) => ({ ...all, [variantKey(v)]: e.target.value }))}
                        className="w-24 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F7941D]"
                      />
                    </div>
                  ))}
                  <p className="m-0 text-[11px] text-slate-500">Total {variantTotal()} of {savedStock.total}</p>
                </div>
              ) : (
                <input 
                  type="number" 
                  min="0"
                  max={isEditMode ? savedStock.total : undefined}
                  placeholder="100"
                  value={formData.stock}
                  onChange={(e) => handleInputChange('stock', e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F7941D]"
                />
              )}
              {isEditMode && (
                <p className="mt-1.5 mb-0 text-[11px] text-slate-500">
                  You can only lower it here.{' '}
                  <button type="button" onClick={() => navigate(`/seller/purchases?product=${editId}`)} className="p-0 bg-transparent border-none cursor-pointer text-[11px] font-semibold text-[#F7941D] hover:underline">
                    + Add stock (record purchase)
                  </button>
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Min Stock Alert Limit</label>
              <input 
                type="number" 
                placeholder="10"
                value={formData.minStockLimit}
                onChange={(e) => handleInputChange('minStockLimit', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">SKU / Barcode ID</label>
              <input 
                type="text" 
                placeholder="SKU-GR-9012"
                value={formData.sku}
                onChange={(e) => handleInputChange('sku', e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#F7941D]"
              />
            </div>
          </div>
        </div>

        {/* Card 6: Return Policy & Guarantee */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <RotateCcw size={18} className="text-[#F7941D]" /> Return & Refund Policy *
            </h3>
            <span className={`px-3 py-1 rounded-full text-xs font-semibold ${formData.isReturnable ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
              {formData.isReturnable ? `Returnable (${formData.returnWindow || 7} Days)` : 'Non-Returnable'}
            </span>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Is this product Returnable? *</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div 
                onClick={() => setFormData(prev => ({ 
                  ...prev, 
                  isReturnable: true,
                  returnPolicy: prev.returnPolicy === 'Non-Returnable' ? `${prev.returnWindow || 7} Days Returnable / Replacement` : prev.returnPolicy
                }))}
                className={`p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                  formData.isReturnable 
                    ? 'bg-emerald-50/60 border-emerald-500 shadow-2xs' 
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <input 
                  type="radio"
                  name="seller_isReturnable"
                  checked={formData.isReturnable === true}
                  onChange={() => {}}
                  className="mt-1 w-4 h-4 accent-emerald-600 cursor-pointer"
                />
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck size={16} className="text-emerald-600" /> Yes, Product is Returnable
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 m-0">Customers can request return / replacement within the designated window.</p>
                </div>
              </div>

              <div 
                onClick={() => setFormData(prev => ({ 
                  ...prev, 
                  isReturnable: false,
                  returnPolicy: 'Non-Returnable due to hygiene / perishable nature'
                }))}
                className={`p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                  !formData.isReturnable 
                    ? 'bg-amber-50/60 border-amber-500 shadow-2xs' 
                    : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                }`}
              >
                <input 
                  type="radio"
                  name="seller_isReturnable"
                  checked={formData.isReturnable === false}
                  onChange={() => {}}
                  className="mt-1 w-4 h-4 accent-amber-600 cursor-pointer"
                />
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <AlertCircle size={16} className="text-amber-600" /> No, Non-Returnable
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 m-0">Suitable for perishable groceries, fresh bakery, personal hygiene or customized items.</p>
                </div>
              </div>
            </div>
          </div>

          {formData.isReturnable ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Return Window Period *</label>
                <select 
                  value={formData.returnWindow}
                  onChange={(e) => {
                    const win = e.target.value;
                    setFormData(prev => ({
                      ...prev,
                      returnWindow: win,
                      returnPolicy: `${win} Days Returnable / Replacement`
                    }));
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#F7941D]"
                >
                  <option value="3">3 Days Return Window</option>
                  <option value="7">7 Days Return Window (Standard)</option>
                  <option value="10">10 Days Return Window</option>
                  <option value="14">14 Days Return Window</option>
                  <option value="30">30 Days Return Window</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Customer Return Policy Note</label>
                <input 
                  type="text"
                  placeholder="e.g. 7 Days Returnable / Replacement if damaged"
                  value={formData.returnPolicy}
                  onChange={(e) => handleInputChange('returnPolicy', e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#F7941D]"
                />
              </div>
            </div>
          ) : (
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center gap-2 text-xs text-amber-800 font-medium">
              <AlertCircle size={15} className="text-amber-600 shrink-0" />
              <span>This product will display a "Non-Returnable" badge on the customer product page and checkout screen.</span>
            </div>
          )}
        </div>

        {/* Inline Save / Validation Error Banner */}
        {submitError && (
          <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-sm font-medium flex items-start gap-2.5">
            <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Submit Button */}
        <div className="pt-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/seller/products')}
            className="px-6 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-xl border border-slate-200 cursor-pointer transition-all"
          >
            Cancel
          </button>
          <button 
            type="submit" 
            disabled={isSubmitting || loadingProduct}
            className="w-full sm:w-auto px-8 py-3.5 bg-[#79B433] hover:bg-[#689A2B] text-white text-base font-semibold rounded-xl border-none cursor-pointer shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmitting 
              ? (isEditMode ? 'Updating Product...' : 'Saving Product...') 
              : (isEditMode ? 'Update Product' : 'Add Product')}
          </button>
        </div>

      </form>
    </div>
  );
};

export default AddProduct;
