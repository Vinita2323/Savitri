import API from './api';

/** Edit / delete / pay for dung, admin and seller purchases. The server checks the permission and the brand of every call. */
const unwrap = (promise, fallback) =>
  promise.then((res) => res.data).catch((err) => { const e = new Error(err.response?.data?.message || fallback || err.message); e.status = err.response?.status; throw e; });
const B = '/purchase-manage';

export const purchaseManageService = {
  get: (kind, id) => unwrap(API.get(`${B}/${kind}/${id}`), 'Could not load the purchase'),
  edit: (kind, id, body) => unwrap(API.put(`${B}/${kind}/${id}`, body), 'Could not save the changes'),
  remove: (kind, id, reason) => unwrap(API.delete(`${B}/${kind}/${id}`, { data: { reason } }), 'Could not delete the purchase'),
  pay: (kind, id, body) => unwrap(API.post(`${B}/${kind}/${id}/pay`, body), 'Could not save the payment'),
  reverse: (kind, id, paymentId, reason) => unwrap(API.post(`${B}/${kind}/${id}/payments/${paymentId}/reverse`, { reason }), 'Could not reverse the payment'),
  slip: async (kind, id, paymentId) => {
    let res;
    try { res = await API.get(`${B}/${kind}/${id}/payments/${paymentId}/slip`, { responseType: 'blob' }); } catch (err) {
      let msg = 'Could not download the slip';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* default */ }
      throw new Error(msg);
    }
    const m = /filename="?([^";]+)"?/i.exec(res.headers?.['content-disposition'] || '');
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a'); a.href = url; a.download = m ? m[1] : 'payment-slip.pdf';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
};
export default purchaseManageService;
