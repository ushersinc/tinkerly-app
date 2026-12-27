import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'drawer';
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  if (size === 'drawer') {
    return (
      <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
        <div
          className="fixed inset-0 bg-[#182319]/45 dark:bg-black/65 backdrop-blur-[2px] animate-tk-fade-in"
          onClick={onClose}
        />
        <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-[#FAF8F5] dark:bg-[#182319] border-l border-[#E8D7C1] dark:border-[#2A3B2C] shadow-2xl animate-tk-drawer-in">
          <div className="flex items-start justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] px-5 py-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5] truncate">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5B5248] hover:bg-[#F6EADB] hover:text-[#182319] dark:text-[#C7BEB3] dark:hover:bg-[#233224] dark:hover:text-[#FAF8F5] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </div>
      </div>
    );
  }

  const maxW =
    size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#182319]/45 dark:bg-black/65 backdrop-blur-[2px] animate-tk-fade-in"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${maxW} max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#FFFFFF] dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] shadow-2xl animate-tk-sheet-up sm:animate-tk-scale-in`}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#E8D7C1] dark:bg-[#314433] sm:hidden" />
        <div className="flex items-start justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#5B5248] hover:bg-[#F6EADB] hover:text-[#182319] dark:text-[#C7BEB3] dark:hover:bg-[#233224] dark:hover:text-[#FAF8F5] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">{children}</div>
      </div>
    </div>
  );
};
