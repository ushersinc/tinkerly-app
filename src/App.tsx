import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  Flag,
  Home,
  Lock,
  LogIn,
  Menu,
  Moon,
  Search,
  ShoppingBag,
  Sun,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import { BrandMark } from './components/Artwork';
import { AuthModal } from './components/auth/AuthModal';
import { Modal } from './components/Modal';
import { OnboardingTour } from './components/OnboardingTour';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { AdminView } from './components/views/AdminView';
import { ClubsView } from './components/views/ClubsView';
import { CommunityView } from './components/views/CommunityView';
import { EarnView } from './components/views/EarnView';
import { HomeView } from './components/views/HomeView';
import { MarketplaceView } from './components/views/MarketplaceView';
import { ProfileView } from './components/views/ProfileView';
import { StoriesView } from './components/views/StoriesView';
import { useAuth } from './hooks/useAuth';
import { isUuid, mapSnapshotToAppCollections, useCampusData } from './hooks/useCampusData';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTheme } from './hooks/useTheme';
import { formatRelativeTime, loadState, makeId, resetState, saveState } from './lib/storage';
import type {
  AppState,
  AuditLogEntry,
  CartItem,
  Club,
  CommunityPost,
  ErrandRequest,
  MarketplaceProduct,
  NavTab,
  ReportRecord,
  ServiceListing,
  StoryItem,
  UserProfile,
  VerificationStatus,
  VerificationSubmission,
  WhatsAppEnquiry,
} from './types/tinkerly';

const DESKTOP_NAV: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'community', label: 'Community' },
  { id: 'earn', label: 'Earn' },
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'stories', label: 'Stories' },
  { id: 'clubs', label: 'Clubs' },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [moreOpen, setMoreOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<MarketplaceProduct | null>(null);
  const [selectedStory, setSelectedStory] = useState<StoryItem | null>(null);
  const [reportDraft, setReportDraft] = useState<{
    targetType: ReportRecord['targetType'];
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('Misleading information');
  const [reportDetails, setReportDetails] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  const auth = useAuth();
  const campusData = useCampusData(auth.user?.id ?? null);
  const { preference: themePref, isDark, setTheme, toggleTheme } = useTheme();
  const isOnline = useOnlineStatus();

  // Persist every change locally
  useEffect(() => {
    saveState(state);
  }, [state]);

  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    setToasts((prev) => [...prev.slice(-2), { id: makeId('toast'), text, kind }]);
  }, []);

  useEffect(() => {
    if (auth.authRedirectError) {
      notify(auth.authRedirectError, 'error');
      auth.clearAuthRedirectError();
    }
  }, [auth.authRedirectError, auth.clearAuthRedirectError, notify]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const mutate = useCallback((updater: (prev: AppState) => AppState) => {
    setState((prev) => ({
      ...updater(prev),
      lastSavedAt: new Date().toISOString(),
    }));
  }, []);

  // Enrolled institutional identity (never overwritten by browsing selector)
  const enrolledUniversity = useMemo(
    () =>
      state.universities.find((u) => u.id === state.user.universityId) ??
      state.universities[0],
    [state.universities, state.user.universityId]
  );

  const enrolledCampus = useMemo(
    () =>
      enrolledUniversity.campuses.find((c) => c.id === state.user.campusId) ??
      enrolledUniversity.campuses[0],
    [enrolledUniversity, state.user.campusId]
  );

  // Separate browsing campus for exploration
  const currentUniversity = useMemo(
    () =>
      state.universities.find(
        (u) => u.id === (state.browsingUniversityId ?? state.user.universityId)
      ) ?? enrolledUniversity,
    [state.universities, state.browsingUniversityId, state.user.universityId, enrolledUniversity]
  );

  const currentCampus = useMemo(
    () =>
      currentUniversity.campuses.find(
        (c) => c.id === (state.browsingCampusId ?? state.user.campusId)
      ) ?? currentUniversity.campuses[0],
    [currentUniversity, state.browsingCampusId, state.user.campusId]
  );

  // Map local university/campus slugs <-> Supabase UUIDs for seamless P0-B integration
  const campusIdMaps = useMemo(() => {
    const localToDbUni = new Map<string, string>();
    const localToDbCampus = new Map<string, string>();
    const dbToLocalCampus = new Map<string, string>();
    for (const lu of state.universities) {
      const du = auth.universities.find((u) => u.slug.toLowerCase() === lu.id.toLowerCase());
      if (!du) continue;
      localToDbUni.set(lu.id, du.id);
      for (const lc of lu.campuses) {
        const dc = du.campuses.find((c) => c.name.toLowerCase() === lc.name.toLowerCase());
        if (!dc) continue;
        localToDbCampus.set(lc.id, dc.id);
        dbToLocalCampus.set(dc.id, lc.id);
      }
    }
    return { localToDbUni, localToDbCampus, dbToLocalCampus };
  }, [state.universities, auth.universities]);

  const activeAuthorName = auth.isAuthenticated
    ? auth.profile?.full_name?.trim() || auth.user?.email?.split('@')[0] || 'Student'
    : state.user.displayName;

  // Overlay live Supabase P0-B records without modifying or wiping tinkerly_state_v1
  const displayState = useMemo<AppState>(() => {
    if (!campusData.isLiveReady || !campusData.snapshot || auth.universities.length === 0) {
      return state;
    }
    const mapped = mapSnapshotToAppCollections(campusData.snapshot, auth.universities);
    const toLocalCampus = (dbId: string) => campusIdMaps.dbToLocalCampus.get(dbId) ?? dbId;
    return {
      ...state,
      posts: mapped.posts.map((p) => ({ ...p, campusId: toLocalCampus(p.campusId) })),
      clubs: mapped.clubs.map((c) => ({ ...c, campusId: toLocalCampus(c.campusId) })),
      products: mapped.products.map((p) => ({ ...p, campusId: toLocalCampus(p.campusId) })),
      enquiries: auth.isAuthenticated ? mapped.enquiries : state.enquiries,
      services: mapped.services.map((s) => ({ ...s, campusId: toLocalCampus(s.campusId) })),
      requests: mapped.requests.map((r) => ({ ...r, campusId: toLocalCampus(r.campusId) })),
      stories: mapped.stories,
      reports: auth.isAuthenticated ? mapped.reports : state.reports,
      notifications: auth.isAuthenticated ? mapped.notifications : state.notifications,
      tasks: mapped.tasks,
      user: auth.isAuthenticated
        ? {
            ...state.user,
            id: auth.user?.id ?? state.user.id,
            displayName: activeAuthorName,
            fullName: auth.profile?.full_name ?? state.user.fullName,
            email: auth.user?.email ?? state.user.email,
            phone: auth.profile?.phone_number ?? state.user.phone,
            tinkerPoints: mapped.tinkerPoints,
            studentVerificationStatus: auth.studentVerifiedInDb
              ? 'verified'
              : auth.latestOwnVerification?.status === 'pending'
              ? 'pending'
              : state.user.studentVerificationStatus,
          }
        : state.user,
    };
  }, [
    campusData.isLiveReady,
    campusData.snapshot,
    auth.universities,
    auth.isAuthenticated,
    auth.user,
    auth.profile,
    auth.studentVerifiedInDb,
    auth.latestOwnVerification,
    campusIdMaps.dbToLocalCampus,
    activeAuthorName,
    state,
  ]);

  const canShowAdminEntry = auth.isAuthenticated
    ? auth.hasRealAdminAccess
    : state.user.role === 'admin';

  const unreadNotifs = displayState.notifications.filter((n) => !n.read).length;

  const requireAuthForLiveWrite = useCallback(
    (actionLabel: string) => {
      if (!campusData.isLiveReady || !isOnline) return true;
      if (!auth.isAuthenticated || !auth.user) {
        notify(`Sign in to ${actionLabel}.`, 'info');
        setAuthModalMode('login');
        setAuthModalOpen(true);
        return false;
      }
      return true;
    },
    [campusData.isLiveReady, isOnline, auth.isAuthenticated, auth.user, notify]
  );

  const navigateTo = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Search results across allowed public campus records
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { id: string; type: string; title: string; subtitle: string; onOpen: () => void }[] = [];

    displayState.products.forEach((p) => {
      if (p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)) {
        results.push({
          id: p.id,
          type: 'Marketplace',
          title: p.title,
          subtitle: `${p.sellerBusiness} · GH₵${p.priceGhs}`,
          onOpen: () => {
            setSelectedProduct(p);
            setActiveTab('marketplace');
            setSearchOpen(false);
          },
        });
      }
    });
    displayState.services.forEach((s) => {
      if (s.title.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) {
        results.push({
          id: s.id,
          type: 'Service',
          title: s.title,
          subtitle: `${s.providerName} · ${s.rateLabel}`,
          onOpen: () => {
            setActiveTab('earn');
            setSearchOpen(false);
          },
        });
      }
    });
    displayState.clubs.forEach((c) => {
      if (c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)) {
        results.push({
          id: c.id,
          type: 'Club',
          title: c.name,
          subtitle: `${c.category} · ${c.memberCount} members`,
          onOpen: () => {
            setActiveTab('clubs');
            setSearchOpen(false);
          },
        });
      }
    });
    displayState.stories.forEach((s) => {
      if (s.title.toLowerCase().includes(q) || s.authorName.toLowerCase().includes(q)) {
        results.push({
          id: s.id,
          type: 'Story',
          title: s.title,
          subtitle: `${s.authorName} · ${s.readTime}`,
          onOpen: () => {
            setSelectedStory(s);
            setActiveTab('stories');
            setSearchOpen(false);
          },
        });
      }
    });
    displayState.posts.forEach((p) => {
      if ((p.title ?? '').toLowerCase().includes(q) || p.content.toLowerCase().includes(q)) {
        results.push({
          id: p.id,
          type: 'Community',
          title: p.title || p.content.slice(0, 56),
          subtitle: p.authorName,
          onOpen: () => {
            setActiveTab('community');
            setSearchOpen(false);
          },
        });
      }
    });
    return results.slice(0, 12);
  }, [
    searchQuery,
    displayState.products,
    displayState.services,
    displayState.clubs,
    displayState.stories,
    displayState.posts,
  ]);

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportDraft) return;
    if (campusData.isLiveReady && isOnline) {
      if (!requireAuthForLiveWrite('submit a report')) return;
      const dbUniId = campusIdMaps.localToDbUni.get(currentUniversity.id) ?? null;
      const dbCampusId = campusIdMaps.localToDbCampus.get(currentCampus.id) ?? null;
      void (async () => {
        const res = await campusData.actions.submitReport({
          universityId: dbUniId,
          campusId: dbCampusId,
          reporterId: auth.user!.id,
          reporterName: activeAuthorName,
          targetType: reportDraft.targetType,
          targetId: reportDraft.targetId,
          targetLabel: reportDraft.targetLabel,
          reason: reportReason,
          details: reportDetails.trim() || 'Submitted for administrative review.',
        });
        if (res.ok) {
          setReportDraft(null);
          setReportDetails('');
          notify('Report submitted for fair review.', 'success');
          void campusData.refresh();
        } else {
          notify(res.error.message, 'error');
        }
      })();
      return;
    }
    const record: ReportRecord = {
      id: makeId('rep'),
      targetType: reportDraft.targetType,
      targetId: reportDraft.targetId,
      targetLabel: reportDraft.targetLabel,
      reason: reportReason,
      details: reportDetails.trim() || 'Submitted for administrative review.',
      reporterId: state.user.id,
      reporterName: state.user.displayName,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    mutate((prev) => ({ ...prev, reports: [record, ...prev.reports] }));
    setReportDraft(null);
    setReportDetails('');
    notify('Report submitted for fair review.', 'success');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#182319] dark:bg-[#101711] dark:text-[#FAF8F5] transition-colors">
      {/* Top Bar — 3-zone contract */}
      <header className="sticky top-0 z-30 h-14 md:h-16 border-b border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5]/92 dark:bg-[#101711]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-offset-4"
          >
            <BrandMark className="h-7 w-7 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
              Tinkerly
            </span>
          </button>

          {/* Zone 2: Desktop primary navigation */}
          <nav
            className="hidden md:flex items-center gap-5 lg:gap-7"
            aria-label="Primary navigation"
          >
            {DESKTOP_NAV.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#843216] dark:text-[#D96F4A]'
                      : 'text-[#5B5248] dark:text-[#C7BEB3] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute -bottom-[17px] lg:-bottom-[19px] left-0 right-0 h-0.5 rounded-full bg-[#843216] dark:bg-[#D96F4A]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Essential utility controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search Tinkerly"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4C443B] hover:bg-[#F6EADB] dark:text-[#CEC6BC] dark:hover:bg-[#1E2B20] transition-colors"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#4C443B] hover:bg-[#F6EADB] dark:text-[#CEC6BC] dark:hover:bg-[#1E2B20] transition-colors"
            >
              {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={`Notifications (${unreadNotifs} unread)`}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[#4C443B] hover:bg-[#F6EADB] dark:text-[#CEC6BC] dark:hover:bg-[#1E2B20] transition-colors"
            >
              <Bell className="h-[18px] w-[18px]" />
              {unreadNotifs > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#843216] dark:bg-[#D96F4A]" />
              )}
            </button>
            {!auth.isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                }}
                aria-label="Sign in"
                className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#F6EADB] dark:bg-[#1E2B20] px-3 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2] hover:bg-[#F4E4DD] dark:hover:bg-[#2A3B2C] transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              aria-label="Open profile and settings"
              className={`relative ml-0.5 flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'profile' || activeTab === 'admin'
                  ? 'bg-[#843216] text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]'
                  : 'border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#233224]'
              }`}
            >
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">
                {auth.isAuthenticated
                  ? auth.profile?.full_name?.split(' ')[0] || 'Account'
                  : state.user.displayName}
              </span>
              {auth.isAuthenticated && (
                <span
                  aria-label="Signed in"
                  className="h-2 w-2 rounded-full bg-[#2E7D32] dark:bg-[#66BB6A] shrink-0"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-14">
        {activeTab === 'home' && (
          <HomeView
            state={displayState}
            university={currentUniversity}
            campus={currentCampus}
            enrolledCampusLabel={`${enrolledUniversity.shortName} · ${enrolledCampus.name}`}
            onNavigate={navigateTo}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              navigateTo('marketplace');
            }}
            onSelectStory={(s) => {
              setSelectedStory(s);
              navigateTo('stories');
            }}
            onOpenTour={() => setTourOpen(true)}
            onDismissOnboarding={() => mutate((prev) => ({ ...prev, onboardingDismissed: true }))}
            onSwitchCampus={(uId, cId) => {
              // Strictly update browsing campus — never mutate enrolled university_id/campus_id.
              mutate((prev) => ({
                ...prev,
                browsingUniversityId: uId,
                browsingCampusId: cId,
              }));
              if (auth.isAuthenticated) {
                const targetUni = state.universities.find((u) => u.id === uId);
                const dbUni = auth.universities.find(
                  (du) => du.slug.toLowerCase() === (targetUni?.id ?? '').toLowerCase()
                );
                const targetCamp = targetUni?.campuses.find((c) => c.id === cId);
                const dbCamp = dbUni?.campuses.find(
                  (dc) => dc.name.toLowerCase() === (targetCamp?.name ?? '').toLowerCase()
                );
                if (dbCamp) {
                  void auth.setBrowsingCampus(dbCamp.id);
                }
              }
              notify('Browsing campus updated (enrolled campus unchanged).', 'info');
            }}
          />
        )}

        {activeTab === 'community' && (
          <CommunityView
            state={displayState}
            university={currentUniversity}
            campus={currentCampus}
            onUpdatePosts={(updater: (p: CommunityPost[]) => CommunityPost[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, posts: updater(prev.posts) }));
                return;
              }
              if (!requireAuthForLiveWrite('interact with community posts')) return;
              const prevList = displayState.posts;
              const nextList = updater(prevList);
              void (async () => {
                // Created post
                if (nextList.length > prevList.length) {
                  const created = nextList.find((p) => !prevList.some((op) => op.id === p.id));
                  if (created) {
                    const dbUniId = campusIdMaps.localToDbUni.get(created.universityId);
                    const dbCampusId = campusIdMaps.localToDbCampus.get(created.campusId);
                    if (!dbUniId || !dbCampusId) {
                      notify('Select a valid campus before posting.', 'error');
                      return;
                    }
                    const res = await campusData.actions.createCommunityPost({
                      universityId: dbUniId,
                      campusId: dbCampusId,
                      authorId: auth.user!.id,
                      authorName: activeAuthorName,
                      category: created.category === 'campus_update' ? 'student_post' : created.category,
                      title: created.title,
                      content: created.content,
                      eventDate: created.eventDate,
                      eventTime: created.eventTime,
                      eventVenue: created.eventVenue,
                      eventOrganiser: created.eventOrganiser,
                      artVariant: created.artVariant,
                    });
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                  }
                  return;
                }
                // Deleted post
                if (nextList.length < prevList.length) {
                  const removed = prevList.find((op) => !nextList.some((p) => p.id === op.id));
                  if (removed && isUuid(removed.id)) {
                    const res = await campusData.actions.deleteCommunityPost(removed.id);
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                  }
                  return;
                }
                // Reaction toggle or new comment
                for (const nextP of nextList) {
                  const prevP = prevList.find((op) => op.id === nextP.id);
                  if (!prevP || !isUuid(nextP.id)) continue;
                  if (nextP.reactedByMe !== prevP.reactedByMe) {
                    const res = await campusData.actions.togglePostReaction(nextP.id);
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                    return;
                  }
                  if (nextP.comments.length > prevP.comments.length) {
                    const added = nextP.comments[nextP.comments.length - 1];
                    const res = await campusData.actions.addCommunityComment({
                      postId: nextP.id,
                      authorId: auth.user!.id,
                      authorName: activeAuthorName,
                      content: added.content,
                    });
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                    return;
                  }
                }
              })();
            }}
            onOpenClubs={() => navigateTo('clubs')}
            onReportTarget={(targetType, targetId, targetLabel) =>
              setReportDraft({ targetType, targetId, targetLabel })
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'clubs' && (
          <ClubsView
            state={displayState}
            university={currentUniversity}
            onUpdateClubs={(updater: (c: Club[]) => Club[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, clubs: updater(prev.clubs) }));
                return;
              }
              if (!requireAuthForLiveWrite('join clubs or post discussions')) return;
              const prevList = displayState.clubs;
              const nextList = updater(prevList);
              void (async () => {
                for (const nextC of nextList) {
                  const prevC = prevList.find((oc) => oc.id === nextC.id);
                  if (!prevC || !isUuid(nextC.id)) continue;
                  if (nextC.isJoined !== prevC.isJoined) {
                    const res = await campusData.actions.toggleClubMembership(nextC.id);
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                    return;
                  }
                  if (nextC.posts.length > prevC.posts.length) {
                    const added = nextC.posts.find((p) => !prevC.posts.some((op) => op.id === p.id));
                    if (added) {
                      const res = await campusData.actions.createClubPost({
                        clubId: nextC.id,
                        authorId: auth.user!.id,
                        authorName: activeAuthorName,
                        content: added.content,
                      });
                      if (!res.ok) notify(res.error.message, 'error');
                      else void campusData.refresh();
                    }
                    return;
                  }
                  for (const nextPost of nextC.posts) {
                    const prevPost = prevC.posts.find((op) => op.id === nextPost.id);
                    if (!prevPost || !isUuid(nextPost.id)) continue;
                    if (nextPost.reactedByMe !== prevPost.reactedByMe) {
                      const res = await campusData.actions.toggleClubPostReaction(nextPost.id);
                      if (!res.ok) notify(res.error.message, 'error');
                      else void campusData.refresh();
                      return;
                    }
                  }
                }
              })();
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'earn' && (
          <EarnView
            state={displayState}
            university={currentUniversity}
            campus={currentCampus}
            onUpdateRequests={(updater: (r: ErrandRequest[]) => ErrandRequest[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, requests: updater(prev.requests) }));
                return;
              }
              if (!requireAuthForLiveWrite('post or update campus requests')) return;
              const prevList = displayState.requests;
              const nextList = updater(prevList);
              void (async () => {
                if (nextList.length > prevList.length) {
                  const created = nextList.find((r) => !prevList.some((or) => or.id === r.id));
                  if (created) {
                    const dbUniId = campusIdMaps.localToDbUni.get(created.universityId);
                    const dbCampusId = campusIdMaps.localToDbCampus.get(created.campusId);
                    if (!dbUniId || !dbCampusId) {
                      notify('Select a valid campus before posting a request.', 'error');
                      return;
                    }
                    const res = await campusData.actions.createErrandRequest({
                      universityId: dbUniId,
                      campusId: dbCampusId,
                      posterId: auth.user!.id,
                      posterName: activeAuthorName,
                      title: created.title,
                      description: created.description,
                      category: created.category,
                      offeredBudgetGhs: created.offeredBudgetGhs,
                      location: created.location,
                      dueLabel: created.dueLabel,
                    });
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                  }
                  return;
                }
                for (const nextR of nextList) {
                  const prevR = prevList.find((or) => or.id === nextR.id);
                  if (!prevR || !isUuid(nextR.id)) continue;
                  if (nextR.status !== prevR.status && nextR.status !== 'draft' && nextR.status !== 'review') {
                    const latestNote = nextR.history[nextR.history.length - 1]?.note ?? 'Status updated';
                    const res = await campusData.actions.transitionErrandRequest(
                      nextR.id,
                      nextR.status,
                      latestNote
                    );
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                    return;
                  }
                }
              })();
            }}
            onUpdateServices={(updater: (s: ServiceListing[]) => ServiceListing[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, services: updater(prev.services) }));
                return;
              }
              if (!requireAuthForLiveWrite('publish a student service')) return;
              const prevList = displayState.services;
              const nextList = updater(prevList);
              const created = nextList.find((s) => !prevList.some((os) => os.id === s.id));
              if (!created) return;
              const phone = (auth.profile?.phone_number || state.user.sellerWhatsApp || state.user.phone || '').trim();
              if (phone.length < 7) {
                notify('Add your WhatsApp phone number in Profile Settings before listing a service.', 'error');
                return;
              }
              const dbUniId = campusIdMaps.localToDbUni.get(created.universityId);
              const dbCampusId = campusIdMaps.localToDbCampus.get(created.campusId);
              if (!dbUniId || !dbCampusId) {
                notify('Select a valid campus before publishing.', 'error');
                return;
              }
              void (async () => {
                const res = await campusData.actions.createServiceListing({
                  universityId: dbUniId,
                  campusId: dbCampusId,
                  providerId: auth.user!.id,
                  providerName: activeAuthorName,
                  providerWhatsApp: phone,
                  title: created.title,
                  category: created.category,
                  description: created.description,
                  rateLabel: created.rateLabel,
                  turnaround: created.turnaround,
                  artVariant: created.artVariant,
                });
                if (!res.ok) notify(res.error.message, 'error');
                else void campusData.refresh();
              })();
            }}
            onCompleteTask={(taskId) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => {
                  const task = prev.tasks.find((t) => t.id === taskId);
                  if (!task || task.completed) return prev;
                  return {
                    ...prev,
                    tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: true } : t)),
                    user: { ...prev.user, tinkerPoints: prev.user.tinkerPoints + task.points },
                  };
                });
                return;
              }
              if (!requireAuthForLiveWrite('claim non-cash TinkerPoints')) return;
              const liveTasks = campusData.snapshot?.tinkerTasks ?? [];
              const targetTask =
                liveTasks.find((t) => t.id === taskId) ||
                (taskId === 'task-2' ? liveTasks.find((t) => t.slug === 'join-first-club') : undefined) ||
                (taskId === 'task-3' ? liveTasks.find((t) => t.slug === 'share-helpful-tip') : undefined);
              if (!targetTask) {
                notify('Task is not available right now.', 'info');
                return;
              }
              void (async () => {
                const res = await campusData.actions.completeTinkerTask(targetTask.id);
                if (res.ok) {
                  notify(`Earned ${targetTask.points} non-cash TinkerPoints! Total: ${res.data}`, 'success');
                  void campusData.refresh();
                } else {
                  notify(res.error.message, res.error.code === 'conflict' ? 'info' : 'error');
                }
              })();
            }}
            onNavigate={navigateTo}
            onReportTarget={(targetType, targetId, targetLabel) =>
              setReportDraft({ targetType, targetId, targetLabel })
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'marketplace' && (
          <MarketplaceView
            state={displayState}
            university={currentUniversity}
            campus={currentCampus}
            cartOpen={cartOpen}
            onSetCartOpen={setCartOpen}
            selectedProduct={selectedProduct}
            onSelectProduct={setSelectedProduct}
            onUpdateProducts={(updater: (p: MarketplaceProduct[]) => MarketplaceProduct[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, products: updater(prev.products) }));
                return;
              }
              if (!requireAuthForLiveWrite('manage marketplace listings')) return;
              const prevList = displayState.products;
              const nextList = updater(prevList);
              void (async () => {
                if (nextList.length > prevList.length) {
                  const created = nextList.find((p) => !prevList.some((op) => op.id === p.id));
                  if (!created) return;
                  const phone = (auth.profile?.phone_number || state.user.sellerWhatsApp || state.user.phone || '').trim();
                  if (phone.length < 7) {
                    notify('Add your WhatsApp phone number in Profile Settings before listing a product.', 'error');
                    return;
                  }
                  const dbUniId = campusIdMaps.localToDbUni.get(created.universityId);
                  const dbCampusId = campusIdMaps.localToDbCampus.get(created.campusId);
                  if (!dbUniId || !dbCampusId) {
                    notify('Select a valid campus before publishing.', 'error');
                    return;
                  }
                  const res = await campusData.actions.createMarketplaceProduct({
                    universityId: dbUniId,
                    campusId: dbCampusId,
                    sellerId: auth.user!.id,
                    sellerName: activeAuthorName,
                    sellerBusiness: created.sellerBusiness || activeAuthorName,
                    sellerWhatsApp: phone,
                    title: created.title,
                    description: created.description,
                    priceGhs: created.priceGhs,
                    category: created.category,
                    condition: created.condition,
                    pickupLocation: created.pickupLocation,
                    stockNote: created.stockNote,
                    artVariant: created.artVariant,
                  });
                  if (!res.ok) notify(res.error.message, 'error');
                  else void campusData.refresh();
                  return;
                }
                if (nextList.length < prevList.length) {
                  const removed = prevList.find((op) => !nextList.some((p) => p.id === op.id));
                  if (removed && isUuid(removed.id)) {
                    const res = await campusData.actions.deleteMarketplaceProduct(removed.id);
                    if (!res.ok) notify(res.error.message, 'error');
                    else void campusData.refresh();
                  }
                }
              })();
            }}
            onUpdateCart={(updater: (c: CartItem[]) => CartItem[]) =>
              mutate((prev) => ({ ...prev, cart: updater(prev.cart) }))
            }
            onLogEnquiry={(enq: WhatsAppEnquiry) => {
              mutate((prev) => ({ ...prev, enquiries: [enq, ...prev.enquiries], cart: [] }));
              if (campusData.isLiveReady && isOnline && auth.isAuthenticated && auth.user) {
                void campusData.actions
                  .logMarketplaceEnquiry({
                    buyerId: auth.user.id,
                    items: enq.items,
                    note: enq.note,
                  })
                  .then((res) => {
                    if (res.ok) void campusData.refresh();
                  });
              }
            }}
            onReportTarget={(targetType, targetId, targetLabel) =>
              setReportDraft({ targetType, targetId, targetLabel })
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'stories' && (
          <StoriesView
            state={displayState}
            university={currentUniversity}
            selectedStory={selectedStory}
            onSelectStory={setSelectedStory}
            onUpdateStories={(updater: (s: StoryItem[]) => StoryItem[]) => {
              if (!campusData.isLiveReady || !isOnline) {
                mutate((prev) => ({ ...prev, stories: updater(prev.stories) }));
                return;
              }
              const prevList = displayState.stories;
              const nextList = updater(prevList);
              if (nextList.length > prevList.length) {
                notify('Community story submissions are moderated by editors; saved locally in your draft shelf.', 'info');
                mutate((prev) => ({ ...prev, stories: updater(prev.stories) }));
                return;
              }
              if (!requireAuthForLiveWrite('bookmark stories')) return;
              for (const nextS of nextList) {
                const prevS = prevList.find((os) => os.id === nextS.id);
                if (!prevS || !isUuid(nextS.id)) continue;
                if (nextS.saved !== prevS.saved) {
                  void campusData.actions
                    .toggleStoryBookmark(nextS.id, auth.user!.id, prevS.saved)
                    .then((res) => {
                      if (!res.ok) notify(res.error.message, 'error');
                      else void campusData.refresh();
                    });
                  return;
                }
              }
            }}
            onReportTarget={(targetType, targetId, targetLabel) =>
              setReportDraft({ targetType, targetId, targetLabel })
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            state={displayState}
            university={enrolledUniversity}
            campus={enrolledCampus}
            themePref={themePref}
            isSupabaseConfigured={auth.isConfigured}
            supabaseConfigReason={auth.configStatus.configured ? undefined : auth.configStatus.reason}
            isSupabaseAuthenticated={auth.isAuthenticated}
            authEmail={auth.user?.email ?? null}
            authProfile={auth.profile}
            authRoles={auth.roles}
            hasRealAdminAccess={auth.hasRealAdminAccess}
            dbUniversities={auth.universities}
            dbOwnVerifications={auth.ownVerifications}
            studentVerifiedInDb={auth.studentVerifiedInDb}
            onOpenAuth={(mode = 'login') => {
              setAuthModalMode(mode);
              setAuthModalOpen(true);
            }}
            onSignOut={async () => {
              const res = await auth.signOut();
              if (res.ok) {
                notify('Signed out. Local prototype data remains saved on this device.', 'info');
              } else {
                notify(res.error.message, 'error');
              }
            }}
            onSubmitDbVerification={async (uniId, campId, studentIdRef) => {
              const res = await auth.submitVerification(uniId, campId, studentIdRef);
              if (res.ok) return { ok: true };
              return { ok: false, message: res.error.message };
            }}
            onSetTheme={setTheme}
            onUpdateUser={(updater: (u: UserProfile) => UserProfile) =>
              mutate((prev) => ({ ...prev, user: updater(prev.user) }))
            }
            onAddVerification={(sub: VerificationSubmission) =>
              mutate((prev) => ({ ...prev, verifications: [sub, ...prev.verifications] }))
            }
            onReplaceState={(next) => setState(next)}
            onResetState={() => {
              setState(resetState());
              notify('Sample local workspace restored.', 'info');
            }}
            onOpenTour={() => setTourOpen(true)}
            onOpenAdmin={() => navigateTo('admin')}
            onNavigate={navigateTo}
            onReportIssue={() =>
              setReportDraft({
                targetType: 'user',
                targetId: 'general-support',
                targetLabel: 'Platform issue or user report',
              })
            }
            onNotify={notify}
          />
        )}

        {activeTab === 'admin' && (
          <AdminView
            state={displayState}
            isSupabaseAuthenticated={auth.isAuthenticated}
            authUserId={auth.user?.id ?? null}
            hasRealAdminAccess={auth.hasRealAdminAccess}
            realAdminRoles={auth.roles}
            dbUniversities={auth.universities}
            dbVerifications={auth.scopedVerifications}
            dbAuditLogs={auth.auditLogs}
            onReviewDbVerification={async (submissionId, status, note) => {
              const res = await auth.reviewVerification(submissionId, status, note);
              if (res.ok) return { ok: true };
              return { ok: false, message: res.error.message };
            }}
            onOpenAuth={() => {
              setAuthModalMode('login');
              setAuthModalOpen(true);
            }}
            onUpdateVerifications={(verId, status: VerificationStatus, reason) => {
              const now = new Date().toISOString();
              mutate((prev) => {
                const target = prev.verifications.find((v) => v.id === verId);
                const updatedVers = prev.verifications.map((v) =>
                  v.id === verId
                    ? { ...v, status, reviewedAt: now, rejectionReason: reason }
                    : v
                );
                const updatedUser =
                  target && target.userId === prev.user.id
                    ? {
                        ...prev.user,
                        studentVerificationStatus:
                          target.type === 'student' ? status : prev.user.studentVerificationStatus,
                        sellerVerificationStatus:
                          target.type === 'seller' ? status : prev.user.sellerVerificationStatus,
                      }
                    : prev.user;
                const log: AuditLogEntry = {
                  id: makeId('log'),
                  actorName: prev.user.displayName,
                  actorRole: 'admin',
                  action: `Reviewed ${target?.type ?? 'account'} verification`,
                  target: target?.userDisplayName ?? verId,
                  outcome: `${status}${reason ? ` — ${reason}` : ''}`,
                  at: now,
                };
                return {
                  ...prev,
                  verifications: updatedVers,
                  user: updatedUser,
                  auditLogs: [log, ...prev.auditLogs],
                };
              });
              notify(`Verification updated to ${status}.`, 'success');
            }}
            onUpdateReport={(reportId, status, outcome) => {
              if (campusData.isLiveReady && auth.isAuthenticated && auth.hasRealAdminAccess && isUuid(reportId)) {
                if (status === 'open') return;
                void campusData.actions.resolveReport(reportId, status, outcome).then((res) => {
                  if (res.ok) {
                    notify('Report status saved to Supabase.', 'success');
                    void campusData.refresh();
                    void auth.refresh();
                  } else {
                    notify(res.error.message, 'error');
                  }
                });
                return;
              }
              const now = new Date().toISOString();
              mutate((prev) => {
                const target = prev.reports.find((r) => r.id === reportId);
                const log: AuditLogEntry = {
                  id: makeId('log'),
                  actorName: prev.user.displayName,
                  actorRole: 'admin',
                  action: 'Updated report outcome',
                  target: target?.targetLabel ?? reportId,
                  outcome: `${status} — ${outcome}`,
                  at: now,
                };
                return {
                  ...prev,
                  reports: prev.reports.map((r) =>
                    r.id === reportId ? { ...r, status, outcome } : r
                  ),
                  auditLogs: [log, ...prev.auditLogs],
                };
              });
              notify('Report status saved.', 'success');
            }}
            onPublishOfficialUpdate={(post, log) => {
              if (campusData.isLiveReady && auth.isAuthenticated && auth.hasRealAdminAccess) {
                const dbUniId = campusIdMaps.localToDbUni.get(post.universityId);
                const dbCampusId = campusIdMaps.localToDbCampus.get(post.campusId);
                if (!dbUniId || !dbCampusId) {
                  notify('Select a valid campus before publishing.', 'error');
                  return;
                }
                void campusData.actions
                  .publishOfficialUpdate({
                    universityId: dbUniId,
                    campusId: dbCampusId,
                    title: post.title || 'Official Campus Update',
                    content: post.content,
                    artVariant: post.artVariant,
                  })
                  .then((res) => {
                    if (res.ok) {
                      notify('Official campus update published to Supabase.', 'success');
                      void campusData.refresh();
                      void auth.refresh();
                    } else {
                      notify(res.error.message, 'error');
                    }
                  });
                return;
              }
              mutate((prev) => ({
                ...prev,
                posts: [post, ...prev.posts],
                auditLogs: [log, ...prev.auditLogs],
              }));
            }}
            onReturnToProfile={() => navigateTo('profile')}
            onNotify={notify}
          />
        )}
      </main>

      {/* Quiet Footer (desktop/tablet) */}
      <footer className="hidden md:block border-t border-[#E8D7C1] dark:border-[#2A3B2C] py-6">
        <div className="mx-auto max-w-7xl px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
          <span>Tinkerly — Discover. Connect. Earn. Grow.</span>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setTourOpen(true)} className="hover:text-[#182319] dark:hover:text-[#FAF8F5]">
              Campus tour
            </button>
            <button
              type="button"
              onClick={() =>
                setReportDraft({
                  targetType: 'user',
                  targetId: 'general-support',
                  targetLabel: 'Platform issue or user report',
                })
              }
              className="hover:text-[#182319] dark:hover:text-[#FAF8F5]"
            >
              Report an issue
            </button>
            <button type="button" onClick={() => navigateTo('profile')} className="hover:text-[#182319] dark:hover:text-[#FAF8F5]">
              Offline data & settings
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (thumb zone, <= 15% sticky cap with 56px top bar) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe border-t border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5]/95 dark:bg-[#101711]/95 backdrop-blur-md grid grid-cols-5"
        aria-label="Mobile navigation"
      >
        {(
          [
            ['home', 'Home', Home],
            ['community', 'Feed', Users],
            ['earn', 'Earn', Compass],
            ['marketplace', 'Market', ShoppingBag],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateTo(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
                active
                  ? 'text-[#843216] dark:text-[#D96F4A]'
                  : 'text-[#5B5248] dark:text-[#BDB5AA]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
            ['stories', 'clubs', 'profile', 'admin'].includes(activeTab)
              ? 'text-[#843216] dark:text-[#D96F4A]'
              : 'text-[#5B5248] dark:text-[#BDB5AA]'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More spaces"
        subtitle={`${currentUniversity.shortName} · ${currentCampus.name}`}
      >
        <div className="space-y-2">
          {[
            { label: 'Stories', desc: 'Experiences & student writing', icon: BookOpen, action: () => navigateTo('stories') },
            { label: 'Clubs', desc: 'Interest groups & activities', icon: Flag, action: () => navigateTo('clubs') },
            { label: 'Profile & Settings', desc: 'Verification, theme, offline backups', icon: User, action: () => navigateTo('profile') },
            { label: 'Campus Tour', desc: 'Revisit the Tinkerly walkthrough', icon: Compass, action: () => { setMoreOpen(false); setTourOpen(true); } },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="flex w-full min-h-[56px] items-center gap-3.5 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-4 py-3 text-left"
              >
                <Icon className="h-5 w-5 text-[#843216] dark:text-[#D96F4A] shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]">{item.label}</div>
                  <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">{item.desc}</div>
                </div>
              </button>
            );
          })}
          {!auth.isAuthenticated && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                setAuthModalMode('login');
                setAuthModalOpen(true);
              }}
              className="flex w-full min-h-[56px] items-center gap-3.5 rounded-2xl bg-[#843216] dark:bg-[#D96F4A] px-4 py-3 text-left text-[#FAF8F5] dark:text-[#182319]"
            >
              <LogIn className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-sm font-semibold">Sign in or register</div>
                <div className="text-xs opacity-85">Email OTP via Supabase Auth</div>
              </div>
            </button>
          )}
          {canShowAdminEntry && (
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className="flex w-full min-h-[56px] items-center gap-3.5 rounded-2xl bg-[#182319] dark:bg-[#F6EADB] px-4 py-3 text-left text-[#FAF8F5] dark:text-[#182319]"
            >
              <Lock className="h-5 w-5 shrink-0" />
              <div>
                <div className="text-sm font-semibold">
                  {auth.isAuthenticated ? 'Admin Console' : 'Admin Preview (local)'}
                </div>
                <div className="text-xs opacity-80">
                  {auth.isAuthenticated
                    ? 'RLS-scoped verification & audit logs'
                    : 'UI preview only — no backend privileges'}
                </div>
              </div>
            </button>
          )}
        </div>
      </Modal>

      {/* Search Modal */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search Tinkerly"
        subtitle="Products, services, clubs, stories, and public campus posts"
      >
        <div className="space-y-4">
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search e.g. tote, tutoring, photography..."
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          {!searchQuery.trim() ? (
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
              Private verification records and account information are never included in search results.
            </p>
          ) : searchResults.length === 0 ? (
            <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">No matching campus records found.</p>
          ) : (
            <div className="divide-y divide-[#E8D7C1] dark:divide-[#2A3B2C]">
              {searchResults.map((res) => (
                <button
                  key={`${res.type}-${res.id}`}
                  type="button"
                  onClick={res.onOpen}
                  className="w-full py-3 text-left hover:opacity-80"
                >
                  <div className="text-[11px] font-semibold text-[#843216] dark:text-[#D96F4A]">
                    {res.type}
                  </div>
                  <div className="text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {res.title}
                  </div>
                  <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">{res.subtitle}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Notifications Drawer */}
      <Modal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="Notifications"
        size="drawer"
      >
        <div className="space-y-4">
          {unreadNotifs > 0 && (
            <button
              type="button"
              onClick={() => {
                if (campusData.isLiveReady && auth.isAuthenticated && auth.user) {
                  void campusData.actions.markAllNotificationsRead(auth.user.id).then((res) => {
                    if (res.ok) void campusData.refresh();
                  });
                  return;
                }
                mutate((prev) => ({
                  ...prev,
                  notifications: prev.notifications.map((n) => ({ ...n, read: true })),
                }));
              }}
              className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline"
            >
              Mark all as read
            </button>
          )}
          <div className="space-y-2.5">
            {displayState.notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (campusData.isLiveReady && auth.isAuthenticated && isUuid(n.id)) {
                    void campusData.actions.markNotificationRead(n.id).then((res) => {
                      if (res.ok) void campusData.refresh();
                    });
                  } else {
                    mutate((prev) => ({
                      ...prev,
                      notifications: prev.notifications.map((item) =>
                        item.id === n.id ? { ...item, read: true } : item
                      ),
                    }));
                  }
                  if (n.targetTab) navigateTo(n.targetTab);
                  setNotifOpen(false);
                }}
                className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                  n.read
                    ? 'border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20]'
                    : 'border-[#843216]/35 dark:border-[#D96F4A]/35 bg-[#F6EADB] dark:bg-[#223023]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {n.title}
                  </span>
                  <span className="text-[11px] text-[#5B5248] dark:text-[#BDB5AA] shrink-0">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#4C443B] dark:text-[#CEC6BC]">{n.body}</p>
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Report Modal */}
      <Modal
        open={!!reportDraft}
        onClose={() => setReportDraft(null)}
        title="Submit a report"
        subtitle={reportDraft?.targetLabel}
        size="sm"
      >
        <form onSubmit={handleSubmitReport} className="space-y-4">
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
          >
            <option>Misleading information</option>
            <option>Harassment or abusive content</option>
            <option>Suspicious listing or scam attempt</option>
            <option>Copyright or plagiarism concern</option>
            <option>Other concern</option>
          </select>
          <textarea
            rows={3}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Share context so reviewers can investigate fairly..."
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportDraft(null)}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#5B5248] dark:text-[#C7BEB3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Submit report
            </button>
          </div>
        </form>
      </Modal>

      {/* Supabase Email OTP Authentication Modal */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        universities={auth.universities}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => {
          void auth.refresh();
        }}
        onNotify={notify}
      />

      {/* Mascot-guided onboarding tour */}
      <OnboardingTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onVisitTab={navigateTo}
      />

      {/* Real offline connectivity banner (only shown when actually offline) */}
      {!isOnline && (
        <div
          className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#182319] border border-[#843216] px-3.5 py-2 text-xs font-medium text-[#FAF8F5] shadow-lg animate-tk-fade-up"
          role="status"
        >
          <WifiOff className="h-4 w-4 text-[#D96F4A]" />
          Offline mode — changes are saved on this device.
        </div>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
