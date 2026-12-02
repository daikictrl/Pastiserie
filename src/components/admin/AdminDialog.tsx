import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface AdminDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  role?: 'dialog' | 'alertdialog';
  maxWidthClass?: string;
  showHeader?: boolean;
  closeDisabled?: boolean;
  children: ReactNode;
}

export function AdminDialog({
  open,
  onClose,
  title,
  role = 'dialog',
  maxWidthClass = 'max-w-xl',
  showHeader = true,
  closeDisabled = false,
  children,
}: AdminDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;

  const [portalEl] = useState<HTMLDivElement | null>(() =>
    typeof document !== 'undefined' ? document.createElement('div') : null
  );

  useLayoutEffect(() => {
    if (!open || !portalEl) return;

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.appendChild(portalEl);

    const inertElements: HTMLElement[] = [];
    for (const child of Array.from<Element>(document.body.children)) {
      if (
        child !== portalEl &&
        child instanceof HTMLElement &&
        !child.inert &&
        !child.hasAttribute('data-admin-toast')
      ) {
        child.inert = true;
        inertElements.push(child);
      }
    }

    const getFocusable = () => {
      const dialog = dialogRef.current;
      if (!dialog) return [];
      return Array.from<HTMLElement>(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) =>
          el.getClientRects().length > 0 && window.getComputedStyle(el).visibility !== 'hidden'
      );
    };

    const focusable = getFocusable();
    (focusable[0] ?? dialogRef.current)?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!closeDisabledRef.current) {
          e.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const items = getFocusable();
      if (items.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !dialog.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !dialog.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      for (const el of inertElements) {
        el.inert = false;
      }
      if (portalEl.parentNode === document.body) {
        document.body.removeChild(portalEl);
      }
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, [open, portalEl]);

  if (!open || !portalEl) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto font-poppins text-[#2D241E]">
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={
          showHeader
            ? `bg-white rounded-3xl border border-[#E8DDCE] shadow-2xl w-full ${maxWidthClass} my-auto overflow-hidden focus:outline-none`
            : `bg-white rounded-2xl border border-[#E8DDCE] shadow-2xl w-full ${maxWidthClass} p-6 space-y-4 focus:outline-none`
        }
      >
        {showHeader ? (
          <>
            <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#EFE7DE] flex items-center justify-between">
              <h3 id={titleId} className="font-playfair text-xl font-bold text-[#261E18]">
                {title}
              </h3>
              <button
                type="button"
                disabled={closeDisabled}
                onClick={onClose}
                aria-label={t('admin.common.close')}
                className="p-1.5 rounded-full hover:bg-[#EAE0D3] disabled:opacity-50 text-[#4A3E34] cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            {children}
          </>
        ) : (
          <>
            <h3 id={titleId} className="font-playfair text-xl font-bold text-[#261E18]">
              {title}
            </h3>
            {children}
          </>
        )}
      </div>
    </div>,
    portalEl
  );
}
