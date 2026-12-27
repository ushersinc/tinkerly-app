import React from 'react';
import {
  ArrowRight,
  Compass,
  ShoppingBag,
  Users,
  BookOpen,
  Flag,
  MapPin,
  X,
} from 'lucide-react';
import { EditorialCover, TinkerlyMascot } from '../Artwork';
import { formatGhs, formatRelativeTime } from '../../lib/storage';
import type {
  AppState,
  NavTab,
  MarketplaceProduct,
  StoryItem,
  University,
  Campus,
} from '../../types/tinkerly';

interface HomeViewProps {
  state: AppState;
  university: University;
  campus: Campus;
  enrolledCampusLabel?: string;
  onNavigate: (tab: NavTab) => void;
  onSelectProduct: (product: MarketplaceProduct) => void;
  onSelectStory: (story: StoryItem) => void;
  onOpenTour: () => void;
  onDismissOnboarding: () => void;
  onSwitchCampus: (universityId: string, campusId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  university,
  campus,
  enrolledCampusLabel,
  onNavigate,
  onSelectProduct,
  onSelectStory,
  onOpenTour,
  onDismissOnboarding,
  onSwitchCampus,
}) => {
  const campusPosts = state.posts.filter(
    (p) => p.universityId === university.id && p.campusId === campus.id
  );
  const officialUpdates = campusPosts.filter((p) => p.category === 'campus_update').slice(0, 2);
  const upcomingEvents = campusPosts.filter((p) => p.category === 'event').slice(0, 2);
  const featuredProducts = state.products
    .filter((p) => p.universityId === university.id)
    .slice(0, 3);
  const fallbackProducts = featuredProducts.length > 0 ? featuredProducts : state.products.slice(0, 3);
  const trendingStories = state.stories.slice(0, 2);

  const quickActions: { label: string; desc: string; tab: NavTab; icon: React.FC<{ className?: string }> }[] = [
    { label: 'Explore Earn', desc: 'Ideas, errands & services', tab: 'earn', icon: Compass },
    { label: 'Marketplace', desc: 'Student goods on campus', tab: 'marketplace', icon: ShoppingBag },
    { label: 'Community', desc: 'Updates, events & posts', tab: 'community', icon: Users },
    { label: 'Stories', desc: 'Experiences & guides', tab: 'stories', icon: BookOpen },
    { label: 'Clubs', desc: 'Campus groups & circles', tab: 'clubs', icon: Flag },
  ];

  const firstName = state.user.displayName.split(' ')[0];
  const isBrowsingOtherCampus =
    !!enrolledCampusLabel && enrolledCampusLabel !== `${university.shortName} · ${campus.name}`;

  return (
    <div className="space-y-10 animate-tk-fade-up">
      {/* Hero section — single focal anchor + campus selector */}
      <section className="rounded-3xl bg-[#F6EADB] dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3]">
                <MapPin className="h-3.5 w-3.5 text-[#843216] dark:text-[#D96F4A]" />
                <span>{university.shortName}</span>
                <span aria-hidden="true">·</span>
                <span>{campus.name}</span>
                {isBrowsingOtherCampus && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#843216] dark:text-[#D96F4A]">
                      Exploring (enrolled: {enrolledCampusLabel})
                    </span>
                  </>
                )}
              </div>

              <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3.15rem)] font-semibold leading-[1.08] tracking-tight text-[#182319] dark:text-[#FAF8F5] text-balance">
                Good to see you, {firstName}. Find something useful to do today.
              </h1>

              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#4C443B] dark:text-[#CEC6BC]">
                Discover flexible ways to earn, share skills, buy safely from fellow students, and stay close to what is happening on campus.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('earn')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#843216] px-5 py-2.5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] active:scale-[0.99] transition-all whitespace-nowrap shrink-0"
              >
                Explore earning paths
                <ArrowRight className="h-4 w-4" />
              </button>

              <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E8D7C1] dark:border-[#324634] bg-[#FFFFFF] dark:bg-[#202E22] px-3 text-xs font-medium text-[#182319] dark:text-[#FAF8F5]">
                <span className="sr-only">Switch campus</span>
                <select
                  value={`${university.id}::${campus.id}`}
                  onChange={(e) => {
                    const [uId, cId] = e.target.value.split('::');
                    onSwitchCampus(uId, cId);
                  }}
                  className="bg-transparent py-2 pr-1 text-xs font-medium text-[#182319] dark:text-[#FAF8F5] focus:outline-none max-w-[200px]"
                >
                  {state.universities.map((u) =>
                    u.campuses.map((c) => (
                      <option
                        key={`${u.id}::${c.id}`}
                        value={`${u.id}::${c.id}`}
                        className="bg-[#FFFFFF] text-[#182319] dark:bg-[#182319] dark:text-[#FAF8F5]"
                      >
                        {u.shortName} — {c.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[200px] lg:min-h-full">
            <EditorialCover
              variant="terracotta"
              aspect="aspect-auto h-full w-full min-h-[200px]"
              className="h-full"
            />
            <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8 bg-gradient-to-t from-[#182319]/65 via-[#182319]/15 to-transparent">
              <p className="text-xs font-medium text-[#F6EADB]/90">
                Student ecosystem · Ghana
              </p>
              <p className="mt-1 font-display text-xl font-semibold text-[#FAF8F5] leading-snug">
                Discover. Connect. Earn. Grow.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#F6EADB] tabular-nums">
                <span>{campusPosts.length} campus posts</span>
                <span aria-hidden="true">·</span>
                <span>{state.products.length} listings</span>
                <span aria-hidden="true">·</span>
                <span>{state.requests.filter((r) => r.status === 'active').length} open requests</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dismissible Mascot Tour Banner (never an arrival popup) */}
      {!state.onboardingDismissed && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4 sm:p-5">
          <div className="flex items-center gap-3.5 min-w-0">
            <TinkerlyMascot className="h-11 w-11 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5]">
                New to Tinkerly?
              </h2>
              <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                Take a quick guided tour through Community, Earn, Marketplace, Stories, and Clubs.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenTour}
              className="min-h-[40px] rounded-xl bg-[#F4E4DD] dark:bg-[#3A2218] px-4 py-2 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2] hover:bg-[#EED5CA] dark:hover:bg-[#4B2C1F] transition-colors whitespace-nowrap"
            >
              Take the tour
            </button>
            <button
              type="button"
              onClick={onDismissOnboarding}
              aria-label="Dismiss welcome banner"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Quick Access Strip */}
      <section aria-label="Quick access">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="group flex flex-col items-start gap-2.5 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4 text-left hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 hover:-translate-y-0.5 transition-all"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6EADB] dark:bg-[#223023] text-[#843216] dark:text-[#D96F4A] group-hover:bg-[#843216] group-hover:text-[#FAF8F5] dark:group-hover:bg-[#D96F4A] dark:group-hover:text-[#182319] transition-colors">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-display text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Campus Updates & Upcoming Events */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Campus updates & events
              </h2>
              <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA] mt-0.5">
                {university.shortName} · Official notices and student activities
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline whitespace-nowrap shrink-0"
            >
              View feed
            </button>
          </div>

          <div className="divide-y divide-[#E8D7C1] dark:divide-[#2A3B2C]">
            {[...officialUpdates, ...upcomingEvents].length === 0 ? (
              <div className="rounded-2xl bg-[#F6EADB]/60 dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] p-6 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                No campus updates posted for {campus.name} yet. Switch to Community to start a student post.
              </div>
            ) : (
              [...officialUpdates, ...upcomingEvents].map((post) => (
                <article
                  key={post.id}
                  onClick={() => onNavigate('community')}
                  className="py-4 first:pt-1 cursor-pointer group"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    <span className="font-semibold text-[#843216] dark:text-[#D96F4A]">
                      {post.category === 'campus_update' ? 'Official update' : 'Event'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{post.authorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(post.createdAt)}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5] group-hover:text-[#843216] dark:group-hover:text-[#D96F4A] transition-colors">
                    {post.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#4C443B] dark:text-[#CEC6BC] line-clamp-2 leading-relaxed">
                    {post.content}
                  </p>
                  {post.eventDate && (
                    <p className="mt-1.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                      {post.eventDate} · {post.eventTime} · {post.eventVenue}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Featured earning routes
              </h2>
              <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA] mt-0.5">
                Start exploring before committing
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('earn')}
              className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline whitespace-nowrap shrink-0"
            >
              Open Earn
            </button>
          </div>

          <div className="space-y-3">
            {state.businessIdeas.slice(0, 2).map((idea) => (
              <button
                key={idea.id}
                type="button"
                onClick={() => onNavigate('earn')}
                className="w-full text-left rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4 hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  <span>{idea.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{idea.accessLevel === 'free' ? 'Free guide' : 'Preview'}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5]">
                  {idea.title}
                </h3>
                <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3] line-clamp-2">
                  {idea.summary}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Marketplace Products */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Around the marketplace
            </h2>
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA] mt-0.5">
              Student-made and resale goods · External WhatsApp enquiry at checkout
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('marketplace')}
            className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline whitespace-nowrap shrink-0"
          >
            Browse all
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {fallbackProducts.map((product) => (
            <button
              key={product.id}
              type="button"
              onClick={() => onSelectProduct(product)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] text-left hover:-translate-y-0.5 hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-all"
            >
              <EditorialCover variant={product.artVariant} label={product.category} aspect="aspect-[4/3]" />
              <div className="flex flex-1 flex-col p-4">
                <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  {product.condition} · {product.sellerVerified ? 'Verified seller' : 'Unverified seller'}
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5] group-hover:text-[#843216] dark:group-hover:text-[#D96F4A] transition-colors">
                  {product.title}
                </h3>
                <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-sm">
                  <span className="font-mono font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                    {formatGhs(product.priceGhs)}
                  </span>
                  <span className="text-xs text-[#5B5248] dark:text-[#BDB5AA] truncate">
                    {product.pickupLocation}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Trending Stories */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Stories from campus
            </h2>
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA] mt-0.5">
              Real experiences, Tinkerly Originals, and student writers
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stories')}
            className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline whitespace-nowrap shrink-0"
          >
            Read stories
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {trendingStories.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => onSelectStory(story)}
              className="group flex flex-col sm:flex-row overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] text-left hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-colors"
            >
              <div className="sm:w-40 shrink-0">
                <EditorialCover
                  variant={story.artVariant}
                  aspect="aspect-[16/9] sm:aspect-auto sm:h-full"
                  className="h-full"
                />
              </div>
              <div className="p-4 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    {story.authorName} · {story.readTime}
                  </div>
                  <h3 className="mt-1 font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5] group-hover:text-[#843216] dark:group-hover:text-[#D96F4A] transition-colors">
                    {story.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3] line-clamp-2">
                    {story.excerpt}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#843216] dark:text-[#D96F4A]">
                  {story.accessLevel === 'free' ? 'Free read' : 'Preview'}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
