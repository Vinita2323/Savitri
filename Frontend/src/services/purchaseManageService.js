import API from './api';

/** Edit / delete / pay for dung, admin and seller purchases. The server checks the permission and the brand of every call. */
const unwrap = (promise, fallback) =>
  promise.then((res) => res.data).catch((err) => { const e = new Error(err.response?.data?.message || fallback || err.message); e.status = err.response?.status; throw e; });
const B = '/purchase-manage';

export const purchaseManageService = {
  get: (kind, id) => unwrap(API.get(`${B}/${kind}/${id}`), 'Could not load the purchase'),
  edit: (kind, id, body) => unwrap(API.put(`${B}/${kind}/${id}`, body), 'Could not save the changes'),
  remove: (kind, id, reason) => unwrap(API.delete(`${B}/${kind}/${id}`, { data: { reason } }), 'Could not delete the purchase'),
  pay: (kind, id, { receipt, ...body }) => {
    if (!receipt) return unwrap(API.post(`${B}/${kind}/${id}/pay`, body), 'Could not save the payment');
    const form = new FormData();
    Object.entries(body).forEach(([k, v]) => form.append(k, v ?? ''));
    form.append('receipt', receipt);
    return unwrap(API.post(`${B}/${kind}/${id}/pay`, form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }), 'Could not save the payment');
  },
  /** Opens the uploaded receipt in a new tab (downloads it if the browser blocks the tab). */
  receipt: async (kind, id, paymentId, name) => {
    const tab = window.open('', '_blank'); // opened before the request, or it counts as a pop-up
    if (tab) tab.opener = null;
    let res;
    try { res = await API.get(`${B}/${kind}/${id}/payments/${paymentId}/receipt`, { responseType: 'blob', timeout: 120000 }); } catch (err) {
      tab?.close();
      let msg = 'Could not open the receipt';
      try { msg = JSON.parse(await err.response.data.text()).message || msg; } catch { /* default */ }
      throw new Error(msg);
    }
    const url = URL.createObjectURL(res.data);
    if (tab) tab.location.href = url;
    else { const a = document.createElement('a'); a.href = url; a.download = name || 'receipt'; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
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
