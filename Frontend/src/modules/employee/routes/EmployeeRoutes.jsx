import React, { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { EmployeeAuthProvider, useEmployeeAuth } from '../context/EmployeeAuthContext';
import EmployeeLayout from '../layouts/EmployeeLayout';
import { Spinner } from '../components/ui';

const EmployeeLogin = lazy(() => import('../pages/EmployeeLogin'));
const EmployeeRegister = lazy(() => import('../pages/EmployeeRegister'));
const EmployeeForgotPassword = lazy(() => import('../pages/EmployeeForgotPassword'));
const PortalDashboard = lazy(() => import('../pages/PortalDashboard'));
const PortalAttendance = lazy(() => import('../pages/PortalAttendance'));
const PortalTasks = lazy(() => import('../pages/PortalTasks'));
const PortalTaskDetail = lazy(() => import('../pages/PortalTaskDetail'));
const PortalLeaves = lazy(() => import('../pages/PortalLeaves'));
const PortalHolidays = lazy(() => import('../pages/PortalHolidays'));
const PortalNotifications = lazy(() => import('../pages/PortalNotifications'));
const PortalProfile = lazy(() => import('../pages/PortalProfile'));
const PortalSelfie = lazy(() => import('../pages/PortalSelfie'));
const PortalSalary = lazy(() => import('../pages/PortalSalary'));
const PortalDungPurchases = lazy(() => import('../pages/PortalDungPurchases'));
const PortalFarmerLogs = lazy(() => import('../pages/PortalFarmerLogs'));
const PortalDocuments = lazy(() => import('../pages/PortalDocuments'));

/** Employee-only guard: an unauthenticated visitor is sent to the employee login. Other roles' tokens are never used here. */
const EmployeeProtected = () => {
  const { isAuthenticated, checking } = useEmployeeAuth();
  const location = useLocation();
  // signed in and on a page: the "return here after login" value has done its job
  useEffect(() => { if (isAuthenticated && !checking) sessionStorage.removeItem('savitri_employee_auth_expired_redirect'); }, [isAuthenticated, checking]);
  if (checking) return <Spinner label="Checking your session…" />;
  if (!isAuthenticated) {
    sessionStorage.setItem('savitri_employee_auth_expired_redirect', location.pathname + location.search);
    return <Navigate to="/employee/login" replace />;
  }
  return <Outlet />;
};

/** Makes the employee portal installable as its own app. Linked only here, so no other panel is affected. */
const useEmployeeManifest = () => {
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/employee-manifest.json';
    document.head.appendChild(link);
    return () => link.remove();
  }, []);
};

export default function EmployeeRoutes() {
  useEmployeeManifest();
  return (
    <EmployeeAuthProvider>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="login" element={<EmployeeLogin />} />
          <Route path="register" element={<EmployeeRegister />} />
          <Route path="forgot-password" element={<EmployeeForgotPassword />} />
          <Route element={<EmployeeProtected />}>
            <Route element={<EmployeeLayout />}>
              <Route path="dashboard" element={<PortalDashboard />} />
              <Route path="attendance" element={<PortalAttendance />} />
              <Route path="tasks" element={<PortalTasks />} />
              <Route path="tasks/:id" element={<PortalTaskDetail />} />
              <Route path="leaves" element={<PortalLeaves />} />
              <Route path="holidays" element={<PortalHolidays />} />
              <Route path="notifications" element={<PortalNotifications />} />
              <Route path="profile" element={<PortalProfile />} />
              <Route path="selfie" element={<PortalSelfie />} />
              <Route path="salary" element={<PortalSalary />} />
              <Route path="dung-purchase" element={<PortalDungPurchases />} />
              <Route path="farmer-logs" element={<PortalFarmerLogs />} />
              <Route path="documents" element={<PortalDocuments />} />
              <Route index element={<Navigate to="dashboard" replace />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/employee/dashboard" replace />} />
        </Routes>
      </Suspense>
    </EmployeeAuthProvider>
  );
}
