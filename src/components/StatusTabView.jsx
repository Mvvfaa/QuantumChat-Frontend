import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { BellOff, BellRing, ChevronDown, ChevronRight, History, Lock, Plus, RotateCw, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDisplayName } from '../utils/getDisplayName.js';
import { formatStatusTimestamp } from '../utils/formatStatusTime.js';
import StatusRing from './StatusRing.jsx';

export default function StatusTabView({
  currentUser,
  statusStore,
  searchQuery = '',
  onOpenOwnStatus,
  onOpenCreateSheet,
  onOpenGroup,
  onOpenHistory,
  onOpenPrivacy,
}) {
  const { i18n } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const [mutedExpanded, setMutedExpanded] = useState(false);

  const {
    storiesLoading,
    ownGroup,
    recentGroups,
    viewedGroups,
    mutedGroups,
    viewedIds,
    pendingUploads,
    toggleMuteUser,
    removePendingUpload,
  } = statusStore;

  const q = searchQuery.trim().toLowerCase();
  const matchesQuery = (g) => {
    if (!q) return true;
    const label = getDisplayName(g.user, i18n.language) || g.user?.username || '';
    return `${label} ${g.user?.username || ''}`.toLowerCase().includes(q);
  };

  const visibleRecent = recentGroups.filter(matchesQuery);
  const visibleViewed = viewedGroups.filter(matchesQuery);
  const visibleMuted = mutedGroups.filter(matchesQuery);

  const sendingCount = pendingUploads.filter((p) => p.status === 'sending').length;
  const failedUploads = pendingUploads.filter((p) => p.status === 'failed');

  const ownSubtitle = sendingCount > 0
    ? 'Sending…'
    : failedUploads.length > 0
      ? 'Failed to send · Tap retry'
      : ownGroup?.items?.length
        ? formatStatusTimestamp(ownGroup.latestAt)
        : 'Tap to add status update';

  const rowTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 };

  const renderContactRow = (group, section, isMuted = false) => {
    const uid = String(group.user?.id);
    const displayName = getDisplayName(group.user, i18n.language) || group.user?.username || 'Contact';
    const timeLabel = formatStatusTimestamp(group.latestAt);

    return (
      <motion.div
        key={uid}
        layout={!prefersReducedMotion}
        transition={rowTransition}
        className={`status-tab-row${isMuted ? ' is-muted' : ''}`}
      >
        <button
          type="button"
          className="status-tab-row-main"
          onClick={() => onOpenGroup?.(group, section)}
          aria-label={`View ${displayName}'s status, ${timeLabel}${group.unviewedCount > 0 ? `, ${group.unviewedCount} unviewed` : ', viewed'}`}
        >
          <StatusRing
            userId={uid}
            name={displayName}
            hasAvatar={Boolean(group.user?.hasAvatar)}
            avatarSize="md"
            items={group.items}
            viewedIds={viewedIds}
            muted={isMuted}
          />
          <span className="status-tab-row-meta">
            <span className="status-tab-row-name">{displayName}</span>
            <span className="status-tab-row-time">{timeLabel}</span>
          </span>
        </button>

        <button
          type="button"
          className="status-tab-row-action"
          title={isMuted ? 'Unmute status' : 'Mute status'}
          aria-label={isMuted ? `Unmute ${displayName}'s status` : `Mute ${displayName}'s status`}
          onClick={(e) => {
            e.stopPropagation();
            toggleMuteUser(uid, !isMuted);
          }}
        >
          {isMuted ? <BellRing size={16} aria-hidden="true" /> : <BellOff size={16} aria-hidden="true" />}
        </button>
      </motion.div>
    );
  };

  return (
    <div className="status-tab-view">
      <div className="status-tab-toolbar">
        <span className="status-tab-heading">Status</span>
        <div className="status-tab-toolbar-actions">
          {onOpenPrivacy && (
            <button
              type="button"
              className="status-tab-tool-btn"
              onClick={onOpenPrivacy}
              title="Status privacy"
              aria-label="Status privacy settings"
            >
              <Lock size={16} aria-hidden="true" />
              <span>Privacy</span>
            </button>
          )}
          {onOpenHistory && (
            <button
              type="button"
              className="status-tab-tool-btn"
              onClick={onOpenHistory}
              title="Status archive and drafts"
              aria-label="Status history"
            >
              <History size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Top row: My status */}
      <div className="status-tab-row status-tab-my-row">
        <button
          type="button"
          className="status-tab-row-main"
          onClick={onOpenOwnStatus}
          aria-label={ownGroup?.items?.length ? 'View my status' : 'Add my status'}
        >
          <StatusRing
            userId={currentUser?.id}
            name={currentUser?.displayName || currentUser?.username}
            hasAvatar={Boolean(currentUser?.hasAvatar)}
            avatarSize="md"
            items={ownGroup?.items || []}
            viewedIds={viewedIds}
            showAddBadge={!ownGroup?.items?.length}
          />
          <span className="status-tab-row-meta">
            <span className="status-tab-row-name">My status</span>
            <span className={`status-tab-row-time${failedUploads.length > 0 ? ' is-error' : ''}`}>
              {ownSubtitle}
            </span>
          </span>
        </button>
        <button
          type="button"
          className="status-tab-row-action"
          title="Add status update"
          aria-label="Add status update"
          onClick={onOpenCreateSheet}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Failed / sending outbox items */}
      {failedUploads.length > 0 && (
        <div className="status-pending-list" role="status" aria-live="polite">
          {failedUploads.map((item) => (
            <div key={item.id} className="status-pending-item is-failed">
              <span className="status-pending-label">
                Failed to send {item.label || 'status'}
              </span>
              <div className="status-pending-actions">
                <button
                  type="button"
                  className="status-pending-retry"
                  onClick={() => item.retry?.()}
                  aria-label="Retry sending status"
                >
                  <RotateCw size={14} aria-hidden="true" />
                  Retry
                </button>
                <button
                  type="button"
                  className="status-pending-dismiss"
                  onClick={() => removePendingUpload(item.id)}
                  aria-label="Dismiss failed status"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {storiesLoading ? (
        <div className="status-tab-loading" aria-busy="true">
          {[1, 2, 3].map((i) => (
            <div key={i} className="user-list-item" style={{ pointerEvents: 'none' }}>
              <div className="skeleton skeleton-avatar" />
              <div className="skeleton-user-info">
                <div className="skeleton skeleton-line short" />
                <div className="skeleton skeleton-line medium" style={{ marginTop: '4px' }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <LayoutGroup id="status-list-groups">
          {visibleRecent.length > 0 && (
            <section className="status-tab-section" aria-label="Recent updates">
              <h3 className="status-tab-section-title">Recent updates</h3>
              {visibleRecent.map((g) => renderContactRow(g, 'recent', false))}
            </section>
          )}

          {visibleViewed.length > 0 && (
            <section className="status-tab-section" aria-label="Viewed updates">
              <h3 className="status-tab-section-title">Viewed updates</h3>
              {visibleViewed.map((g) => renderContactRow(g, 'viewed', false))}
            </section>
          )}

          {visibleMuted.length > 0 && (
            <section className="status-tab-section is-muted-section" aria-label="Muted updates">
              <button
                type="button"
                className="status-muted-toggle"
                aria-expanded={mutedExpanded}
                onClick={() => setMutedExpanded((v) => !v)}
              >
                <span>Muted updates ({visibleMuted.length})</span>
                {mutedExpanded ? (
                  <ChevronDown size={16} aria-hidden="true" />
                ) : (
                  <ChevronRight size={16} aria-hidden="true" />
                )}
              </button>
              {mutedExpanded && visibleMuted.map((g) => renderContactRow(g, 'muted', true))}
            </section>
          )}

          {visibleRecent.length === 0 && visibleViewed.length === 0 && visibleMuted.length === 0 && (
            <p className="empty-hint status-tab-empty">
              {q ? 'No status updates match your search.' : 'No status updates from your contacts yet.'}
            </p>
          )}
        </LayoutGroup>
      )}
    </div>
  );
}
