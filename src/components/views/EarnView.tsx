import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Compass,
  Lightbulb,
  Plus,
  ShoppingBag,
  Wrench,
  BookOpen,
  ExternalLink,
  Award,
} from 'lucide-react';
import { EditorialCover } from '../Artwork';
import { Modal } from '../Modal';
import { buildWhatsAppUrl, formatGhs, formatRelativeTime, makeId } from '../../lib/storage';
import type {
  AppState,
  BusinessIdea,
  Campus,
  ErrandRequest,
  NavTab,
  RequestStatus,
  ServiceListing,
  University,
} from '../../types/tinkerly';

interface EarnViewProps {
  state: AppState;
  university: University;
  campus: Campus;
  onUpdateRequests: (updater: (prev: ErrandRequest[]) => ErrandRequest[]) => void;
  onUpdateServices: (updater: (prev: ServiceListing[]) => ServiceListing[]) => void;
  onCompleteTask: (taskId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onReportTarget: (targetType: 'request', targetId: string, label: string) => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

type EarnSection = 'overview' | 'ideas' | 'requests' | 'services' | 'resources';

const STATUS_LABELS: Record<RequestStatus, string> = {
  draft: 'Draft',
  review: 'Review',
  active: 'Active',
  accepted: 'Accepted',
  in_progress: 'In progress',
  completed: 'Completed',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  disputed: 'Disputed',
};

export const EarnView: React.FC<EarnViewProps> = ({
  state,
  university,
  campus,
  onUpdateRequests,
  onUpdateServices,
  onCompleteTask,
  onNavigate,
  onReportTarget,
  onNotify,
}) => {
  const [section, setSection] = useState<EarnSection>('overview');
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [selectedSituation, setSelectedSituation] = useState<string | null>(null);
  const [selectedIdea, setSelectedIdea] = useState<BusinessIdea | null>(null);
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [enquiryService, setEnquiryService] = useState<ServiceListing | null>(null);

  // Request creation form
  const [reqTitle, setReqTitle] = useState('');
  const [reqCategory, setReqCategory] = useState('Printing & Delivery');
  const [reqBudget, setReqBudget] = useState('');
  const [reqLocation, setReqLocation] = useState('');
  const [reqDue, setReqDue] = useState('');
  const [reqDesc, setReqDesc] = useState('');

  // Service creation form
  const [srvTitle, setSrvTitle] = useState('');
  const [srvCategory, setSrvCategory] = useState('Design');
  const [srvRate, setSrvRate] = useState('');
  const [srvTurnaround, setSrvTurnaround] = useState('');
  const [srvDesc, setSrvDesc] = useState('');

  const handleCreateRequest = (asDraft: boolean) => {
    if (!reqTitle.trim() || !reqDesc.trim()) {
      onNotify('Please enter a title and description for your request.', 'error');
      return;
    }
    const now = new Date().toISOString();
    const initialStatus: RequestStatus = asDraft ? 'draft' : 'review';
    const created: ErrandRequest = {
      id: makeId('req'),
      title: reqTitle.trim(),
      description: reqDesc.trim(),
      category: reqCategory,
      offeredBudgetGhs: Math.max(0, Number(reqBudget) || 0),
      location: reqLocation.trim() || campus.name,
      dueLabel: reqDue.trim() || 'Flexible',
      universityId: university.id,
      campusId: campus.id,
      posterId: state.user.id,
      posterName: state.user.displayName,
      status: initialStatus,
      createdAt: now,
      history: [
        {
          status: initialStatus,
          actorName: state.user.displayName,
          note: asDraft ? 'Saved request as draft.' : 'Submitted request for review.',
          at: now,
        },
      ],
    };
    onUpdateRequests((prev) => [created, ...prev]);
    setReqTitle('');
    setReqBudget('');
    setReqLocation('');
    setReqDue('');
    setReqDesc('');
    setRequestModalOpen(false);
    setSection('requests');
    onNotify(asDraft ? 'Request saved as draft.' : 'Request submitted for review.', 'success');
  };

  const transitionRequest = (req: ErrandRequest, next: RequestStatus, note: string) => {
    const now = new Date().toISOString();
    onUpdateRequests((prev) =>
      prev.map((item) => {
        if (item.id !== req.id) return item;
        const assignHelper =
          next === 'accepted' && !item.helperId
            ? { helperId: state.user.id, helperName: state.user.displayName }
            : {};
        return {
          ...item,
          ...assignHelper,
          status: next,
          history: [
            ...item.history,
            { status: next, actorName: state.user.displayName, note, at: now },
          ],
        };
      })
    );
    onNotify(`Request moved to ${STATUS_LABELS[next]}.`, 'success');
  };

  const handleCreateService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvTitle.trim() || !srvDesc.trim()) {
      onNotify('Add a service title and short description.', 'error');
      return;
    }
    const created: ServiceListing = {
      id: makeId('srv'),
      title: srvTitle.trim(),
      category: srvCategory,
      description: srvDesc.trim(),
      rateLabel: srvRate.trim() || 'Enquire for quote',
      providerId: state.user.id,
      providerName: state.user.displayName,
      providerVerified: state.user.sellerVerificationStatus === 'verified',
      providerWhatsApp: state.user.sellerWhatsApp || state.user.phone,
      universityId: university.id,
      campusId: campus.id,
      turnaround: srvTurnaround.trim() || 'By arrangement',
      artVariant: 'clay',
    };
    onUpdateServices((prev) => [created, ...prev]);
    setSrvTitle('');
    setSrvRate('');
    setSrvTurnaround('');
    setSrvDesc('');
    setServiceModalOpen(false);
    setSection('services');
    onNotify('Service listing added locally.', 'success');
  };

  const getRecommendation = () => {
    switch (selectedSituation) {
      case 'business':
        return {
          title: 'Marketplace & Seller Profile',
          desc: 'List your existing products with clear pickup points around campus and honest WhatsApp enquiry handoffs.',
          action: () => {
            setDiscoveryOpen(false);
            onNavigate('marketplace');
          },
          cta: 'Open Marketplace',
        };
      case 'skill':
        return {
          title: 'Skills & Services Directory',
          desc: 'Turn design, tutoring, photography, coding, or styling skills into clear campus service listings.',
          action: () => {
            setDiscoveryOpen(false);
            setSection('services');
          },
          cta: 'Browse Services',
        };
      case 'tasks':
        return {
          title: 'Errands & Student Requests',
          desc: 'Accept flexible campus tasks with a tracked lifecycle from Active through Confirmed.',
          action: () => {
            setDiscoveryOpen(false);
            setSection('requests');
          },
          cta: 'View Requests',
        };
      default:
        return {
          title: 'Start a Business Idea Library',
          desc: 'Explore practical, low-capital student business ideas with realistic costs, challenges, and first steps.',
          action: () => {
            setDiscoveryOpen(false);
            setSection('ideas');
          },
          cta: 'Explore Business Ideas',
        };
    }
  };

  const recommendation = getRecommendation();

  return (
    <div className="space-y-6 animate-tk-fade-up">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
            Earn
          </h1>
          <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3] max-w-2xl">
            Explore realistic ways to earn on campus—from small businesses and services to errands and practical business ideas. Open to explore with no activation fee charged.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDiscoveryOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#843216] px-5 py-2.5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <Compass className="h-4 w-4" />
          Guide my path
        </button>
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]">
        {(
          [
            ['overview', 'Explore routes'],
            ['ideas', 'Business ideas'],
            ['requests', `Requests (${state.requests.length})`],
            ['services', 'Skills & services'],
            ['resources', 'Resources & points'],
          ] as [EarnSection, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === id
                ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5]'
                : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                title: 'Marketplace',
                desc: 'Sell physical products directly to fellow students with transparent WhatsApp enquiries.',
                icon: ShoppingBag,
                cta: 'Open Marketplace',
                onClick: () => onNavigate('marketplace'),
              },
              {
                title: 'Errands & Student Requests',
                desc: 'Pick up short campus tasks tracked clearly from Active through Confirmed.',
                icon: Briefcase,
                cta: 'View active requests',
                onClick: () => setSection('requests'),
              },
              {
                title: 'Skills & Services',
                desc: 'Promote tutoring, design, photography, styling, or writing under your student profile.',
                icon: Wrench,
                cta: 'Browse services',
                onClick: () => setSection('services'),
              },
              {
                title: 'Start a Business',
                desc: 'Step-by-step campus business ideas covering startup materials, pricing, and pitfalls.',
                icon: Lightbulb,
                cta: 'Explore ideas',
                onClick: () => setSection('ideas'),
              },
              {
                title: 'Stories & Writing',
                desc: 'Share student experiences and explore future publishing opportunities honestly.',
                icon: BookOpen,
                cta: 'Open Stories',
                onClick: () => onNavigate('stories'),
              },
              {
                title: 'TinkerTasks & Learning',
                desc: 'Practical checklists and reward points (points are non-cash platform rewards).',
                icon: Award,
                cta: 'View resources',
                onClick: () => setSection('resources'),
              },
            ].map((route) => {
              const Icon = route.icon;
              return (
                <button
                  key={route.title}
                  type="button"
                  onClick={route.onClick}
                  className="group flex flex-col items-start rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 text-left hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-all"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F6EADB] dark:bg-[#223023] text-[#843216] dark:text-[#D96F4A]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {route.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-[#5B5248] dark:text-[#C7BEB3] leading-relaxed">
                    {route.desc}
                  </p>
                  <span className="mt-auto pt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#843216] dark:text-[#D96F4A] group-hover:translate-x-0.5 transition-transform">
                    {route.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#F6EADB]/80 dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] p-5 text-sm text-[#4C443B] dark:text-[#CEC6BC]">
            <strong className="font-semibold text-[#182319] dark:text-[#FAF8F5]">Commercial transparency:</strong>{' '}
            Earning access is currently open for exploration with no activation fee charged. Any future paid programmes, commissions, or Tinkerly payment protection will only appear once formally approved and implemented.
          </div>
        </div>
      )}

      {/* BUSINESS IDEAS */}
      {section === 'ideas' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {state.businessIdeas.map((idea) => (
            <button
              key={idea.id}
              type="button"
              onClick={() => {
                setSelectedIdea(idea);
                onCompleteTask('task-2');
              }}
              className="flex flex-col rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 text-left hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-colors"
            >
              <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                {idea.category} · {idea.accessLevel === 'free' ? 'Free guide' : 'Preview'}
              </div>
              <h2 className="mt-1.5 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                {idea.title}
              </h2>
              <p className="mt-2 text-sm text-[#5B5248] dark:text-[#C7BEB3] leading-relaxed">
                {idea.summary}
              </p>
              <div className="mt-auto pt-4 text-xs font-semibold text-[#843216] dark:text-[#D96F4A] inline-flex items-center gap-1.5">
                Read full breakdown
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* ERRANDS & REQUESTS */}
      {section === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
              Lifecycle: Draft → Review → Active → Accepted → In progress → Completed → Confirmed
            </p>
            <button
              type="button"
              onClick={() => setRequestModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] whitespace-nowrap self-start"
            >
              <Plus className="h-4 w-4" />
              Post request
            </button>
          </div>

          <div className="space-y-4">
            {state.requests.map((req) => {
              const isPoster = req.posterId === state.user.id;
              const isHelper = req.helperId === state.user.id;
              const isAdmin = state.user.role === 'admin';

              return (
                <article
                  key={req.id}
                  className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                        <span className="font-semibold text-[#843216] dark:text-[#D96F4A]">
                          {STATUS_LABELS[req.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{req.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>Posted by {req.posterName}</span>
                        {req.helperName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Helper: {req.helperName}</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                        {req.title}
                      </h3>
                      <p className="mt-1 text-sm text-[#4C443B] dark:text-[#CEC6BC]">
                        {req.description}
                      </p>
                      <p className="mt-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                        {req.location} · Due {req.dueLabel}
                      </p>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <div className="font-mono text-base font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                        {formatGhs(req.offeredBudgetGhs)}
                      </div>
                      <div className="text-[11px] text-[#5B5248] dark:text-[#BDB5AA]">
                        Offered budget
                      </div>
                    </div>
                  </div>

                  {/* Role-aware state transitions */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E8D7C1]/70 dark:border-[#2A3B2C]">
                    {req.status === 'draft' && isPoster && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'review', 'Submitted for campus review.')}
                        className="min-h-[38px] rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
                      >
                        Submit for review
                      </button>
                    )}
                    {req.status === 'review' && isAdmin && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'active', 'Approved by administrator.')}
                        className="min-h-[38px] rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
                      >
                        Approve to Active
                      </button>
                    )}
                    {req.status === 'active' && !isPoster && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'accepted', 'Accepted request to help.')}
                        className="min-h-[38px] rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
                      >
                        Accept request
                      </button>
                    )}
                    {req.status === 'accepted' && isHelper && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'in_progress', 'Work started.')}
                        className="min-h-[38px] rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
                      >
                        Mark In Progress
                      </button>
                    )}
                    {req.status === 'in_progress' && isHelper && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'completed', 'Helper marked work completed.')}
                        className="min-h-[38px] rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
                      >
                        Mark Completed
                      </button>
                    )}
                    {req.status === 'completed' && isPoster && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'confirmed', 'Poster confirmed completion.')}
                        className="min-h-[38px] rounded-xl bg-[#182319] px-3.5 text-xs font-semibold text-[#FAF8F5] dark:bg-[#F6EADB] dark:text-[#182319]"
                      >
                        Confirm Completed
                      </button>
                    )}
                    {(isPoster || isHelper) && !['confirmed', 'cancelled', 'disputed'].includes(req.status) && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'disputed', 'Flagged for administrative review.')}
                        className="min-h-[38px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3] hover:bg-[#F6EADB] dark:hover:bg-[#233224]"
                      >
                        Raise dispute
                      </button>
                    )}
                    {isPoster && ['draft', 'review', 'active'].includes(req.status) && (
                      <button
                        type="button"
                        onClick={() => transitionRequest(req, 'cancelled', 'Cancelled by poster.')}
                        className="min-h-[38px] rounded-xl px-3 text-xs font-medium text-[#843216] dark:text-[#D96F4A] hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                    {!isPoster && (
                      <button
                        type="button"
                        onClick={() => onReportTarget('request', req.id, req.title)}
                        className="ml-auto text-xs font-medium text-[#5B5248] hover:text-[#843216] dark:text-[#BDB5AA]"
                      >
                        Report
                      </button>
                    )}
                  </div>

                  {/* Audit Trail */}
                  <details className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    <summary className="cursor-pointer font-medium hover:text-[#182319] dark:hover:text-[#FAF8F5]">
                      Activity history ({req.history.length})
                    </summary>
                    <ul className="mt-2 space-y-1.5 pl-2 border-l border-[#E8D7C1] dark:border-[#2A3B2C]">
                      {req.history.map((h, i) => (
                        <li key={i} className="pl-2">
                          <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                            {STATUS_LABELS[h.status]}
                          </span>{' '}
                          — {h.actorName} ({formatRelativeTime(h.at)}): {h.note}
                        </li>
                      ))}
                    </ul>
                  </details>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* SKILLS & SERVICES */}
      {section === 'services' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
              Enquiries connect directly with student providers outside Tinkerly. No commission or booking guarantee is claimed.
            </p>
            <button
              type="button"
              onClick={() => setServiceModalOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] whitespace-nowrap self-start"
            >
              <Plus className="h-4 w-4" />
              List your skill
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {state.services.map((srv) => (
              <div
                key={srv.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319]"
              >
                <EditorialCover variant={srv.artVariant} label={srv.category} aspect="aspect-[16/9]" />
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    {srv.providerName} · {srv.providerVerified ? 'Verified provider' : 'Unverified'}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {srv.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-[#5B5248] dark:text-[#C7BEB3] leading-relaxed">
                    {srv.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-[#E8D7C1]/70 dark:border-[#2A3B2C] flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-[#182319] dark:text-[#FAF8F5]">
                      {srv.rateLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEnquiryService(srv)}
                      className="font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline"
                    >
                      Enquire
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RESOURCES & TINKERPOINTS */}
      {section === 'resources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Learning resources
            </h2>
            <div className="space-y-3">
              {state.learningResources.map((res) => (
                <div
                  key={res.id}
                  className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5"
                >
                  <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    {res.format} · {res.duration} · {res.accessLevel === 'free' ? 'Free' : 'Planned guide'}
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {res.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                    {res.description}
                  </p>
                  {res.id === 'res-2' && (
                    <button
                      type="button"
                      onClick={() => {
                        onCompleteTask('task-3');
                        onNotify('Safety checklist reviewed.', 'success');
                      }}
                      className="mt-3 text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline"
                    >
                      Mark checklist as read
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-[#F6EADB] dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] p-5">
              <div className="text-xs font-medium text-[#5B5248] dark:text-[#BDB5AA]">
                TinkerPoints (reward points, not cash)
              </div>
              <div className="mt-1 font-mono text-3xl font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                {state.user.tinkerPoints} pts
              </div>
              <p className="mt-2 text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
                TinkerPoints recognise helpful platform activity. They are not money, have no cash-equivalent balance, and redemption rules are not yet approved.
              </p>
            </div>

            <div className="space-y-2.5">
              {state.tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-start gap-3 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4"
                >
                  <CheckCircle2
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      task.completed
                        ? 'text-[#843216] dark:text-[#D96F4A]'
                        : 'text-[#D6C5B1] dark:text-[#3A4D3C]'
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]">
                        {task.title}
                      </h3>
                      <span className="font-mono text-xs text-[#5B5248] dark:text-[#BDB5AA] tabular-nums shrink-0">
                        +{task.points} pts
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5B5248] dark:text-[#C7BEB3]">
                      {task.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Guided Discovery Modal */}
      <Modal
        open={discoveryOpen}
        onClose={() => setDiscoveryOpen(false)}
        title="Find your starting route"
        subtitle="Optional quick guide — no commitment or fee required."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5">
            {[
              ['business', 'I already have a product or small business'],
              ['skill', 'I have a skill (design, tutoring, photo, hair, code)'],
              ['tasks', 'I prefer flexible campus tasks and errands'],
              ['exploring', 'I am not sure where to begin yet'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedSituation(id)}
                className={`min-h-[48px] rounded-xl border p-3.5 text-left text-sm font-medium transition-colors ${
                  selectedSituation === id
                    ? 'border-[#843216] bg-[#F4E4DD] text-[#182319] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#FAF8F5]'
                    : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#182319] dark:text-[#FAF8F5] hover:bg-[#FAF8F5] dark:hover:bg-[#223023]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {selectedSituation && (
            <div className="rounded-2xl bg-[#F6EADB] dark:bg-[#202E22] p-4 space-y-2 animate-tk-fade-up">
              <div className="text-xs font-medium text-[#843216] dark:text-[#D96F4A]">
                Recommended starting point
              </div>
              <h3 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                {recommendation.title}
              </h3>
              <p className="text-sm text-[#4C443B] dark:text-[#CEC6BC]">
                {recommendation.desc}
              </p>
              <button
                type="button"
                onClick={recommendation.action}
                className="mt-2 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
              >
                {recommendation.cta}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </Modal>

      {/* Business Idea Detail Modal */}
      <Modal
        open={!!selectedIdea}
        onClose={() => setSelectedIdea(null)}
        title={selectedIdea?.title ?? ''}
        subtitle={selectedIdea ? `${selectedIdea.category} · ${selectedIdea.accessLevel === 'free' ? 'Free guide' : 'Planned guide preview'}` : undefined}
        size="lg"
      >
        {selectedIdea && (
          <div className="space-y-4 text-sm text-[#352F29] dark:text-[#E2DBD2]">
            <p className="leading-relaxed">{selectedIdea.summary}</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E8D7C1] dark:border-[#2A3B2C]">
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Target customers</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.targetCustomers}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Startup requirements</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.startupRequirements}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Skills required</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.skillsRequired}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Materials needed</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.materialsNeeded}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Pricing considerations</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.pricingConsiderations}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]">Potential challenges</dt>
                <dd className="mt-0.5 text-[#5B5248] dark:text-[#C7BEB3]">{selectedIdea.challenges}</dd>
              </div>
            </dl>
            <div className="pt-2 border-t border-[#E8D7C1] dark:border-[#2A3B2C]">
              <h3 className="text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-2">
                First steps to test
              </h3>
              <ol className="space-y-1.5 list-decimal list-inside text-[#4C443B] dark:text-[#CEC6BC]">
                {selectedIdea.firstSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </Modal>

      {/* Post Request Modal */}
      <Modal
        open={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
        title="Post a student request"
        subtitle={`${university.shortName} · ${campus.name}`}
      >
        <div className="space-y-3.5">
          <input
            type="text"
            value={reqTitle}
            onChange={(e) => setReqTitle(e.target.value)}
            placeholder="Request title"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={reqCategory}
              onChange={(e) => setReqCategory(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
            >
              <option>Printing & Delivery</option>
              <option>Academic Help</option>
              <option>Campus Errand</option>
              <option>Tech Support</option>
            </select>
            <input
              type="number"
              min="0"
              value={reqBudget}
              onChange={(e) => setReqBudget(e.target.value)}
              placeholder="Offered budget (GH₵)"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={reqLocation}
              onChange={(e) => setReqLocation(e.target.value)}
              placeholder="Campus location"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
            <input
              type="text"
              value={reqDue}
              onChange={(e) => setReqDue(e.target.value)}
              placeholder="Needed by (e.g. Friday 3 PM)"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>
          <textarea
            rows={3}
            value={reqDesc}
            onChange={(e) => setReqDesc(e.target.value)}
            placeholder="Describe exactly what help you need..."
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => handleCreateRequest(true)}
              className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-4 text-sm font-medium text-[#182319] dark:text-[#FAF8F5]"
            >
              Save draft
            </button>
            <button
              type="button"
              onClick={() => handleCreateRequest(false)}
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Submit for review
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Service Modal */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title="List a skill or service"
        subtitle="Linked to your existing student account."
      >
        <form onSubmit={handleCreateService} className="space-y-3.5">
          <input
            type="text"
            value={srvTitle}
            onChange={(e) => setSrvTitle(e.target.value)}
            placeholder="Service title (e.g. Math Tutoring)"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={srvCategory}
              onChange={(e) => setSrvCategory(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
            >
              <option>Design</option>
              <option>Photography</option>
              <option>Tutoring</option>
              <option>Writing</option>
              <option>Programming</option>
              <option>Hair & Beauty</option>
            </select>
            <input
              type="text"
              value={srvRate}
              onChange={(e) => setSrvRate(e.target.value)}
              placeholder="Rate (e.g. From GH₵50 / hr)"
              className="min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>
          <input
            type="text"
            value={srvTurnaround}
            onChange={(e) => setSrvTurnaround(e.target.value)}
            placeholder="Availability / turnaround"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <textarea
            rows={3}
            value={srvDesc}
            onChange={(e) => setSrvDesc(e.target.value)}
            placeholder="What is included and how should students reach you?"
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setServiceModalOpen(false)}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#5B5248] dark:text-[#C7BEB3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Publish service
            </button>
          </div>
        </form>
      </Modal>

      {/* Service Enquiry Disclosure Modal */}
      <Modal
        open={!!enquiryService}
        onClose={() => setEnquiryService(null)}
        title="Leaving Tinkerly for WhatsApp"
        size="sm"
      >
        {enquiryService && (
          <div className="space-y-4 text-sm text-[#4C443B] dark:text-[#CEC6BC]">
            <p>
              You are about to message <strong>{enquiryService.providerName}</strong> externally on WhatsApp regarding <strong>{enquiryService.title}</strong>.
            </p>
            <div className="rounded-xl bg-[#F6EADB] dark:bg-[#202E22] p-3.5 text-xs leading-relaxed">
              Tinkerly does not process, hold, or guarantee external payments or bookings. Agree on scope, timelines, and payment clearly before committing.
            </div>
            <a
              href={buildWhatsAppUrl(
                enquiryService.providerWhatsApp,
                `Hi ${enquiryService.providerName}, I found "${enquiryService.title}" on Tinkerly and would like to enquire.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setEnquiryService(null)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Continue to WhatsApp
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        )}
      </Modal>
    </div>
  );
};
