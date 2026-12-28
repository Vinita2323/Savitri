import API from './api';

const unwrap = (promise, fallbackMessage) =>
  promise.then((res) => res.data).catch((err) => {
    const e = new Error(err.response?.data?.message || fallbackMessage || err.message || 'Request failed');
    e.status = err.response?.status;
    e.code = err.response?.data?.code;
    e.serverMessage = err.response?.data?.message;
    if (!err.response) { e.transport = err.code; e.transportMessage = err.message; } // the server never answered
    throw e;
  });

const TOKEN_KEY = 'savitri_employee_token';
const DATA_KEY = 'savitri_employee_data';

export const employeeSession = {
  getToken: () => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  getEmployee: () => {
    try { return JSON.parse(localStorage.getItem(DATA_KEY) || 'null'); } catch { return null; }
  },
  save: (token, employee) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(DATA_KEY, JSON.stringify(employee));
    } catch { /* storage unavailable */ }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(DATA_KEY);
    } catch { /* storage unavailable */ }
  },
};

const P = '/employee-portal';

export const employeePortalService = {
  // public
  brands: () => unwrap(API.get(`${P}/public/brands`), 'Could not load brands').then((d) => d.brands || []),
  departments: (brandId) => unwrap(API.get(`${P}/public/departments`, { params: { brandId } }), 'Could not load departments').then((d) => d.departments || []),
  admins: (brandId) => unwrap(API.get(`${P}/public/admins`, { params: { brandId } }), 'Could not load admins').then((d) => d.admins || []),
  register: (body) => unwrap(API.post(`${P}/register`, body), 'Registration failed'),
  login: (identifier, password) => unwrap(API.post(`${P}/login`, { identifier, password }), 'Login failed'),
  forgotPassword: (identifier) => unwrap(API.post(`${P}/forgot-password`, { identifier }), 'Could not send the code. Please try again.'),
  resetPassword: (identifier, code, newPassword) => unwrap(API.post(`${P}/reset-password`, { identifier, code, newPassword }), 'Could not change the password.'),

  // authenticated
  logout: () => API.post(`${P}/logout`).catch(() => null),
  me: () => unwrap(API.get(`${P}/me`)).then((d) => d.employee),
  updateMe: (body) => unwrap(API.put(`${P}/me`, body), 'Could not update profile').then((d) => d.employee),
  changePassword: (currentPassword, newPassword) => unwrap(API.put(`${P}/me/password`, { currentPassword, newPassword }), 'Could not change password'),
  dashboard: () => unwrap(API.get(`${P}/dashboard`), 'Could not load dashboard'),

  attendanceMonth: (month) => unwrap(API.get(`${P}/attendance`, { params: { month } }), 'Could not load attendance'),
  attendanceHistory: (params = {}) => unwrap(API.get(`${P}/attendance/history`, { params }), 'Could not load history'),
  holidays: (year) => unwrap(API.get(`${P}/holidays`, { params: { year } }), 'Could not load holidays'),
  checkIn: () => unwrap(API.post(`${P}/attendance/check-in`), 'Check-in failed'),
  checkOut: () => unwrap(API.post(`${P}/attendance/check-out`), 'Check-out failed'),

  taskBrief: () => unwrap(API.get(`${P}/tasks/brief`), 'Could not load your tasks'),
  addSelfTask: (body) => unwrap(API.post(`${P}/tasks/self`, body), 'Could not add the task'),
  tasks: (params = {}) => unwrap(API.get(`${P}/tasks`, { params }), 'Could not load tasks'),
  task: (id) => unwrap(API.get(`${P}/tasks/${id}`), 'Could not load task'),
  startTask: (id) => unwrap(API.post(`${P}/tasks/${id}/start`), 'Could not start task'),
  setProgress: (id, progressPercent) => unwrap(API.patch(`${P}/tasks/${id}/progress`, { progressPercent }), 'Could not update progress'),
  comment: (id, text) => unwrap(API.post(`${P}/tasks/${id}/comments`, { text }), 'Could not add comment'),
  submitTask: (id, body) => unwrap(API.post(`${P}/tasks/${id}/submit`, body), 'Could not submit task'),
  requestExtension: (id, body) => unwrap(API.post(`${P}/tasks/${id}/extension`, body), 'Could not request extension'),
  uploadDocument: async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return unwrap(API.post(`${P}/upload`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Upload failed');
  },

  leaves: () => unwrap(API.get(`${P}/leaves`), 'Could not load leaves').then((d) => d.leaves || []),
  applyLeave: (body) => unwrap(API.post(`${P}/leaves`, body), 'Could not apply for leave'),
  cancelLeave: (id) => unwrap(API.post(`${P}/leaves/${id}/cancel`), 'Could not cancel leave'),

  notifications: (params = {}) => unwrap(API.get(`${P}/notifications`, { params }), 'Could not load notifications'),
  markRead: (id) => unwrap(API.post(`${P}/notifications/${id}/read`)),
  markAllRead: () => unwrap(API.post(`${P}/notifications/read-all`)),

  // Live selfie verification (the photo comes from the camera screen; there is no gallery upload)
  // Salary: read only. The server answers only with this employee's own data.
  salary: () => unwrap(API.get(`${P}/salary`), 'Could not load your salary'),
  salaryPayrolls: () => unwrap(API.get(`${P}/salary/payrolls`), 'Could not load your salary history'),
  salaryPayroll: (id) => unwrap(API.get(`${P}/salary/payrolls/${id}`), 'Could not load this salary'),
  salaryPayments: () => unwrap(API.get(`${P}/salary/payments`), 'Could not load your payments'),
  // Dung purchases from farmers
  dungPurchases: (params) => unwrap(API.get(`${P}/dung-purchases`, { params }), 'Could not load dung purchases'),
  dungFarmers: () => unwrap(API.get(`${P}/dung-purchases/farmers`), 'Could not load farmers'),
  addDungPurchase: (body, file = null, billFile = null) => {
    if (!file && !billFile) return unwrap(API.post(`${P}/dung-purchases`, body), 'Could not save the purchase');
    const fd = new FormData();
    Object.entries(body || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, v); });
    if (file) fd.append('receipt', file);
    if (billFile) fd.append('billProof', billFile);
    return unwrap(API.post(`${P}/dung-purchases`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Could not save the purchase');
  },
  dungProof: async (id) => {
    try { return (await API.get(`${P}/dung-purchases/${id}/proof`, { responseType: 'blob', timeout: 120000 })).data; } catch (err) {
      let message = 'Could not load the photo';
      try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* not JSON */ }
      throw new Error(message);
    }
  },
  dungPaymentProof: async (id, paymentId) => {
    try { return (await API.get(`${P}/dung-purchases/${id}/payments/${paymentId}/proof`, { responseType: 'blob', timeout: 120000 })).data; } catch (err) {
      let message = 'Could not load the bill proof';
      try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* not JSON */ }
      throw new Error(message);
    }
  },
  settleDungPurchase: (id, body, billFile = null) => {
    if (!billFile) return unwrap(API.post(`${P}/dung-purchases/${id}/settle`, body), 'Could not save the payment');
    const fd = new FormData();
    Object.entries(body || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, v); });
    fd.append('receipt', billFile);
    return unwrap(API.post(`${P}/dung-purchases/${id}/settle`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Could not save the payment');
  },
  cancelDungPurchase: (id, reason) => unwrap(API.put(`${P}/dung-purchases/${id}/cancel`, { reason }), 'Could not cancel the purchase'),
  documents: () => unwrap(API.get(`${P}/documents`), 'Could not load your documents'),
  addDocument: (fields, file, onProgress) => {
    const fd = new FormData(); Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, v); }); if (file) fd.append('file', file);
    return unwrap(API.post(`${P}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000, onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0) }), 'Could not save the document');
  },
  updateDocument: (id, fields, file, onProgress) => {
    const fd = new FormData(); Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, v); }); if (file) fd.append('file', file);
    return unwrap(API.put(`${P}/documents/${id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000, onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0) }), 'Could not update the document');
  },
  deleteDocument: (id) => unwrap(API.delete(`${P}/documents/${id}`), 'Could not delete the document'),
  /** the file is fetched with the login token and opened from a temporary in-memory URL */
  documentBlob: async (id, download = false) => {
    try { return (await API.get(`${P}/documents/${id}/file`, { params: download ? { download: 1 } : {}, responseType: 'blob' })).data; } catch (err) {
      let msg = 'Could not open the document';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* keep default */ }
      throw new Error(msg);
    }
  },
  downloadReceipt: async (paymentId) => {
    let res;
    try { res = await API.get(`${P}/salary/payments/${paymentId}/receipt`, { responseType: 'blob' }); } catch (err) {
      let msg = 'Could not download the receipt';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* keep default */ }
      throw new Error(msg);
    }
    const m = /filename="?([^";]+)"?/i.exec(res.headers?.['content-disposition'] || '');
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = m ? m[1] : 'salary-receipt.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
  downloadSlip: async (id) => {
    let res;
    try { res = await API.get(`${P}/salary/payrolls/${id}/slip`, { responseType: 'blob' }); } catch (err) {
      let msg = 'Could not download the salary slip';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* keep default */ }
      throw new Error(msg);
    }
    const m = /filename="?([^";]+)"?/i.exec(res.headers?.['content-disposition'] || '');
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = m ? m[1] : 'salary-slip.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  selfieStatus: () => unwrap(API.get(`${P}/selfie/status`), 'Could not check your selfie status'),
  selfieHistory: (params = {}) => unwrap(API.get(`${P}/selfie/my-history`, { params }), 'Could not load your selfies'),
  submitSelfie: (type, blob, meta = {}, onProgress) => {
    const fd = new FormData();
    fd.append('selfie', blob, 'selfie.jpg');
    if (meta.capturedAt) fd.append('capturedAt', meta.capturedAt);
    fd.append('deviceInfo', JSON.stringify(meta.deviceInfo || {}));
    return unwrap(
      API.post(`${P}/selfie/${type === 'LOGIN' ? 'login' : 'submit'}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 90000,
        onUploadProgress: (e) => onProgress?.(e.total ? Math.min(100, Math.round((e.loaded / e.total) * 100)) : 0),
      }),
      'Could not submit your selfie'
    );
  },
  startOvertime: (blob, position, meta = {}) => {
    const fd = new FormData();
    fd.append('selfie', blob, 'selfie.jpg');
    if (position) ['latitude', 'longitude', 'accuracy'].forEach((k) => fd.append(k, String(position[k])));
    if (meta.capturedAt) fd.append('capturedAt', meta.capturedAt);
    fd.append('deviceInfo', JSON.stringify(meta.deviceInfo || {}));
    return unwrap(API.post(`${P}/overtime/start`, fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90000 }), 'Could not start late work');
  },
  registerPush: (token, platform = 'web') => unwrap(API.post(`${P}/push-token`, { token, platform }), 'Could not turn on reminders'),
  removePush: (token) => unwrap(API.delete(`${P}/push-token`, { data: { token }, timeout: 8000 })),
  removePushSession: () => unwrap(API.delete(`${P}/push-token`, { data: { session: true }, timeout: 8000 })),
  pushStatus: () => unwrap(API.get(`${P}/push-token/status`, { timeout: 8000 })),
  reportPushFailure: ({ stage, code, status, message }) => unwrap(API.post(`${P}/push-token/failure`, { stage, code, status, message }, { timeout: 8000 })),
  testPush: (delaySeconds = 0) => unwrap(API.post(`${P}/push-test`, { delaySeconds }), 'Could not send the test'),

  /** ID proof (image or PDF) at registration, through the same public upload used by seller/captain registration. */
  uploadIdProof: async (file) => {
    const fd = new FormData();
    fd.append('image', file);
    const res = await API.post('/upload?folder=misc', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).catch((err) => {
      throw new Error(err.response?.data?.message || 'Document upload failed');
    });
    return res.data?.imageUrl || res.data?.filePath || '';
  },

  /** Registration photo: public upload (the same endpoint seller/captain registration uses). */
  uploadProfilePhoto: async (file) => {
    const fd = new FormData();
    fd.append('image', file);
    const res = await API.post('/upload?folder=profiles', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).catch((err) => {
      throw new Error(err.response?.data?.message || 'Photo upload failed');
    });
    return res.data?.imageUrl || res.data?.filePath || '';
  },
};

export default employeePortalService;
