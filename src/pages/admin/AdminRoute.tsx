import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Session } from '@supabase/supabase-js';
import { Loader2, ShieldAlert, LogOut, ArrowLeft, Globe } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import AdminLogin from './AdminLogin';
import AdminDashboard from './AdminDashboard';

export default function AdminRoute() {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [checkingRole, setCheckingRole] = useState(false);
  const verifyRequestIdRef = useRef(0);
  const verifiedAdminUserIdRef = useRef<string | null>(null);

  const toggleLanguage = () => {
    void i18n.changeLanguage(isFr ? 'en' : 'fr');
  };

  const verifyAdmin = useCallback(async (activeSession: Session | null) => {
    const requestId = ++verifyRequestIdRef.current;

    if (!activeSession?.user) {
      verifiedAdminUserIdRef.current = null;
      setIsAdmin(false);
      setCheckingRole(false);
      return;
    }

    const userId = activeSession.user.id;
    const isSameVerifiedAdmin = verifiedAdminUserIdRef.current === userId;

    if (!isSameVerifiedAdmin) {
      verifiedAdminUserIdRef.current = null;
      setIsAdmin(false);
      setCheckingRole(true);
    }

    try {
      const { data, error } = await supabase
        .from('admin_users')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();

      if (requestId !== verifyRequestIdRef.current) return;

      if (error) {
        console.error('Failed to verify admin membership:', error);
        verifiedAdminUserIdRef.current = null;
        setIsAdmin(false);
      } else {
        const confirmed = Boolean(data);
        verifiedAdminUserIdRef.current = confirmed ? userId : null;
        setIsAdmin(confirmed);
      }
    } finally {
      if (requestId === verifyRequestIdRef.current) {
        setCheckingRole(false);
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setAuthLoading(false);
      void verifyAdmin(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAuthLoading(false);
      void verifyAdmin(nextSession);
    });

    return () => {
      mounted = false;
      verifyRequestIdRef.current += 1;
      subscription.unsubscribe();
    };
  }, [verifyAdmin]);

  if (authLoading || checkingRole) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center gap-3 text-[#4A3E34]">
        <Loader2 className="w-8 h-8 animate-spin text-[#B38743]" />
        <p className="text-xs font-medium tracking-wide uppercase">{t('admin.verifyingAccess')}</p>
      </div>
    );
  }

  if (!session) {
    return <AdminLogin />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4 font-poppins">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#E8DDCE] shadow-xl p-8 text-center space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E6DDD2] text-[#4A3E34] text-xs font-medium hover:border-[#B38743] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#B38743]" />
              <span className="uppercase font-semibold">{isFr ? 'FR' : 'EN'}</span>
            </button>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="font-playfair text-2xl font-bold text-[#261E18]">
            {t('admin.restrictedTitle')}
          </h1>
          <p className="text-xs text-[#6B5E52] leading-relaxed">
            {t('admin.restrictedDesc', { email: session.user.email })}
          </p>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#E6DDD2] text-left text-[11px] text-[#6B5E52] space-y-1">
            <div className="font-semibold text-[#261E18]">{t('admin.userId')}</div>
            <div className="font-mono break-all select-all">{session.user.id}</div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#DDD0C2] text-xs font-medium text-[#261E18] hover:bg-[#FAF7F2] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('admin.storefront')}</span>
            </Link>
            <button
              type="button"
              onClick={() => void supabase.auth.signOut()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#261E18] hover:bg-[#3D3228] text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('admin.signOut')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <AdminDashboard adminEmail={session.user.email || 'Admin'} />;
}
