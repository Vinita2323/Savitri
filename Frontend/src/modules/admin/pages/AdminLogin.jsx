import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, ArrowRight, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { authService } from '../../../services/authService';
import { useAuth } from '../../../context/AuthContext';

export const AdminLogin = () => {
  const navigate = useNavigate();
  const { syncAuthFromStorage, setAdminSessionValid } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Validate any existing remembered/session cookie before showing the form.
  useEffect(() => {
    let cancelled = false;
    const validateExistingSession = async () => {
      try {
        const res = await authService.getAdminProfile();
        if (!cancelled && res?.success && res.admin) {
          setAdminSessionValid?.(true);
          syncAuthFromStorage('admin');
          navigate('/admin', { replace: true });
          return;
        }
      } catch (e) {
        localStorage.removeItem('savitri_admin_token');
        localStorage.removeItem('savitri_admin_session');
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };
    validateExistingSession();
    return () => {
      cancelled = true;
    };
  }, [navigate, setAdminSessionValid, syncAuthFromStorage]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setErrorMsg('Please enter both admin email and password');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      const res = await authService.adminLogin(email.trim(), password, rememberMe);
      if (!res?.success) {
        throw new Error(res?.message || 'Invalid email or password');
      }
      setPassword('');
      setAdminSessionValid?.(true);
      syncAuthFromStorage('admin');
      setLoading(false);
      navigate('/admin', { replace: true });
    } catch (err) {
      setLoading(false);
      setAdminSessionValid?.(false);
      setErrorMsg(err.response?.data?.message || err.message || 'Invalid email or password');
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#1A2E0A] flex items-center justify-center p-4">
        <Loader2 className="animate-spin text-[#F7941D]" size={28} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#1A2E0A] flex items-center justify-center p-4 font-sans relative overflow-hidden">
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-[#79B433]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-[#0F1C06] border border-[#355A1C] rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10 space-y-6">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center p-3 bg-white rounded-2xl shadow-md mb-2">
            <img src="/LogoSavitri.png" alt="Savitri Logo" className="h-10 object-contain" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <ShieldCheck size={20} className="text-[#F7941D]" />
            <h1 className="text-xl font-bold text-white tracking-tight">Admin Portal</h1>
          </div>
          <p className="text-xs text-teal-300/70">Enter your credentials to access the system panel</p>
        </div>

        {errorMsg && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold p-3 rounded-xl text-center flex items-center justify-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-2" autoComplete="off">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">Admin Email</label>
            <div className="relative">
              <Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-300/60 pointer-events-none" />
              <input
                type="text"
                required
                name="admin-panel-email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="savitriadmin@savitri.com"
                className="w-full bg-[#1A2E0A] border border-[#355A1C] focus:border-[#F7941D] rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-teal-300/40 outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1.5">Password</label>
            <div className="relative">
              <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-300/60 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                name="admin-panel-password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full bg-[#1A2E0A] border border-[#355A1C] focus:border-[#F7941D] rounded-xl pl-10 pr-11 py-3 text-sm text-white placeholder-teal-300/40 outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-teal-300/70 hover:text-white bg-transparent border-none cursor-pointer p-1 rounded-md transition-colors"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 rounded border-[#355A1C] bg-[#1A2E0A] text-[#F7941D] focus:ring-[#F7941D] cursor-pointer"
            />
            <span className="text-xs font-medium text-slate-300">
              Remember me for 30 days
            </span>
          </label>
          <p className="text-[10px] text-teal-300/50 -mt-2 leading-relaxed">
            Remember me only extends a verified login session. It never grants access without valid credentials.
          </p>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#79B433] hover:bg-[#689A2B] text-white font-bold py-3.5 px-4 rounded-xl text-sm transition-all flex items-center justify-center gap-2 border-none cursor-pointer shadow-lg shadow-[#79B433]/20 mt-2 disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Authenticating...</span>
              </>
            ) : (
              <>
                <span>Sign In to Admin Panel</span>
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="text-center pt-2 border-t border-[#355A1C]/50">
          <p className="text-[11px] text-teal-300/50 font-mono">Savitri Admin Gateway</p>
        </div>
      </div>
    </div>
  );
};
