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
};
export default vendorService;
