import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  kind: 'success' | 'info' | 'error';
}

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  return (
    <div
      className="pointer-events-none fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 sm:max-w-sm"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <ToastRow key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
};

const ToastRow: React.FC<{ toast: ToastMessage; onDismiss: (id: string) => void }> = ({
  toast,
  onDismiss,
}) => {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), 3600);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const Icon =
    toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertCircle : Info;

  return (
    <div
      className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-lg animate-tk-fade-up ${
        toast.kind === 'error'
          ? 'bg-[#FFF5F2] border-[#C95A3B] text-[#6E2810] dark:bg-[#2F1B16] dark:border-[#C95A3B] dark:text-[#FAF8F5]'
          : 'bg-[#182319] border-[#2A3B2C] text-[#FAF8F5] dark:bg-[#243326] dark:border-[#3A4E3C]'
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="flex-1 leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="shrink-0 opacity-70 hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
