import API from './api';

const unwrap = (promise, fallback) =>
  promise.then((res) => res.data).catch((err) => { const e = new Error(err.response?.data?.message || fallback || err.message); e.status = err.response?.status; throw e; });
const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== '' && v != null));

export const vendorService = {
  list: (params) => unwrap(API.get('/vendors', { params: clean(params) }), 'Could not load the vendors'),
  get: (id) => unwrap(API.get(`/vendors/${id}`), 'Could not load the vendor'),
  create: (body) => unwrap(API.post('/vendors', body), 'Could not add the vendor'),
  update: (id, body) => unwrap(API.put(`/vendors/${id}`, body), 'Could not save the vendor'),
  remove: (id) => unwrap(API.delete(`/vendors/${id}`), 'Could not delete the vendor'),
  addDocument: (id, type, file) => {
    const form = new FormData();
    form.append('type', type);
    form.append('file', file);
    return unwrap(API.post(`/vendors/${id}/documents`, form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Could not upload the document');
  },
  removeDocument: (id, docId) => unwrap(API.delete(`/vendors/${id}/documents/${docId}`), 'Could not remove the document'),
  /** Opens a document in a new tab (downloads it when the browser blocks the tab). */
  openDocument: async (id, doc) => {
    const tab = window.open('', '_blank'); // opened before the request, or it counts as a pop-up
    if (tab) tab.opener = null;
    let res;
    try { res = await API.get(`/vendors/${id}/documents/${doc.id}`, { responseType: 'blob', timeout: 120000 }); } catch (err) {
      tab?.close();
      let msg = 'Could not open the document';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* default */ }
      throw new Error(msg);
    }
    const url = URL.createObjectURL(res.data);
    if (tab && !/word/.test(doc.mime)) tab.location.href = url;
    else { tab?.close(); const a = document.createElement('a'); a.href = url; a.download = doc.name || 'document'; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};
export default vendorService;
