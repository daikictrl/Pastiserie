import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lock, Mail, Eye, EyeOff, ArrowLeft, Loader2, ShieldAlert, Globe } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface AdminLoginProps {
  onSuccess?: () => void;
}

export default function AdminLogin({ onSuccess }: AdminLoginProps) {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language.startsWith('fr');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleLanguage = () => {
    void i18n.changeLanguage(isFr ? 'en' : 'fr');
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('admin.signInError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2D241E] font-poppins flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Subtle decorative warm glow */}
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[560px] bg-[#E8D4BA]/35 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#7A6D60] hover:text-[#261E18] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('admin.backToStorefront')}</span>
          </Link>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E6DDD2] text-[#4A3E34] text-xs font-medium hover:border-[#B38743] hover:text-[#B38743] transition-all shadow-xs cursor-pointer"
            aria-label="Toggle Language"
            title="Changer de langue / Change language"
          >
            <Globe className="w-3.5 h-3.5 text-[#B38743]" />
            <span className="uppercase font-semibold">{isFr ? 'FR' : 'EN'}</span>
          </button>
        </div>

        <div className="bg-white rounded-3xl border border-[#E8DDCE] shadow-xl p-7 sm:p-9">
          {/* Brand header */}
          <div className="flex flex-col items-center text-center mb-8">
            <img
              src="/Logo.jpeg"
              alt="Sweetmeats Logo"
              className="w-16 h-16 rounded-full object-cover border-2 border-[#D9C8B5] shadow-sm mb-4"
            />
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B38743] mb-1">
              {t('admin.studioTag')}
            </span>
            <h1 className="font-playfair text-2xl sm:text-3xl font-bold text-[#261E18]">
              {t('admin.portalTitle')}
            </h1>
            <p className="text-xs text-[#7A6D60] mt-1.5">
              {t('admin.portalSubtitle')}
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-login-email"
                className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-1.5"
              >
                {t('admin.emailLabel')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#9C8B7A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@sweetmeats.com"
                  className="w-full bg-[#FAF7F2] rounded-xl pl-10 pr-4 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-login-password"
                className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider mb-1.5"
              >
                {t('admin.passwordLabel')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9C8B7A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full bg-[#FAF7F2] rounded-xl pl-10 pr-11 py-3 text-sm border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] focus:bg-white transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C7D70] hover:text-[#261E18] p-1"
                  aria-label={showPassword ? t('admin.common.hidePassword') : t('admin.common.showPassword')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-60 text-white font-medium py-3.5 rounded-xl text-sm transition-all shadow-md hover:shadow-lg cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('admin.signingIn')}</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-[#E8C688]" />
                  <span>{t('admin.signIn')}</span>
                </>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-[#8C7D70] mt-5">
          {t('admin.protectedBy')}
        </p>
      </div>
    </div>
  );
}
