import React, { useState } from 'react';
import { Bookmark, Plus, AlertTriangle } from 'lucide-react';
import { EditorialCover } from '../Artwork';
import { Modal } from '../Modal';
import { formatRelativeTime, makeId } from '../../lib/storage';
import type { AppState, StoryGroup, StoryItem, University } from '../../types/tinkerly';

interface StoriesViewProps {
  state: AppState;
  university: University;
  selectedStory: StoryItem | null;
  onSelectStory: (story: StoryItem | null) => void;
  onUpdateStories: (updater: (prev: StoryItem[]) => StoryItem[]) => void;
  onReportTarget: (targetType: 'story', targetId: string, label: string) => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

const GROUP_TABS: { id: 'all' | 'saved' | StoryGroup; label: string }[] = [
  { id: 'all', label: 'All stories' },
  { id: 'real_stories', label: 'Real Stories' },
  { id: 'originals', label: 'Tinkerly Originals' },
  { id: 'student_writers', label: 'Student Writers' },
  { id: 'saved', label: 'Saved offline' },
];

const GROUP_LABELS: Record<StoryGroup, string> = {
  real_stories: 'Real Stories & Experiences',
  originals: 'Tinkerly Originals',
  student_writers: 'Student Writers',
};

export const StoriesView: React.FC<StoriesViewProps> = ({
  state,
  university,
  selectedStory,
  onSelectStory,
  onUpdateStories,
  onReportTarget,
  onNotify,
}) => {
  const [tab, setTab] = useState<'all' | 'saved' | StoryGroup>('all');
  const [submitOpen, setSubmitOpen] = useState(false);

  // Submission fields
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState<StoryGroup>('real_stories');
  const [excerpt, setExcerpt] = useState('');
  const [body, setBody] = useState('');
  const [rightsChecked, setRightsChecked] = useState(false);

  const filtered = state.stories.filter((s) => {
    if (tab === 'all') return true;
    if (tab === 'saved') return s.saved;
    return s.group === tab;
  });

  const toggleSave = (storyId: string) => {
    onUpdateStories((prev) =>
      prev.map((s) => {
        if (s.id !== storyId) return s;
        const next = !s.saved;
        onNotify(next ? 'Saved story for offline reading.' : 'Removed from saved stories.', 'info');
        return { ...s, saved: next };
      })
    );
    if (selectedStory && selectedStory.id === storyId) {
      onSelectStory({ ...selectedStory, saved: !selectedStory.saved });
    }
  };

  const handleSubmitStory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      onNotify('Please provide a title and your story content.', 'error');
      return;
    }
    if (!rightsChecked) {
      onNotify('Confirm that you have rights to submit this work.', 'error');
      return;
    }
    const paragraphs = body
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const created: StoryItem = {
      id: makeId('story'),
      title: title.trim(),
      excerpt: excerpt.trim() || paragraphs[0]?.slice(0, 140) || '',
      body: paragraphs,
      group,
      authorName: state.user.displayName,
      authorRole: state.user.level || 'Student Writer',
      universityName: university.shortName,
      readTime: `${Math.max(1, Math.ceil(body.split(/\s+/).length / 180))} min read`,
      publishedAt: new Date().toISOString(),
      accessLevel: 'free',
      saved: true,
      artVariant: group === 'originals' ? 'terracotta' : group === 'student_writers' ? 'forest' : 'sand',
      rightsConfirmed: true,
    };
    onUpdateStories((prev) => [created, ...prev]);
    setTitle('');
    setExcerpt('');
    setBody('');
    setRightsChecked(false);
    setSubmitOpen(false);
    onNotify('Story saved to your local Stories shelf.', 'success');
  };

  return (
    <div className="space-y-6 animate-tk-fade-up">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
            Stories
          </h1>
          <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
            Honest student experiences, Tinkerly Originals, and creative writing. Saved stories stay available offline.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSubmitOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319] whitespace-nowrap self-start md:self-auto"
        >
          <Plus className="h-4 w-4" />
          Submit story
        </button>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]">
        {GROUP_TABS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setTab(g.id)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === g.id
                ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5]'
                : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-10 text-center text-sm text-[#5B5248] dark:text-[#C7BEB3]">
          No stories in this collection yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((story) => (
            <article
              key={story.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] hover:border-[#843216]/50 dark:hover:border-[#D96F4A]/50 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectStory(story)}
                className="text-left"
              >
                <EditorialCover variant={story.artVariant} label={GROUP_LABELS[story.group]} aspect="aspect-[16/9]" />
              </button>
              <div className="flex flex-1 flex-col p-5">
                <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  {story.authorName} · {story.readTime} · {story.accessLevel === 'free' ? 'Free' : 'Preview'}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectStory(story)}
                  className="mt-1.5 text-left font-display text-lg font-semibold leading-snug text-[#182319] dark:text-[#FAF8F5] hover:text-[#843216] dark:hover:text-[#D96F4A] transition-colors"
                >
                  {story.title}
                </button>
                <p className="mt-2 text-sm text-[#5B5248] dark:text-[#C7BEB3] line-clamp-3 leading-relaxed">
                  {story.excerpt}
                </p>
                <div className="mt-auto pt-4 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#5B5248] dark:text-[#BDB5AA]">
                    {formatRelativeTime(story.publishedAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleSave(story.id)}
                    aria-label={story.saved ? 'Remove bookmark' : 'Save for offline reading'}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition-colors ${
                      story.saved
                        ? 'bg-[#F4E4DD] text-[#843216] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                        : 'text-[#5B5248] hover:bg-[#F6EADB] dark:text-[#C7BEB3] dark:hover:bg-[#233224]'
                    }`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${story.saved ? 'fill-current' : ''}`} />
                    {story.saved ? 'Saved' : 'Save'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Story Reader Modal */}
      <Modal
        open={!!selectedStory}
        onClose={() => onSelectStory(null)}
        title={selectedStory?.title ?? ''}
        subtitle={
          selectedStory
            ? `${selectedStory.authorName} · ${selectedStory.universityName} · ${selectedStory.readTime}`
            : undefined
        }
        size="lg"
      >
        {selectedStory && (
          <article className="space-y-5">
            <EditorialCover
              variant={selectedStory.artVariant}
              label={GROUP_LABELS[selectedStory.group]}
              aspect="aspect-[16/7]"
              className="rounded-2xl"
            />
            <div className="space-y-4 text-[15px] leading-[1.7] text-[#2D2823] dark:text-[#E5DED5]">
              {selectedStory.body.map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
            {selectedStory.accessLevel === 'preview' && (
              <div className="rounded-xl bg-[#F6EADB] dark:bg-[#202E22] p-4 text-xs text-[#4C443B] dark:text-[#CEC6BC]">
                <strong>Preview notice:</strong> Paid publishing terms, pricing, and writer revenue shares have not yet been approved and are intentionally not displayed here.
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4">
              <button
                type="button"
                onClick={() => {
                  onReportTarget('story', selectedStory.id, selectedStory.title);
                  onSelectStory(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B5248] hover:text-[#843216] dark:text-[#BDB5AA]"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Report content
              </button>
              <button
                type="button"
                onClick={() => toggleSave(selectedStory.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F4E4DD] dark:bg-[#3A2218] px-4 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2]"
              >
                <Bookmark className={`h-3.5 w-3.5 ${selectedStory.saved ? 'fill-current' : ''}`} />
                {selectedStory.saved ? 'Saved offline' : 'Save offline'}
              </button>
            </div>
          </article>
        )}
      </Modal>

      {/* Submit Story Modal */}
      <Modal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title="Submit a story"
        subtitle="Saved locally as a student writer submission"
        size="lg"
      >
        <form onSubmit={handleSubmitStory} className="space-y-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Story headline"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value as StoryGroup)}
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
          >
            <option value="real_stories">Real Stories & Experiences</option>
            <option value="student_writers">Student Writers</option>
          </select>
          <input
            type="text"
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            placeholder="Short summary (optional)"
            className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <textarea
            rows={6}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your story here. Separate paragraphs with a blank line."
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <label className="flex items-start gap-2.5 text-xs text-[#4C443B] dark:text-[#CEC6BC]">
            <input
              type="checkbox"
              checked={rightsChecked}
              onChange={(e) => setRightsChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[#843216]"
            />
            <span>
              I confirm this work is original and I hold the rights to submit and publish it on Tinkerly.
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSubmitOpen(false)}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#5B5248] dark:text-[#C7BEB3]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Save submission
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
