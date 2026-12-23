import API from './api';

// A seller's own stock purchases (restocks). The seller token is picked up from the /seller page path.
export const sellerPurchaseService = {
  // stock sent by the seller's admin
  fromAdmin: async () => (await API.get('/seller-purchases/from-admin')).data,
  acceptFromAdmin: async (id) => (await API.post(`/seller-purchases/from-admin/${id}/accept`)).data,
  rejectFromAdmin: async (id, reason = '') => (await API.post(`/seller-purchases/from-admin/${id}/reject`, { reason })).data,
  list: async (params = {}) => (await API.get('/seller-purchases', { params })).data,
  suppliers: async () => (await API.get('/seller-purchases/suppliers')).data,
  quickAddProduct: async (payload) => (await API.post('/seller-purchases/products', payload)).data,
  create: async (payload) => (await API.post('/seller-purchases', payload)).data,
  pay: async (id, payload) => (await API.post(`/seller-purchases/${id}/pay`, payload)).data,
  cancel: async (id, reason = '') => (await API.put(`/seller-purchases/${id}/cancel`, { reason })).data,
  // Uploads an invoice file and returns { invoiceFile } to send with a purchase (or to attach later).
  uploadInvoice: async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return (await API.post('/seller-purchases/invoice', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 })).data;
  },
  // the complete new list of bills ([] removes all). `invoiceFile` (the first) is sent too, for a server not yet updated.
  setInvoices: async (id, invoiceFiles) => (await API.put(`/seller-purchases/${id}/invoice`, { invoiceFiles, invoiceFile: invoiceFiles[0] || null })).data,
};

export default sellerPurchaseService;
