import React from 'react';

type ArtVariant = 'terracotta' | 'sand' | 'forest' | 'clay';

const PALETTES: Record<ArtVariant, { bg: string; shapeA: string; shapeB: string; line: string; text: string }> = {
  terracotta: {
    bg: 'bg-[#843216] dark:bg-[#5E230F]',
    shapeA: '#F6EADB',
    shapeB: '#A64624',
    line: '#F4E4DD',
    text: 'text-[#FAF8F5]',
  },
  sand: {
    bg: 'bg-[#F6EADB] dark:bg-[#242F25]',
    shapeA: '#843216',
    shapeB: '#E8D7C1',
    line: '#182319',
    text: 'text-[#182319] dark:text-[#FAF8F5]',
  },
  forest: {
    bg: 'bg-[#182319] dark:bg-[#1E2E20]',
    shapeA: '#F6EADB',
    shapeB: '#843216',
    line: '#E8D7C1',
    text: 'text-[#FAF8F5]',
  },
  clay: {
    bg: 'bg-[#F4E4DD] dark:bg-[#2F211B]',
    shapeA: '#182319',
    shapeB: '#843216',
    line: '#843216',
    text: 'text-[#182319] dark:text-[#FAF8F5]',
  },
};

export const EditorialCover: React.FC<{
  variant: ArtVariant;
  label?: string;
  className?: string;
  aspect?: string;
}> = ({ variant, label, className = '', aspect = 'aspect-[4/3]' }) => {
  const p = PALETTES[variant];

  return (
    <div
      className={`relative overflow-hidden ${aspect} ${p.bg} ${className} flex items-end p-4`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 320 240"
        className="pointer-events-none absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        {variant === 'terracotta' && (
          <>
            <circle cx="248" cy="64" r="78" fill={p.shapeB} />
            <rect x="28" y="34" width="84" height="12" rx="6" fill={p.shapeA} fillOpacity="0.88" />
            <rect x="28" y="58" width="128" height="12" rx="6" fill={p.shapeA} fillOpacity="0.45" />
            <path d="M180 240C180 175 232 128 320 128V240H180Z" fill={p.shapeA} fillOpacity="0.18" />
            <circle cx="256" cy="70" r="24" fill={p.shapeA} fillOpacity="0.92" />
          </>
        )}
        {variant === 'sand' && (
          <>
            <rect x="196" y="24" width="96" height="148" rx="48" fill={p.shapeB} fillOpacity="0.8" />
            <circle cx="88" cy="84" r="46" fill={p.shapeA} fillOpacity="0.88" />
            <rect x="136" y="138" width="120" height="10" rx="5" fill={p.line} fillOpacity="0.2" />
            <rect x="136" y="158" width="84" height="10" rx="5" fill={p.line} fillOpacity="0.14" />
            <path d="M24 214L120 118L192 190L296 86" stroke={p.shapeA} strokeWidth="2.5" strokeOpacity="0.4" />
          </>
        )}
        {variant === 'forest' && (
          <>
            <rect x="184" y="-12" width="144" height="144" rx="28" fill={p.shapeB} fillOpacity="0.85" />
            <circle cx="72" cy="76" r="54" stroke={p.shapeA} strokeWidth="2" strokeOpacity="0.35" />
            <circle cx="72" cy="76" r="24" fill={p.shapeA} fillOpacity="0.9" />
            <path d="M0 198H320" stroke={p.line} strokeWidth="1.5" strokeOpacity="0.22" />
            <path d="M0 166H240" stroke={p.line} strokeWidth="1.5" strokeOpacity="0.14" />
          </>
        )}
        {variant === 'clay' && (
          <>
            <path d="M0 0H176L116 240H0V0Z" fill={p.shapeB} fillOpacity="0.14" />
            <circle cx="236" cy="108" r="56" fill={p.shapeB} fillOpacity="0.86" />
            <rect x="34" y="42" width="76" height="76" rx="18" fill={p.shapeA} fillOpacity="0.88" />
            <circle cx="72" cy="80" r="14" fill="#FAF8F5" />
            <path d="M168 188H288" stroke={p.shapeA} strokeWidth="2" strokeOpacity="0.25" />
          </>
        )}
      </svg>
      {label && (
        <span className={`relative z-10 font-display text-sm font-semibold tracking-tight ${p.text} truncate max-w-full`}>
          {label}
        </span>
      )}
    </div>
  );
};

/** Brand mascot emblem used only in onboarding and empty-state moments (not a chatbot). */
export const TinkerlyMascot: React.FC<{ className?: string }> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
    <rect width="96" height="96" rx="28" fill="#843216" />
    <rect x="20" y="26" width="56" height="14" rx="7" fill="#FAF8F5" />
    <rect x="41" y="26" width="14" height="46" rx="7" fill="#FAF8F5" />
    <circle cx="66" cy="64" r="9" fill="#F6EADB" />
    <circle cx="30" cy="62" r="5" fill="#F4E4DD" fillOpacity="0.85" />
  </svg>
);

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#843216" />
    <rect x="8" y="10.5" width="24" height="5.5" rx="2.75" fill="#FAF8F5" />
    <rect x="17" y="10.5" width="6" height="20" rx="3" fill="#FAF8F5" />
    <circle cx="28.5" cy="27" r="3" fill="#F6EADB" />
  </svg>
);
