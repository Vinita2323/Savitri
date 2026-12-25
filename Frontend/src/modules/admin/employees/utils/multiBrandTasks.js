/**
 * Admin panel only: one "New tasks" form for people of every brand the admin looks after (what Super Admin already has).
 * A task still belongs to one brand, so each brand's tasks are sent as their own request, in that brand's name; the server
 * checks the admin's brand and permission on every one of those requests, exactly as before.
 */
import API from '../../../../services/api';
import employeeService from '../../../../services/employeeService';

export const isAdminPanel = () => window.location.pathname.startsWith('/admin');

const WORKING = ['Active', 'On Leave'];

const brandStaff = async (brand) => {
  const list = [];
  for (let page = 1; page <= 20; page += 1) {
    const res = await employeeService.getEmployees({ limit: 200, page }, brand.brandId);
    list.push(...(res.employees || []));
    if (page >= (res.pages || 1)) break;
  }
  return list.filter((e) => WORKING.includes(e.employmentStatus)).map((e) => ({ ...e, brandId: brand.brandId, brandName: brand.name }));
};

/** Everyone the admin may give a task to, or null when the admin has only one brand (the page's own list is then enough). */
export const loadMyBrandStaff = async () => {
  const { data } = await API.get('/admin/my-brands');
  const brands = (data?.brands || []).filter((b) => !data.enforced || b.permissions?.tasks?.includes('create'));
  if (brands.length < 2) return null;
  const lists = await Promise.all(brands.map((b) => brandStaff(b).catch(() => [])));
  return lists.flat().sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
};

/** Sends each brand's tasks separately and returns one answer, with the results in the same order as `tasks`. */
export const createTasksByBrand = async (tasks, create = employeeService.createTasksBulk) => {
  const byBrand = new Map();
  tasks.forEach((t, i) => {
    if (!byBrand.has(t.brandId)) byBrand.set(t.brandId, []);
    byBrand.get(t.brandId).push(i);
  });
  const results = new Array(tasks.length);
  for (const [brandId, indexes] of byBrand) {
    let res;
    try {
      res = await create(indexes.map((i) => tasks[i]), brandId);
    } catch (err) {
      res = { message: err.message };
    }
    indexes.forEach((i, k) => { results[i] = res.results?.[k] || { success: false, message: res.message || 'Could not create this task.' }; });
  }
  const created = results.filter((r) => r.success).length;
  const failed = results.length - created;
  const message = `${created} task${created === 1 ? '' : 's'} created${failed ? `, ${failed} could not be created` : ''}.`;
  return { success: failed === 0, created, failed, results, message };
};
