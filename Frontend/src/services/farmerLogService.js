import API from './api';

const call = (request, fallback) => request.then((r) => r.data).catch((err) => { throw new Error(err.response?.data?.message || fallback); });
const blob = async (path, params) => {
  try { return (await API.get(path, { params, responseType: 'blob', timeout: 120000 })).data; } catch (err) {
    let message = 'Could not get the file';
    try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* not a JSON answer */ }
    throw new Error(message);
  }
};

const readingPayload = (body, file) => {
  if (!file) return [body, undefined];
  const fd = new FormData();
  Object.entries(body || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, v); });
  fd.append('receipt', file);
  return [fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }];
};

/** The same farmer and expense data for the employee app (`/employee-portal`) and the admin panels (`/employee-management`). */
const serviceFor = (base) => ({
  bill: (params) => call(API.get(`${base}/biogas-bill`, { params }), 'Could not load the report'),
  billExcel: (params) => blob(`${base}/biogas-bill`, { ...params, format: 'xlsx' }),
  saveBillHeader: (body) => call(API.put(`${base}/biogas-bill/header`, body), 'Could not save the headings'),
  farmers: () => call(API.get(`${base}/farmers`), 'Could not load farmers'),
  addFarmer: (body) => call(API.post(`${base}/farmers`, body), 'Could not add the farmer'),
  editFarmer: (id, body) => call(API.put(`${base}/farmers/${id}`, body), 'Could not save the farmer'),
  deleteFarmer: (id) => call(API.delete(`${base}/farmers/${id}`), 'Could not delete the farmer'),
  sheet: (id, month) => call(API.get(`${base}/farmers/${id}/sheet`, { params: { month } }), 'Could not load the sheet'),
  sheetFile: (id, month, format) => blob(`${base}/farmers/${id}/sheet`, { month, format }),
  addReading: (id, body, file = null) => { const [data, cfg] = readingPayload(body, file); return call(API.post(`${base}/farmers/${id}/readings`, data, cfg), 'Could not save the reading'); },
  editReading: (id, body, file = null) => { const [data, cfg] = readingPayload(body, file); return call(API.put(`${base}/farmer-readings/${id}`, data, cfg), 'Could not update the reading'); },
  readingProof: (id) => blob(`${base}/farmer-readings/${id}/proof`),
  addPayment: (id, body) => call(API.post(`${base}/farmers/${id}/payments`, body), 'Could not save the payment'),
  cancelEntry: (kind, id, reason) => call(API.put(`${base}/farmer-${kind}s/${id}/cancel`, { reason }), 'Could not cancel the entry'),
  expenseOptions: (brandId) => call(API.get(`${base}/expense-options`, { params: brandId ? { brandId } : {} }), 'Could not load brands and sellers'),
  categories: () => call(API.get(`${base}/expense-categories`), 'Could not load categories'),
  addCategory: (label) => call(API.post(`${base}/expense-categories`, { label }), 'Could not add the category'),
  editCategory: (key, body) => call(API.put(`${base}/expense-categories/${key}`, body), 'Could not save the category'),
  payExpense: (id, body) => call(API.post(`${base}/expenses/${id}/pay`, body), 'Could not save the payment'),
  expenseInvoice: (id) => blob(`${base}/expenses/${id}/invoice`),
  farmerInvoice: (farmerId, paymentId) => blob(`${base}/farmers/${farmerId}/invoices/${paymentId}`),
  dungInvoice: (purchaseId, paymentId) => blob(`${base}/dung-purchases/${purchaseId}/payments/${paymentId}/invoice`),
  expenses: (params) => call(API.get(`${base}/expenses`, { params }), 'Could not load expenses'),
  addExpense: (fields, files = []) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    files.forEach((file) => fd.append('receipt', file));
    return call(API.post(`${base}/expenses`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Could not save the expense');
  },
  proof: (id, n = 0) => blob(`${base}/expenses/${id}/proof`, { n }),
  withdrawExpense: (id) => call(API.delete(`${base}/expenses/${id}`), 'Could not remove the expense'),
  decideExpense: (id, decision, reason) => call(API.put(`${base}/expenses/${id}/${decision}`, { reason }), 'Could not save the decision'),
  deleteExpense: (id) => call(API.delete(`${base}/expenses/${id}`), 'Could not delete the expense'),
  // Opening balances / previous dues
  openingBalances: (farmerId) => call(API.get(`${base}/farmers/${farmerId}/opening-balances`), 'Could not load opening balances'),
  addOpeningBalance: (farmerId, body, file = null) => {
    const [data, cfg] = readingPayload(body, file);
    return call(API.post(`${base}/farmers/${farmerId}/opening-balances`, data, cfg), 'Could not save the opening balance');
  },
  convertLegacyOpening: (farmerId, body) => call(API.post(`${base}/farmers/${farmerId}/opening-balances/convert-legacy`, body), 'Could not convert legacy opening balance'),
  adjustOpeningBalance: (id, body) => call(API.post(`${base}/opening-balances/${id}/adjust`, body), 'Could not adjust the opening balance'),
  openingProof: (id) => blob(`${base}/opening-balances/${id}/proof`),
  // Biogas sales
  biogasSales: (params) => call(API.get(`${base}/biogas-sales`, { params }), 'Could not load biogas sales'),
  addBiogasSale: (body, file = null) => {
    const [data, cfg] = readingPayload(body, file);
    return call(API.post(`${base}/biogas-sales`, data, cfg), 'Could not save the biogas sale');
  },
  cancelBiogasSale: (id, reason) => call(API.put(`${base}/biogas-sales/${id}/cancel`, { reason }), 'Could not cancel the biogas sale'),
  biogasSaleProof: (id) => blob(`${base}/biogas-sales/${id}/proof`),
  // FIFO payment collection & preview
  previewPayment: (farmerId, body) => call(API.post(`${base}/farmers/${farmerId}/payments/preview`, body), 'Could not preview payment adjustment'),
  collectPayment: (farmerId, body, file = null) => {
    const [data, cfg] = readingPayload(body, file);
    return call(API.post(`${base}/farmers/${farmerId}/payments/collect`, data, cfg), 'Could not save the payment');
  },
  paymentProof: (id) => blob(`${base}/farmer-payments/${id}/proof`),
  // Ledger & reports
  farmerLedger: (farmerId, params) => call(API.get(`${base}/farmers/${farmerId}/ledger`, { params }), 'Could not load farmer ledger'),
  farmerReports: (params) => call(API.get(`${base}/farmer-reports`, { params }), 'Could not load ledger reports'),
});

export const employeeFarmerService = serviceFor('/employee-portal');
export const adminFarmerService = serviceFor('/employee-management');
