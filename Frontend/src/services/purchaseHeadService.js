import API from './api';

const unwrap = (promise, fallback) =>
  promise
    .then((res) => res.data)
    .catch((err) => {
      const e = new Error(err.response?.data?.message || fallback || err.message || 'Request failed');
      e.status = err.response?.status;
      e.code = err.response?.data?.code;
      throw e;
    });

const clean = (p = {}) =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v !== undefined && v !== null));

export const purchaseHeadService = {
  list: (params = {}) => unwrap(API.get('/purchase-heads', { params: clean(params) }), 'Could not load purchase heads'),
  createHead: (body) => unwrap(API.post('/purchase-heads', body), 'Could not create purchase head'),
  updateHead: (id, body) => unwrap(API.put(`/purchase-heads/${id}`, body), 'Could not update purchase head'),
  deleteHead: (id) => unwrap(API.delete(`/purchase-heads/${id}`), 'Could not delete purchase head'),
  createSubHead: (headId, body) => unwrap(API.post(`/purchase-heads/${headId}/sub-heads`, body), 'Could not create purchase sub-head'),
  updateSubHead: (id, body) => unwrap(API.put(`/purchase-heads/sub-heads/${id}`, body), 'Could not update purchase sub-head'),
  deleteSubHead: (id) => unwrap(API.delete(`/purchase-heads/sub-heads/${id}`), 'Could not delete purchase sub-head'),
};

export default purchaseHeadService;
