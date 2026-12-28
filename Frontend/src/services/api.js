import { getAdminBrand, ADMIN_BRAND_CHECK_EVENT, ADMIN_BRAND_REQUIRED_EVENT } from '../utils/adminBrand';
import axios from 'axios';

export const getBaseApiUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && envUrl.trim()) {
    const cleanUrl = envUrl.trim().replace(/\/$/, '');
    return cleanUrl.endsWith('/api') ? cleanUrl : `${cleanUrl}/api`;
  }

  if (typeof window !== 'undefined' && window.location) {
    const hostname = window.location.hostname;
    const protocol = window.location.protocol || 'http:';

    // Localhost, loopback, or LAN private IP addresses (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
    const isLocalOrLAN =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname);

    if (isLocalOrLAN) {
      return `${protocol}//${hostname}:5000/api`;
    }

    // Production is served over HTTPS. Use the same origin so the page never
    // calls http://localhost:5000 or a raw IP.
    return `${protocol}//${hostname}/api`;
  }

  return 'http://localhost:5000/api';
};

const API = axios.create({
  baseURL: getBaseApiUrl(),
  timeout: 30000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach JWT token
API.interceptors.request.use(
  (config) => {
    let token;
    const currentPath = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';
    const requestUrl = config.url || '';

    // City Admin endpoints carry exactly the header their page sets (or none, for the login): never a token picked from
    // whatever other logins (seller, customer, Super Admin ...) happen to be saved in this browser
    if (requestUrl.includes('/city-admin/')) {
      if (requestUrl.includes('/city-admin/login') && config.headers) delete config.headers.Authorization;
      return config;
    }

    // Never attach stale authorization headers to public login/otp endpoints
    const isPublicAuthEndpoint =
      requestUrl.includes('/auth/admin/login') ||
      requestUrl.includes('/auth/super-admin/login') ||
      requestUrl.includes('/auth/seller/login') ||
      requestUrl.includes('/auth/seller/send-otp') ||
      requestUrl.includes('/auth/seller/verify-otp') ||
      requestUrl.includes('/auth/captain/login') ||
      requestUrl.includes('/auth/captain/send-otp') ||
      requestUrl.includes('/auth/user/send-otp') ||
      requestUrl.includes('/auth/user/verify-otp') ||
      requestUrl.includes('/employee-portal/login') ||
      requestUrl.includes('/employee-portal/register') ||
      requestUrl.includes('/employee-portal/forgot-password') ||
      requestUrl.includes('/employee-portal/reset-password') ||
      requestUrl.includes('/employee-portal/public');

    if (isPublicAuthEndpoint) {
      if (config.headers) {
        delete config.headers.Authorization;
      }
      return config;
    }

    // Tells the server which panel is asking, so that it never signs one panel in with the other panel's cookie
    if (currentPath.startsWith('/super-admin')) config.headers['X-Panel'] = 'super_admin';
    else if (currentPath.startsWith('/admin')) config.headers['X-Panel'] = 'admin';

    // Endpoint-specific token resolution
    // Browser path takes priority over request URL so /admin panel always uses admin token
    // (even when it calls /super-admin/* endpoints that are now dual-role accessible)
    if (requestUrl.includes('/employee-portal') || currentPath.startsWith('/employee/')) {
      token = localStorage.getItem('savitri_employee_token');
      const activeBrandId = localStorage.getItem('savitri_employee_active_brand_id');
      if (activeBrandId && config.headers) {
        config.headers['x-active-brand-id'] = activeBrandId;
      }
    } else if (requestUrl.includes('/user/notifications') || requestUrl.includes('/user/notifications/')) {
      token = localStorage.getItem('savitri_user_token');
    } else if (currentPath.startsWith('/super-admin')) {
      token = localStorage.getItem('savitri_super_admin_token');
    } else if (currentPath.startsWith('/admin')) {
      token = localStorage.getItem('savitri_admin_token');
    } else if (requestUrl.includes('/super-admin')) {
      token = localStorage.getItem('savitri_super_admin_token') || localStorage.getItem('savitri_admin_token');
    } else if (requestUrl.includes('/admin')) {
      token = localStorage.getItem('savitri_admin_token') || localStorage.getItem('savitri_super_admin_token');
    } else if (requestUrl.includes('/captain') || currentPath.startsWith('/captain') || currentPath.startsWith('/delivery')) {
      token = localStorage.getItem('savitri_captain_token');
    } else if (requestUrl.includes('/seller') || currentPath.startsWith('/seller')) {
      token = localStorage.getItem('savitri_seller_token');
    } else if (
      requestUrl.includes('/cart') ||
      requestUrl.includes('/wishlist') ||
      requestUrl.includes('/user/') ||
      requestUrl.includes('/auth/user')
    ) {
      token = localStorage.getItem('savitri_user_token');
    } else if (requestUrl.includes('/transport') || currentPath.startsWith('/transport')) {
      token =
        localStorage.getItem('savitri_user_token') ||
        localStorage.getItem('savitri_seller_token') ||
        localStorage.getItem('savitri_super_admin_token') ||
        localStorage.getItem('savitri_admin_token');
    } else {
      token =
        localStorage.getItem('savitri_user_token') ||
        localStorage.getItem('savitri_seller_token') ||
        localStorage.getItem('savitri_captain_token') ||
        localStorage.getItem('savitri_admin_token') ||
        localStorage.getItem('savitri_super_admin_token');
    }

    if (token && token !== 'null' && token !== 'undefined' && token.trim()) {
      config.headers.Authorization = `Bearer ${token.trim()}`;
    }

    // Attach Brand / Region Scoping headers for Super Admin requests
    // Admin panel: a brand-restricted admin's selected brand wins over any Super Admin selection left in this tab
    // config.adminBrandId: one request made in another of the admin's brands (for example a task for that brand's staff)
    const activeBrandId = config.adminBrandId
      || (typeof sessionStorage !== 'undefined' ? (currentPath.startsWith('/admin') ? getAdminBrand() : sessionStorage.getItem('savitri_super_admin_brand')) : null);
    if (activeBrandId) {
      config.headers['X-Brand-Id'] = activeBrandId;
      config.headers['X-Region-Id'] = activeBrandId;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// A Super Admin response for a brand that is no longer selected must never reach page state.
// The request carried X-Brand-Id; if the active brand changed while it was in flight, the
// response is dropped (the promise intentionally never settles) and the page's refetch for the
// new brand is the only one that can update state.
const isStaleBrandResponse = (config) => {
  if (typeof window === 'undefined' || !window.location.pathname.startsWith('/super-admin')) return false;
  const url = config?.url || '';
  if (url.includes('/super-admin/brands') || url.includes('/auth/')) return false;
  const sent = config?.headers?.['X-Brand-Id'];
  if (!sent) return false;
  try {
    const current = sessionStorage.getItem('savitri_super_admin_brand');
    return Boolean(current) && current !== sent;
  } catch {
    return false;
  }
};

// Response interceptor to handle 401 Unauthorized globally per role
API.interceptors.response.use(
  (response) => (isStaleBrandResponse(response.config) ? new Promise(() => {}) : response),
  (error) => {
    if (isStaleBrandResponse(error?.config)) return new Promise(() => {});
    // the selected brand or a permission may have been taken away: let the Admin panel load what is still allowed
    if (error.response?.status === 403 && ['BRAND_FORBIDDEN', 'NO_BRANDS', 'PERMISSION_DENIED'].includes(error.response?.data?.code) && typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      window.dispatchEvent(new CustomEvent(ADMIN_BRAND_CHECK_EVENT));
    }
    // "All Brands" is a combined, read-only view: tell the admin to pick a brand instead of leaving a bare error
    if (error.response?.status === 400 && error.response?.data?.code === 'BRAND_SELECTION_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ADMIN_BRAND_REQUIRED_EVENT, { detail: error.response.data.message }));
    }
    // A Super Admin page that was answered with a non-Super-Admin login (for example a City Admin login left in this browser
    // after the Super Admin session ended): send the person to the Super Admin login instead of showing a confusing error
    if (error.response?.status === 403 && /restricted to super_admin/i.test(String(error.response?.data?.message || '')) && typeof window !== 'undefined' && window.location.pathname.startsWith('/super-admin') && !window.location.pathname.startsWith('/super-admin/login')) {
      localStorage.removeItem('savitri_super_admin_token'); localStorage.removeItem('savitri_super_admin_data'); localStorage.removeItem('savitri_super_admin_session');
      sessionStorage.setItem('savitri_super_admin_auth_expired_redirect', window.location.pathname);
      window.location.href = '/super-admin/login';
      return new Promise(() => {});
    }
    // A City Admin still on a temporary password must set a new one on the City Admin login page first
    if (error.response?.status === 403 && error.response?.data?.code === 'PASSWORD_CHANGE_REQUIRED' && typeof window !== 'undefined' && !window.location.pathname.startsWith('/city-admin')) {
      localStorage.removeItem('savitri_admin_token');
      localStorage.removeItem('savitri_admin_data');
      localStorage.removeItem('savitri_admin_session');
      sessionStorage.setItem('savitri_city_admin_notice', 'Please sign in here and choose your own password first.');
      window.location.href = '/city-admin/login';
      return new Promise(() => {});
    }
    if (error.response && error.response.status === 401) {
      const currentPath = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';

      if (currentPath.startsWith('/employee/')) {
        if (!currentPath.startsWith('/employee/login') && !currentPath.startsWith('/employee/register') && !currentPath.startsWith('/employee/forgot-password')) {
          localStorage.removeItem('savitri_employee_token');
          localStorage.removeItem('savitri_employee_data');
          localStorage.removeItem('savitri_employee_active_brand_id');
          sessionStorage.setItem('savitri_employee_auth_expired_redirect', currentPath + window.location.search);
          window.location.href = '/employee/login';
        }
      } else if (currentPath.startsWith('/super-admin')) {
        if (!currentPath.startsWith('/super-admin/login')) {
          // One endpoint answering 401 is not proof that the login is gone (it may be a single failing call). Ask the server whether the
          // Super Admin session itself is still valid and only sign out when it is not; otherwise just report that one failure.
          const failedUrl = String(error.config?.url || '');
          if (!error.config?._sessionProbe && !failedUrl.includes('/auth/super-admin/me')) {
            return API.get('/auth/super-admin/me', { _sessionProbe: true }).then(() => Promise.reject(error), () => Promise.reject(error));
          }
          localStorage.removeItem('savitri_super_admin_token');
          localStorage.removeItem('savitri_super_admin_data');
          localStorage.removeItem('savitri_super_admin_session');
          sessionStorage.setItem('savitri_super_admin_auth_expired_redirect', currentPath);
          window.location.href = '/super-admin/login';
        }
      } else if (currentPath.startsWith('/seller')) {
        // Only redirect if on a protected seller page
        if (!currentPath.startsWith('/seller/login') && !currentPath.startsWith('/seller/register') && !currentPath.startsWith('/seller/under-review') && !currentPath.startsWith('/seller/terms') && !currentPath.startsWith('/seller/privacy')) {
          localStorage.removeItem('savitri_seller_token');
          localStorage.removeItem('savitri_seller_data');
          sessionStorage.setItem('savitri_seller_auth_expired_redirect', currentPath);
          window.location.href = '/seller/login';
        }
      } else if (currentPath.startsWith('/captain') || currentPath.startsWith('/delivery')) {
        if (!currentPath.startsWith('/captain/login') && !currentPath.startsWith('/captain/register') && !currentPath.startsWith('/captain/under-review')) {
          localStorage.removeItem('savitri_captain_token');
          localStorage.removeItem('savitri_captain_data');
          sessionStorage.setItem('savitri_captain_auth_expired_redirect', currentPath);
          window.location.href = '/captain/login';
        }
      } else if (currentPath.startsWith('/city-admin')) {
        // the City Admin login page: a wrong password is an ordinary error shown on that page, not a redirect
      } else if (currentPath.startsWith('/admin')) {
        if (!currentPath.startsWith('/admin/login')) {
          let wasCityAdmin = false;
          try { wasCityAdmin = JSON.parse(localStorage.getItem('savitri_admin_data') || 'null')?.adminType === 'CITY_ADMIN'; } catch { /* ignore */ }
          localStorage.removeItem('savitri_admin_token');
          localStorage.removeItem('savitri_admin_data');
          localStorage.removeItem('savitri_admin_session');
          sessionStorage.setItem('savitri_admin_auth_expired_redirect', currentPath);
          window.location.href = wasCityAdmin ? '/city-admin/login' : '/admin/login';
        }
      } else {
        // Consumer / Customer
        if (!currentPath.startsWith('/login') && !currentPath.startsWith('/verify-otp') && !currentPath.startsWith('/register')) {
          localStorage.removeItem('savitri_user_token');
          localStorage.removeItem('savitri_user_data');
          sessionStorage.setItem('savitri_auth_expired_redirect', currentPath);
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default API;
