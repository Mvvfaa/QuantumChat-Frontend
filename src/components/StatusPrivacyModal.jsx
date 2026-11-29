import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import client, { updatePrivacySettings } from '../api/client.js';
import UserAvatar from './UserAvatar.jsx';

const PRIVACY_OPTIONS = [
  {
    value: 'friends',
    label: 'My contacts',
    desc: 'Share status updates with all your friends',
  },
  {
    value: 'friends_except',
    label: 'My contacts except…',
    desc: 'Share with your friends except selected people',
  },
  {
    value: 'selected',
    label: 'Only share with…',
    desc: 'Only selected friends can see your status updates',
  },
  {
    value: 'everyone',
    label: 'Everyone',
    desc: 'Anyone on QuantumChat can view your public status',
  },
  {
    value: 'nobody',
    label: 'Only me',
    desc: 'Hide status updates from everyone',
  },
];

export default function StatusPrivacyModal({ open, user, onClose, onUserUpdated }) {
  const [story, setStory] = useState(user?.privacy?.story || 'everyone');
  const [storyViewers, setStoryViewers] = useState(() =>
    Array.isArray(user?.privacy?.storyViewers) ? user.privacy.storyViewers.map(String) : []
  );
  const [storyExcludedViewers, setStoryExcludedViewers] = useState(() =>
    Array.isArray(user?.privacy?.storyExcludedViewers)
      ? user.privacy.storyExcludedViewers.map(String)
      : []
  );
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStory(user?.privacy?.story || 'everyone');
    setStoryViewers(
      Array.isArray(user?.privacy?.storyViewers) ? user.privacy.storyViewers.map(String) : []
    );
    setStoryExcludedViewers(
      Array.isArray(user?.privacy?.storyExcludedViewers)
        ? user.privacy.storyExcludedViewers.map(String)
        : []
    );
    setError('');
    setLoadingFriends(true);
    client
      .get('/users/friends')
      .then((res) => setFriends(res.data?.data || []))
      .catch(() => setFriends([]))
      .finally(() => setLoadingFriends(false));
  }, [open, user]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape' && !saving) onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  function toggleId(list, setter, id) {
    const sid = String(id);
    setter(list.includes(sid) ? list.filter((x) => x !== sid) : [...list, sid]);
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await updatePrivacySettings({
        story,
        storyViewers,
        storyExcludedViewers,
      });
      if (res?.user) {
        onUserUpdated?.(res.user);
      } else if (res?.data) {
        onUserUpdated?.({ ...user, privacy: { ...(user?.privacy || {}), ...res.data } });
      }
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to save status privacy');
    } finally {
      setSaving(false);
    }
  }

  const showExcludedPicker = story === 'friends_except';
  const showIncludedPicker = story === 'selected';

  return createPortal(
    <div className="status-privacy-overlay" onClick={() => !saving && onClose?.()} role="presentation">
      <div
        className="status-privacy-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Status privacy"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="status-privacy-header">
          <div>
            <h2>Status privacy</h2>
            <p>Choose who can see your status updates</p>
          </div>
          <button
            type="button"
            className="status-privacy-close"
            onClick={() => !saving && onClose?.()}
            aria-label="Close status privacy"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="status-privacy-body">
          <div className="status-privacy-options" role="radiogroup" aria-label="Who can see my status updates">
            {PRIVACY_OPTIONS.map((opt) => (
              <label key={opt.value} className={`status-privacy-option${story === opt.value ? ' active' : ''}`}>
                <input
                  type="radio"
                  name="status-privacy-mode"
                  value={opt.value}
                  checked={story === opt.value}
                  disabled={saving}
                  onChange={() => setStory(opt.value)}
                />
                <span className="status-privacy-option-copy">
                  <strong>{opt.label}</strong>
                  <small>{opt.desc}</small>
                </span>
              </label>
            ))}
          </div>

          {(showExcludedPicker || showIncludedPicker) && (
            <div className="privacy-friend-picker status-privacy-picker">
              <div className="privacy-picker-header">
                <span className="privacy-friend-picker-heading">
                  {showExcludedPicker ? 'Hide status from:' : 'Share status with:'}
                </span>
                <span className="privacy-picker-counter">
                  {(showExcludedPicker ? storyExcludedViewers : storyViewers).length} of {friends.length} selected
                </span>
              </div>
              {loadingFriends ? (
                <p className="privacy-select-description">Loading contacts…</p>
              ) : friends.length === 0 ? (
                <p className="privacy-select-description">No contacts added yet.</p>
              ) : (
                friends.map((f) => {
                  const fId = String(f.id || f._id);
                  const activeList = showExcludedPicker ? storyExcludedViewers : storyViewers;
                  const setter = showExcludedPicker ? setStoryExcludedViewers : setStoryViewers;
                  const checked = activeList.includes(fId);
                  return (
                    <label key={fId} className="privacy-friend-item">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => toggleId(activeList, setter, fId)}
                      />
                      <UserAvatar userId={fId} name={f.displayName || f.username} hasAvatar={Boolean(f.hasAvatar)} size="xs" />
                      <span>{f.displayName || f.username}</span>
                    </label>
                  );
                })
              )}
            </div>
          )}

          {error ? <p className="story-composer-error" role="alert">{error}</p> : null}
        </div>

        <div className="status-privacy-footer">
          <button type="button" className="story-composer-secondary" onClick={() => !saving && onClose?.()} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="story-composer-post" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Done'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
