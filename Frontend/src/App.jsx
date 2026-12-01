import React, { useState, lazy, Suspense } from 'react';
import { useLocation, Routes, Route } from 'react-router-dom';
import SplashScreen from './modules/user/pages/SplashScreen';
import PageSkeleton from './components/PageSkeleton';
import ErrorBoundary from './components/ErrorBoundary';

const UserRoutes = lazy(() => import('./modules/user/routes/UserRoutes'));
const DeliveryRoutes = lazy(() => import('./modules/delivery/routes/DeliveryRoutes'));
const SellerRoutes = lazy(() => import('./modules/seller/routes/SellerRoutes'));
const AdminRoutes = lazy(() => import('./modules/admin/routes/AdminRoutes'));
const SuperAdminRoutes = lazy(() => import('./modules/super-admin/routes/SuperAdminRoutes'));
/** Employee portal (employee login, attendance, tasks, leave) — fully separate from every other panel */
const EmployeeRoutes = lazy(() => import('./modules/employee/routes/EmployeeRoutes'));
const CityAdminLogin = lazy(() => import('./modules/admin/pages/CityAdminLogin').then((m) => ({ default: m.CityAdminLogin })));
/** Brand Super Admin (frontend-only multi-brand demo) — isolated from /admin and /super-admin */
const BrandSuperAdminRoutes = lazy(() => import('./modules/brand-super-admin/routes/BrandSuperAdminRoutes'));
/** MyWillBook Super Admin (frontend-only platform demo) — isolated from other admin modules */
const MyWillBookSuperAdminRoutes = lazy(() => import('./modules/mywillbook-super-admin/routes/MyWillBookSuperAdminRoutes'));

import { CartProvider } from './modules/user/context/CartContext';
import { WishlistProvider } from './modules/user/context/WishlistContext';
import { OrderProvider } from './modules/user/context/OrderContext';
import { TransportProvider } from './modules/user/context/TransportContext';
import { NotificationProvider } from './modules/user/context/NotificationContext';

import { LocationProvider } from './context/LocationContext';
import { AuthProvider } from './context/AuthContext';
import { initializePushNotifications, setupForegroundNotificationHandler } from './services/pushNotificationService';
import { playRing } from './utils/notificationRing';

function App() {
  const location = useLocation();
  const isCaptainRoute = location.pathname.startsWith('/captain');
  const isSellerRoute = location.pathname.startsWith('/seller');
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isSuperAdminRoute = location.pathname.startsWith('/super-admin');
  const isBrandSuperAdminRoute = location.pathname.startsWith('/brand-super-admin');
  const isMyWillBookSuperAdminRoute = location.pathname.startsWith('/mywillbook-super-admin');

  // Initialize Firebase Push Notifications on App mount (SOP Standard)
  React.useEffect(() => {
    initializePushNotifications();

    setupForegroundNotificationHandler((payload) => {
      console.log('🔔 [App Notification Received]:', payload);
      if (window.location.pathname.startsWith('/employee')) {
        // update the bell and list at once (the employee panel rings for new notifications from there)
        window.dispatchEvent(new Event('employee-notifications-changed'));
        // a selfie reminder rings with the same sound captains hear, and refreshes the selfie status
        if (/^selfie_(due|overdue|missed)$/.test(String(payload?.data?.type || ''))) {
          playRing();
          window.dispatchEvent(new CustomEvent('employee-selfie-changed'));
        }
        if (payload?.data?.type === 'push_test') playRing({ maxMs: 6000 });
      }
      // Optional direct navigation if deep link provided
      if (payload?.data?.link) {
        // Handled or displayed via in-app toast
      }
    });
  }, []);
  
  // Bypass splash screen if accessing any specific sub-route or if splash has already been dismissed
  const isSpecificRoute = location.pathname !== '/' && location.pathname !== '';
  const hasSeenSplash = typeof window !== 'undefined' && sessionStorage.getItem('savitri_splash_seen') === 'true';
  const bypassSplash = isCaptainRoute || isSellerRoute || isAdminRoute || isSuperAdminRoute || isBrandSuperAdminRoute || isMyWillBookSuperAdminRoute || isSpecificRoute || hasSeenSplash;

  const [showSplash, setShowSplash] = useState(!bypassSplash);

  const handleGetStarted = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('savitri_splash_seen', 'true');
    }
    setShowSplash(false);
  };

  if (showSplash && !bypassSplash) {
    return <SplashScreen onGetStarted={handleGetStarted} />;
  }

  return (
    <div className="App">
      <ErrorBoundary>
        <AuthProvider>
          <LocationProvider>
            <NotificationProvider>
              <WishlistProvider>
                <CartProvider>
                  <OrderProvider>
                    <TransportProvider>
                      <Suspense fallback={<PageSkeleton />}>
                        <Routes>
                          <Route path="/captain/*" element={<DeliveryRoutes />} />
                          <Route path="/seller/*" element={<SellerRoutes />} />
                          <Route path="/admin/*" element={<AdminRoutes />} />
                          <Route path="/super-admin/*" element={<SuperAdminRoutes />} />
                          <Route path="/employee/*" element={<EmployeeRoutes />} />
                          <Route path="/city-admin/login" element={<CityAdminLogin />} />
                          <Route path="/brand-super-admin/*" element={<BrandSuperAdminRoutes />} />
                          <Route path="/mywillbook-super-admin/*" element={<MyWillBookSuperAdminRoutes />} />
                          <Route path="/*" element={<UserRoutes />} />
                        </Routes>
                      </Suspense>
                    </TransportProvider>
                  </OrderProvider>
                </CartProvider>
              </WishlistProvider>
            </NotificationProvider>
          </LocationProvider>
        </AuthProvider>
      </ErrorBoundary>
    </div>
  );
}

export default App;
