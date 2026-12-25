import React, { createContext, useContext, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * One POS, used by the Super Admin, Admin and Seller panels. The panels differ only in how they move between the
 * terminal and the history, and in that a seller bills at their own counter (no delivery orders).
 */
const PosNavContext = createContext(null);

export const PosNavProvider = ({ onOpenTerminal, onOpenHistory, children }) => {
  const value = useMemo(() => ({ openTerminal: onOpenTerminal, openHistory: onOpenHistory }), [onOpenTerminal, onOpenHistory]);
  return <PosNavContext.Provider value={value}>{children}</PosNavContext.Provider>;
};

export const usePosNav = () => {
  const given = useContext(PosNavContext);
  const navigate = useNavigate();
  const isSeller = useLocation().pathname.startsWith('/seller');
  const base = isSeller ? '/seller/pos' : '/super-admin/pos-billing';
  return {
    isSeller,
    openTerminal: given?.openTerminal || (() => navigate(base)),
    openHistory: given?.openHistory || (() => navigate(`${base}/history`)),
  };
};
