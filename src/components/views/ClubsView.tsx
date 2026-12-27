import React, { useState } from 'react';
import { ArrowLeft, Heart, Pin, Plus, Search, Users } from 'lucide-react';
import { EditorialCover } from '../Artwork';
import { formatRelativeTime, makeId } from '../../lib/storage';
import type { AppState, Club, University } from '../../types/tinkerly';

interface ClubsViewProps {
  state: AppState;
  university: University;
  onUpdateClubs: (updater: (prev: Club[]) => Club[]) => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

export const ClubsView: React.FC<ClubsViewProps> = ({
  state,
  university,
  onUpdateClubs,
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeClubId, setActiveClubId] = useState<string | null>(null);
  const [newPostText, setNewPostText] = useState('');
  const [postAsAnnouncement, setPostAsAnnouncement] = useState(false);

  const canManageClub = state.user.role === 'club_admin' || state.user.role === 'admin';
  const categories = ['All', ...Array.from(new Set(state.clubs.map((c) => c.category)))];

  const activeClub = state.clubs.find((c) => c.id === activeClubId) ?? null;

  const filteredClubs = state.clubs.filter((club) => {
    const matchCat = selectedCategory === 'All' || club.category === selectedCategory;
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      club.name.toLowerCase().includes(q) ||
      club.tagline.toLowerCase().includes(q) ||
      club.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const uniName = (id: string) => state.universities.find((u) => u.id === id)?.shortName ?? university.shortName;

  const toggleJoin = (clubId: string) => {
    onUpdateClubs((prev) =>
      prev.map((c) => {
        if (c.id !== clubId) return c;
        const joining = !c.isJoined;
        onNotify(joining ? `Joined ${c.name}.` : `Left ${c.name}.`, joining ? 'success' : 'info');
        return {
          ...c,
          isJoined: joining,
          memberCount: joining ? c.memberCount + 1 : Math.max(0, c.memberCount - 1),
        };
      })
    );
  };

  const handleAddClubPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClub || !newPostText.trim()) return;
    onUpdateClubs((prev) =>
      prev.map((c) =>
        c.id === activeClub.id
          ? {
              ...c,
              posts: [
                {
                  id: makeId('cp'),
                  authorId: state.user.id,
                  authorName: state.user.displayName,
                  isAnnouncement: canManageClub && postAsAnnouncement,
                  isPinned: false,
                  content: newPostText.trim(),
                  createdAt: new Date().toISOString(),
                  reactions: 0,
                  reactedByMe: false,
                  comments: [],
                },
                ...c.posts,
              ],
            }
          : c
      )
    );
    setNewPostText('');
    setPostAsAnnouncement(false);
    onNotify('Posted to club discussion.', 'success');
  };

  const togglePin = (clubId: string, postId: string) => {
    if (!canManageClub) return;
    onUpdateClubs((prev) =>
      prev.map((c) =>
        c.id === clubId
          ? {
              ...c,
              posts: c.posts.map((p) => (p.id === postId ? { ...p, isPinned: !p.isPinned } : p)),
            }
          : c
      )
    );
  };

  const toggleClubPostReact = (clubId: string, postId: string) => {
    onUpdateClubs((prev) =>
      prev.map((c) =>
        c.id === clubId
          ? {
              ...c,
              posts: c.posts.map((p) =>
                p.id === postId
                  ? {
                      ...p,
                      reactedByMe: !p.reactedByMe,
                      reactions: p.reactedByMe ? Math.max(0, p.reactions - 1) : p.reactions + 1,
                    }
                  : p
              ),
            }
          : c
      )
    );
  };

  if (activeClub) {
    const sortedPosts = [...activeClub.posts].sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned));
    return (
      <div className="space-y-6 animate-tk-fade-up">
        <button
          type="button"
          onClick={() => setActiveClubId(null)}
          className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#5B5248] hover:text-[#182319] dark:text-[#C7BEB3] dark:hover:text-[#FAF8F5] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to club directory
        </button>

        <div className="overflow-hidden rounded-3xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319]">
          <EditorialCover
            variant={activeClub.accent}
            aspect="aspect-[16/5] min-h-[140px]"
            label={activeClub.category}
          />
          <div className="p-6 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                {uniName(activeClub.universityId)} · {activeClub.category} ·{' '}
                <span className="tabular-nums">{activeClub.memberCount} members</span>
              </div>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
                {activeClub.name}
              </h1>
              <p className="mt-2 text-sm text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
                {activeClub.description}
              </p>
              <p className="mt-3 text-xs font-medium text-[#843216] dark:text-[#D96F4A]">
                Meetings: {activeClub.meetingSchedule}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleJoin(activeClub.id)}
              className={`min-h-[44px] rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeClub.isJoined
                  ? 'border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#F6EADB] dark:bg-[#233224] text-[#182319] dark:text-[#FAF8F5] hover:bg-[#EFE0CC]'
                  : 'bg-[#843216] text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]'
              }`}
            >
              {activeClub.isJoined ? 'Leave club' : 'Join club'}
            </button>
          </div>
        </div>

        <div className="max-w-3xl space-y-4">
          {activeClub.isJoined && (
            <form
              onSubmit={handleAddClubPost}
              className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4 space-y-3"
            >
              <textarea
                rows={2}
                value={newPostText}
                onChange={(e) => setNewPostText(e.target.value)}
                placeholder={`Share an update or question with ${activeClub.name}...`}
                className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {canManageClub ? (
                  <label className="inline-flex items-center gap-2 text-xs text-[#5B5248] dark:text-[#C7BEB3]">
                    <input
                      type="checkbox"
                      checked={postAsAnnouncement}
                      onChange={(e) => setPostAsAnnouncement(e.target.checked)}
                      className="rounded accent-[#843216]"
                    />
                    Post as club announcement
                  </label>
                ) : (
                  <span className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    Member discussion
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#843216] px-4 text-xs font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
                >
                  <Plus className="h-4 w-4" />
                  Post
                </button>
              </div>
            </form>
          )}

          {sortedPosts.length === 0 ? (
            <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-8 text-center text-sm text-[#5B5248] dark:text-[#C7BEB3]">
              No club discussions yet. {activeClub.isJoined ? 'Start the first thread above.' : 'Join the club to participate.'}
            </div>
          ) : (
            sortedPosts.map((post) => (
              <article
                key={post.id}
                className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    {post.isPinned && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#843216] dark:text-[#D96F4A]">
                        <Pin className="h-3 w-3" /> Pinned
                      </span>
                    )}
                    {post.isAnnouncement && (
                      <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                        Announcement
                      </span>
                    )}
                    <span className="font-medium text-[#182319] dark:text-[#FAF8F5]">{post.authorName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(post.createdAt)}</span>
                  </div>
                  {canManageClub && (
                    <button
                      type="button"
                      onClick={() => togglePin(activeClub.id, post.id)}
                      className="text-xs font-medium text-[#843216] dark:text-[#D96F4A] hover:underline"
                    >
                      {post.isPinned ? 'Unpin' : 'Pin'}
                    </button>
                  )}
                </div>
                <p className="mt-2.5 text-sm text-[#352F29] dark:text-[#E2DBD2] leading-relaxed">
                  {post.content}
                </p>
                <button
                  type="button"
                  onClick={() => toggleClubPostReact(activeClub.id, post.id)}
                  className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    post.reactedByMe
                      ? 'bg-[#F4E4DD] text-[#843216] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                      : 'text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224]'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 ${post.reactedByMe ? 'fill-current' : ''}`} />
                  <span className="tabular-nums">{post.reactions}</span>
                </button>
              </article>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-tk-fade-up">
      <div className="border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
          Clubs
        </h1>
        <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
          Discover organised student communities around shared skills, projects, and interests.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8A7F73]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search clubs by name or topic..."
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] pl-10 pr-4 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5]'
                  : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredClubs.map((club) => (
          <div
            key={club.id}
            className="flex flex-col overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] transition-all hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50"
          >
            <button
              type="button"
              onClick={() => setActiveClubId(club.id)}
              className="text-left flex-1 flex flex-col"
            >
              <EditorialCover variant={club.accent} label={club.category} aspect="aspect-[16/9]" />
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-center gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  <span>{uniName(club.universityId)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="h-3 w-3" /> {club.memberCount}
                  </span>
                </div>
                <h2 className="mt-1.5 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                  {club.name}
                </h2>
                <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3] line-clamp-2">
                  {club.tagline}
                </p>
              </div>
            </button>
            <div className="px-5 pb-5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveClubId(club.id)}
                className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A] hover:underline"
              >
                View profile
              </button>
              <button
                type="button"
                onClick={() => toggleJoin(club.id)}
                className={`min-h-[38px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                  club.isJoined
                    ? 'bg-[#F6EADB] dark:bg-[#233224] text-[#182319] dark:text-[#FAF8F5]'
                    : 'bg-[#843216] text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]'
                }`}
              >
                {club.isJoined ? 'Joined' : 'Join'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
