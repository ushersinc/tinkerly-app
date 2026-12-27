import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'card'
            ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#843216] px-4 py-2.5 text-sm font-medium text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20] px-3 py-2 text-xs font-medium text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#263628] transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-4 w-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'card'
              ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#1E2B20] px-4 py-2.5 text-sm font-medium text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#263628] transition-colors whitespace-nowrap shrink-0'
              : 'inline-flex items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20] px-3 py-2 text-xs font-medium text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#263628] transition-colors whitespace-nowrap shrink-0'
          }
        >
          <Smartphone className="h-4 w-4" />
          Add to Home Screen
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install Tinkerly on iPhone or iPad"
          size="sm"
        >
          <ol className="space-y-3 text-sm text-[#182319] dark:text-[#FAF8F5] leading-relaxed">
            <li>1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
            <li>2. Scroll down and select <strong>Add to Home Screen</strong>.</li>
            <li>3. Tap <strong>Add</strong> to open Tinkerly offline like an app.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-5 w-full rounded-xl bg-[#843216] py-2.5 text-sm font-medium text-[#FAF8F5] hover:bg-[#6E2810] transition-colors"
          >
            Got it
          </button>
        </Modal>
      </>
    );
  }

  return null;
};
