import React, { useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SuperAdminSidebar } from '../components/SuperAdminSidebar';

export const SuperAdminLayout = () => {
  const { pathname } = useLocation();
  const main = useRef(null);
  // pages share this scrolling area: each new page starts at its top, not where the last one was left
  useLayoutEffect(() => { main.current?.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="flex h-screen overflow-hidden bg-[#f8fafc] font-sans text-slate-800 select-none">
      <SuperAdminSidebar />
      <div className="relative flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        <main ref={main} className="sa-full-width min-w-0 flex-1 overflow-y-auto bg-[#f8fafc]">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
