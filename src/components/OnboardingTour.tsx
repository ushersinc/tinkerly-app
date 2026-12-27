import React, { useState } from 'react';
import { ArrowRight, Compass, Users, ShoppingBag, BookOpen, Flag } from 'lucide-react';
import { TinkerlyMascot } from './Artwork';
import { Modal } from './Modal';
import type { NavTab } from '../types/tinkerly';

const TOUR_STEPS: {
  title: string;
  body: string;
  tab: NavTab;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    title: 'Community',
    body: 'See campus updates from authorised sources, upcoming events, and conversations with students at your university.',
    tab: 'community',
    icon: Users,
  },
  {
    title: 'Earn',
    body: 'Explore flexible ways to earn — errands, skills, services, and practical business ideas — before deciding how to start.',
    tab: 'earn',
    icon: Compass,
  },
  {
    title: 'Marketplace',
    body: 'Discover student-made products around campus. Checkout opens WhatsApp directly with clear honesty about external payments.',
    tab: 'marketplace',
    icon: ShoppingBag,
  },
  {
    title: 'Stories',
    body: 'Read real campus experiences, Tinkerly Originals, and student essays — and save favourites for offline reading.',
    tab: 'stories',
    icon: BookOpen,
  },
  {
    title: 'Clubs',
    body: 'Join interest groups across entrepreneurship, design, reading, photography, and technology to stay connected.',
    tab: 'clubs',
    icon: Flag,
  },
];

export const OnboardingTour: React.FC<{
  open: boolean;
  onClose: () => void;
  onVisitTab: (tab: NavTab) => void;
}> = ({ open, onClose, onVisitTab }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const current = TOUR_STEPS[stepIndex];
  const Icon = current.icon;

  const handleClose = () => {
    setStepIndex(0);
    onClose();
  };

  const handleNext = () => {
    if (stepIndex < TOUR_STEPS.length - 1) {
      setStepIndex((i) => i + 1);
    } else {
      handleClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Meet Tinkerly"
      subtitle={`Step ${stepIndex + 1} of ${TOUR_STEPS.length}`}
      size="sm"
    >
      <div className="space-y-5">
        <div className="flex items-center gap-4 rounded-2xl bg-[#F6EADB] dark:bg-[#223023] p-4">
          <TinkerlyMascot className="h-14 w-14 shrink-0" />
          <p className="text-sm text-[#182319] dark:text-[#FAF8F5] leading-relaxed">
            Hi, I&apos;m the Tinkerly guide. Let me walk you through the five spaces built to help you make the most of campus life.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20] p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4E4DD] dark:bg-[#3A2218] text-[#843216] dark:text-[#D96F4A]">
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              {current.title}
            </h3>
          </div>
          <p className="mt-3 text-sm text-[#5B5248] dark:text-[#C7BEB3] leading-relaxed">
            {current.body}
          </p>
          <button
            type="button"
            onClick={() => {
              onVisitTab(current.tab);
              handleClose();
            }}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#843216] dark:text-[#D96F4A] hover:underline"
          >
            Open {current.title}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Go to ${s.title}`}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-6 bg-[#843216] dark:bg-[#D96F4A]'
                  : 'w-2 bg-[#E8D7C1] dark:bg-[#354837]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2.5 text-sm font-medium text-[#5B5248] dark:text-[#C7BEB3] hover:text-[#182319] dark:hover:text-[#FAF8F5] transition-colors"
          >
            Skip tour
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-xl bg-[#843216] px-5 py-2.5 text-sm font-medium text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] transition-colors"
          >
            {stepIndex < TOUR_STEPS.length - 1 ? 'Next' : 'Finish'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </Modal>
  );
};
