import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, Link as LinkIcon, Loader2, X } from 'lucide-react';
import { uploadMediaImage } from '../../lib/supabase';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  folder: string;
  onChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  required?: boolean;
}

export function ImageUploadField({
  label,
  value,
  folder,
  onChange,
  onUploadingChange,
  required = false,
}: ImageUploadFieldProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const onUploadingChangeRef = useRef(onUploadingChange);
  onUploadingChangeRef.current = onUploadingChange;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onUploadingChangeRef.current?.(false);
    };
  }, []);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError(t('admin.common.imageSizeError'));
      return;
    }

    setError(null);
    setUploading(true);
    onUploadingChange?.(true);
    try {
      const publicUrl = await uploadMediaImage(file, folder);
      if (!mountedRef.current) return;
      onChange(publicUrl);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : t('admin.common.uploadFailed');
      setError(msg);
    } finally {
      if (mountedRef.current) {
        setUploading(false);
        onUploadingChange?.(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-[#4A3E34] uppercase tracking-wider">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>

      <div className="flex flex-col sm:flex-row gap-3 items-start">
        <div className="w-24 h-24 rounded-2xl border border-[#DFCBB5] bg-[#FAF7F2] overflow-hidden shrink-0 flex items-center justify-center relative">
          {value ? (
            <>
              <img
                src={value}
                alt="Preview"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <button
                type="button"
                onClick={() => onChange('')}
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                title={t('admin.common.clearImage')}
              >
                <X className="w-3 h-3" />
              </button>
            </>
          ) : (
            <Upload className="w-6 h-6 text-[#B38743]/50" />
          )}
        </div>

        <div className="flex-1 w-full space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#261E18] hover:bg-[#3D3228] disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('admin.common.uploading')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-[#E8C688]" />
                  <span>{t('admin.common.uploadToSupabase')}</span>
                </>
              )}
            </button>
            <span className="text-[11px] text-[#8C7D70]">{t('admin.common.imageHint')}</span>
          </div>

          <div className="relative">
            <LinkIcon className="w-3.5 h-3.5 text-[#8C7D70] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required={required}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="/cakes/10k/... or https://..."
              className="w-full bg-white rounded-xl pl-8 pr-3 py-2 text-xs border border-[#DDD0C2] focus:outline-none focus:border-[#B38743] transition-colors"
            />
          </div>

          {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}
