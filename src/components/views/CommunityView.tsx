import React, { useState } from 'react';
import {
  Flag,
  Heart,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Edit3,
  AlertTriangle,
  Calendar,
  MapPin,
  ArrowRight,
} from 'lucide-react';
import { Modal } from '../Modal';
import { formatRelativeTime, makeId } from '../../lib/storage';
import type {
  AppState,
  Campus,
  CommunityPost,
  PostCategory,
  University,
} from '../../types/tinkerly';

interface CommunityViewProps {
  state: AppState;
  university: University;
  campus: Campus;
  onUpdatePosts: (updater: (prev: CommunityPost[]) => CommunityPost[]) => void;
  onOpenClubs: () => void;
  onReportTarget: (targetType: 'post', targetId: string, label: string) => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

const FILTER_TABS: { id: 'all' | PostCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'campus_update', label: 'Campus Updates' },
  { id: 'event', label: 'Events' },
  { id: 'student_post', label: 'Student Posts' },
];

export const CommunityView: React.FC<CommunityViewProps> = ({
  state,
  university,
  campus,
  onUpdatePosts,
  onOpenClubs,
  onReportTarget,
  onNotify,
}) => {
  const [filter, setFilter] = useState<'all' | PostCategory>('all');
  const [showAllCampuses, setShowAllCampuses] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Composer form fields
  const canPostOfficial = state.user.role === 'admin';
  const [postCategory, setPostCategory] = useState<PostCategory>('student_post');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventVenue, setEventVenue] = useState('');
  const [eventOrganiser, setEventOrganiser] = useState('');

  const resetComposer = () => {
    setEditingPost(null);
    setPostCategory('student_post');
    setTitle('');
    setContent('');
    setEventDate('');
    setEventTime('');
    setEventVenue('');
    setEventOrganiser('');
  };

  const openCreate = () => {
    resetComposer();
    setComposerOpen(true);
  };

  const openEdit = (post: CommunityPost) => {
    setEditingPost(post);
    setPostCategory(post.category);
    setTitle(post.title ?? '');
    setContent(post.content);
    setEventDate(post.eventDate ?? '');
    setEventTime(post.eventTime ?? '');
    setEventVenue(post.eventVenue ?? '');
    setEventOrganiser(post.eventOrganiser ?? '');
    setComposerOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      onNotify('Write something before posting.', 'error');
      return;
    }

    // Security rule: ordinary students can NEVER publish Campus Updates
    const enforcedCategory: PostCategory =
      postCategory === 'campus_update' && !canPostOfficial ? 'student_post' : postCategory;

    if (editingPost) {
      onUpdatePosts((prev) =>
        prev.map((p) =>
          p.id === editingPost.id
            ? {
                ...p,
                category: enforcedCategory,
                title: title.trim() || undefined,
                content: content.trim(),
                eventDate: enforcedCategory === 'event' ? eventDate.trim() || undefined : undefined,
                eventTime: enforcedCategory === 'event' ? eventTime.trim() || undefined : undefined,
                eventVenue: enforcedCategory === 'event' ? eventVenue.trim() || undefined : undefined,
                eventOrganiser: enforcedCategory === 'event' ? eventOrganiser.trim() || undefined : undefined,
              }
            : p
        )
      );
      onNotify('Post updated locally.', 'success');
    } else {
      const created: CommunityPost = {
        id: makeId('post'),
        universityId: university.id,
        campusId: campus.id,
        category: enforcedCategory,
        authorId: state.user.id,
        authorName: state.user.displayName,
        authorRole: state.user.role,
        isOfficial: enforcedCategory === 'campus_update' && canPostOfficial,
        title: title.trim() || undefined,
        content: content.trim(),
        eventDate: enforcedCategory === 'event' ? eventDate.trim() || 'Date TBC' : undefined,
        eventTime: enforcedCategory === 'event' ? eventTime.trim() || undefined : undefined,
        eventVenue: enforcedCategory === 'event' ? eventVenue.trim() || 'Venue TBC' : undefined,
        eventOrganiser: enforcedCategory === 'event' ? eventOrganiser.trim() || state.user.displayName : undefined,
        createdAt: new Date().toISOString(),
        reactions: 0,
        reactedByMe: false,
        comments: [],
        artVariant: enforcedCategory === 'event' ? 'terracotta' : enforcedCategory === 'campus_update' ? 'forest' : 'sand',
      };
      onUpdatePosts((prev) => [created, ...prev]);
      onNotify('Posted to Community.', 'success');
    }

    setComposerOpen(false);
    resetComposer();
  };

  const handleToggleReact = (postId: string) => {
    onUpdatePosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              reactedByMe: !p.reactedByMe,
              reactions: p.reactedByMe ? Math.max(0, p.reactions - 1) : p.reactions + 1,
            }
          : p
      )
    );
  };

  const handleAddComment = (postId: string) => {
    const text = (commentDrafts[postId] ?? '').trim();
    if (!text) return;
    onUpdatePosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              comments: [
                ...p.comments,
                {
                  id: makeId('c'),
                  authorId: state.user.id,
                  authorName: state.user.displayName,
                  authorRole: state.user.role,
                  content: text,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : p
      )
    );
    setCommentDrafts((d) => ({ ...d, [postId]: '' }));
    setExpandedComments((ec) => ({ ...ec, [postId]: true }));
  };

  const handleDelete = (postId: string) => {
    onUpdatePosts((prev) => prev.filter((p) => p.id !== postId));
    onNotify('Post removed.', 'info');
  };

  const filteredPosts = state.posts.filter((p) => {
    const campusMatch = showAllCampuses || (p.universityId === university.id && p.campusId === campus.id);
    const catMatch = filter === 'all' || p.category === filter;
    return campusMatch && catMatch;
  });

  const uniLookup = (uId: string) => state.universities.find((u) => u.id === uId)?.shortName ?? uId;

  return (
    <div className="space-y-6 animate-tk-fade-up">
      {/* Header with clear route to separate Clubs page */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <div>
          <p className="text-xs font-medium text-[#5B5248] dark:text-[#BDB5AA]">
            {showAllCampuses ? 'All universities' : `${university.shortName} · ${campus.name}`}
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
            Community
          </h1>
          <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
            Campus updates, student events, and everyday discussions in one feed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenClubs}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] px-4 py-2 text-sm font-medium text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#233224] transition-colors whitespace-nowrap"
          >
            <Flag className="h-4 w-4 text-[#843216] dark:text-[#D96F4A]" />
            Explore Clubs
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#843216] px-4 py-2 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New post
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]"
          role="tablist"
          aria-label="Community feed categories"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5] shadow-xs'
                    : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showAllCampuses}
            onChange={(e) => setShowAllCampuses(e.target.checked)}
            className="h-4 w-4 rounded accent-[#843216] dark:accent-[#D96F4A]"
          />
          Show posts from all campuses
        </label>
      </div>

      {/* Feed List */}
      <div className="max-w-3xl space-y-4">
        {filteredPosts.length === 0 ? (
          <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-8 text-center">
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              No posts in this view yet
            </h2>
            <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
              Try switching categories, showing all campuses, or starting a conversation with your classmates.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#843216] px-4 py-2.5 text-sm font-medium text-[#FAF8F5] hover:bg-[#6E2810] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Create first post
            </button>
          </div>
        ) : (
          filteredPosts.map((post) => {
            const isOwner = post.authorId === state.user.id;
            const commentsOpen = !!expandedComments[post.id];
            return (
              <article
                key={post.id}
                className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                      <span
                        className={`font-semibold ${
                          post.category === 'campus_update'
                            ? 'text-[#182319] dark:text-[#F6EADB]'
                            : post.category === 'event'
                            ? 'text-[#843216] dark:text-[#D96F4A]'
                            : 'text-[#5B5248] dark:text-[#C7BEB3]'
                        }`}
                      >
                        {post.category === 'campus_update'
                          ? 'Official Campus Update'
                          : post.category === 'event'
                          ? 'Event'
                          : 'Student Post'}
                      </span>
                      {post.isOfficial && (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#843216] dark:text-[#D96F4A]" aria-label="Authorised official source" />
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#182319] dark:text-[#FAF8F5]">{post.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{uniLookup(post.universityId)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(post.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(post)}
                          aria-label="Edit post"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#243326] transition-colors"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(post.id)}
                          aria-label="Delete post"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B5248] hover:bg-[#FFF5F2] hover:text-[#843216] dark:text-[#C7BEB3] dark:hover:bg-[#2F1B16] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    {!isOwner && (
                      <button
                        type="button"
                        onClick={() => onReportTarget('post', post.id, post.title || post.content.slice(0, 48))}
                        aria-label="Report post"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B5248] hover:bg-[#FFF5F2] hover:text-[#843216] dark:text-[#C7BEB3] dark:hover:bg-[#2F1B16] transition-colors"
                      >
                        <AlertTriangle className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {post.title && (
                  <h2 className="mt-2.5 font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5] leading-snug">
                    {post.title}
                  </h2>
                )}
                <p className="mt-2 text-[15px] text-[#352F29] dark:text-[#E2DBD2] leading-relaxed whitespace-pre-line">
                  {post.content}
                </p>

                {post.category === 'event' && (post.eventDate || post.eventVenue) && (
                  <div className="mt-4 rounded-xl bg-[#F6EADB]/80 dark:bg-[#202E22] p-3.5 text-xs text-[#182319] dark:text-[#FAF8F5] space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {post.eventDate && (
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <Calendar className="h-3.5 w-3.5 text-[#843216] dark:text-[#D96F4A]" />
                          {post.eventDate}{post.eventTime ? ` · ${post.eventTime}` : ''}
                        </span>
                      )}
                      {post.eventVenue && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#843216] dark:text-[#D96F4A]" />
                          {post.eventVenue}
                        </span>
                      )}
                    </div>
                    {post.eventOrganiser && (
                      <div className="text-[#5B5248] dark:text-[#BDB5AA]">
                        Organised by {post.eventOrganiser}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-[#E8D7C1]/70 dark:border-[#2A3B2C] flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleToggleReact(post.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      post.reactedByMe
                        ? 'text-[#843216] bg-[#F4E4DD] dark:text-[#F4C4B2] dark:bg-[#3A2218]'
                        : 'text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${post.reactedByMe ? 'fill-current' : ''}`} />
                    <span className="tabular-nums">{post.reactions}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224] transition-colors"
                  >
                    <MessageSquare className="h-4 w-4" />
                    <span className="tabular-nums">
                      {post.comments.length} {post.comments.length === 1 ? 'reply' : 'replies'}
                    </span>
                  </button>
                </div>

                {commentsOpen && (
                  <div className="mt-3 pt-3 border-t border-[#E8D7C1]/60 dark:border-[#2A3B2C] space-y-3">
                    {post.comments.length === 0 ? (
                      <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                        No replies yet. Add a helpful response below.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {post.comments.map((c) => (
                          <div key={c.id} className="rounded-xl bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5">
                            <div className="flex items-center gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                              <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                                {c.authorName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatRelativeTime(c.createdAt)}</span>
                            </div>
                            <p className="mt-1 text-sm text-[#352F29] dark:text-[#E2DBD2]">{c.content}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={commentDrafts[post.id] ?? ''}
                        onChange={(e) =>
                          setCommentDrafts((d) => ({ ...d, [post.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddComment(post.id);
                          }
                        }}
                        placeholder="Write a reply..."
                        className="flex-1 min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5] placeholder:text-[#8A7F73]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddComment(post.id)}
                        aria-label="Send reply"
                        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#843216] text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] transition-colors"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Create / Edit Post Modal */}
      <Modal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={editingPost ? 'Edit post' : 'Create a campus post'}
        subtitle={`Posting to ${university.shortName} · ${campus.name}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1.5">
              Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPostCategory('student_post')}
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  postCategory === 'student_post'
                    ? 'border-[#843216] bg-[#F4E4DD] text-[#843216] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                    : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#C7BEB3]'
                }`}
              >
                Student Post
              </button>
              <button
                type="button"
                onClick={() => setPostCategory('event')}
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  postCategory === 'event'
                    ? 'border-[#843216] bg-[#F4E4DD] text-[#843216] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                    : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#C7BEB3]'
                }`}
              >
                Event
              </button>
              {canPostOfficial && (
                <button
                  type="button"
                  onClick={() => setPostCategory('campus_update')}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    postCategory === 'campus_update'
                      ? 'border-[#843216] bg-[#F4E4DD] text-[#843216] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                      : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#C7BEB3]'
                  }`}
                >
                  Campus Update
                </button>
              )}
            </div>
            {!canPostOfficial && (
              <p className="mt-1.5 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                Official Campus Updates can only be published by authorised campus administrators.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
              Title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short clear headline"
              className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>

          {postCategory === 'event' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#F6EADB]/60 dark:bg-[#202E22] p-3.5">
              <input
                type="text"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                placeholder="Date (e.g. Sat, 16 Jan)"
                className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <input
                type="text"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                placeholder="Time (e.g. 2:00 PM)"
                className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <input
                type="text"
                value={eventVenue}
                onChange={(e) => setEventVenue(e.target.value)}
                placeholder="Venue"
                className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <input
                type="text"
                value={eventOrganiser}
                onChange={(e) => setEventOrganiser(e.target.value)}
                placeholder="Organiser / Club"
                className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
              Details
            </label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share something helpful, honest, and relevant to students..."
              className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] transition-colors"
            >
              {editingPost ? 'Save changes' : 'Publish post'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
