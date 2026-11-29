import { useCallback, useEffect, useMemo, useState } from 'react';
import client, { muteStatusUser, unmuteStatusUser } from '../api/client.js';
import { connectSocket, getSocket } from '../api/socket.js';
import { playNotificationSound, shouldNotify, showNotificationPopup } from '../utils/notificationDispatch.js';
import { viewerCanSeeStory } from '../utils/storyMedia.js';

const VIEWED_STORAGE_PREFIX = 'qc_status_viewed_';
const MUTED_STORAGE_PREFIX = 'qc_status_muted_';

function readStoredIdSet(key) {
  if (!key) return new Set();
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeStoredIdSet(key, set) {
  if (!key) return;
  try {
    // Cap stored IDs to avoid unbounded localStorage growth across months.
    const arr = [...set].slice(-500);
    localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

function isStoryUnexpired(story, nowMs = Date.now()) {
  if (!story?.expiresAt) return true;
  const exp = new Date(story.expiresAt).getTime();
  return !Number.isFinite(exp) || exp > nowMs;
}

/**
 * Shared client store for WhatsApp-style Status/Stories:
 * - Optimistic viewed state + backend `/stories/:id/view` sync
 * - Auto-expiry pruning (ring disappears when 24h TTL expires)
 * - Muted status contacts (optimistic + backend `/users/me/muted-statuses`)
 * - Pending/failed upload state ("Sending...", "Failed, retry")
 * - Grouped contact buckets: Recent updates, Viewed updates, Muted updates
 */
export function useStatusStore({
  currentUser,
  users = [],
  notifSettings,
  onUserUpdated,
} = {}) {
  const userId = currentUser?.id ? String(currentUser.id) : '';
  const viewedStorageKey = userId ? `${VIEWED_STORAGE_PREFIX}${userId}` : '';
  const mutedStorageKey = userId ? `${MUTED_STORAGE_PREFIX}${userId}` : '';

  const [stories, setStories] = useState([]);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const [draftCount, setDraftCount] = useState(0);
  const [expiryTick, setExpiryTick] = useState(0);
  const [viewedIds, setViewedIds] = useState(() => readStoredIdSet(viewedStorageKey));
  const [mutedUserIds, setMutedUserIds] = useState(() => {
    const serverMuted = Array.isArray(currentUser?.mutedStatusUsers)
      ? currentUser.mutedStatusUsers.map(String)
      : [];
    const localMuted = readStoredIdSet(mutedStorageKey);
    return new Set([...localMuted, ...serverMuted]);
  });
  const [pendingUploads, setPendingUploads] = useState([]);
  const [pendingReplies, setPendingReplies] = useState([]);

  useEffect(() => {
    setViewedIds(readStoredIdSet(viewedStorageKey));
  }, [viewedStorageKey]);

  useEffect(() => {
    if (!userId) return;
    const serverMuted = Array.isArray(currentUser?.mutedStatusUsers)
      ? currentUser.mutedStatusUsers.map(String)
      : null;
    if (serverMuted) {
      const next = new Set(serverMuted);
      setMutedUserIds(next);
      writeStoredIdSet(mutedStorageKey, next);
    }
  }, [userId, currentUser?.mutedStatusUsers, mutedStorageKey]);

  const mergeServerViewed = useCallback(
    (incomingStories) => {
      if (!Array.isArray(incomingStories) || !incomingStories.length) return;
      setViewedIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const s of incomingStories) {
          const ownerId = String(s?.user?.id || s?.user || '');
          if (ownerId && ownerId !== userId && s?.viewed === true) {
            const sid = String(s.id);
            if (!next.has(sid)) {
              next.add(sid);
              changed = true;
            }
          }
        }
        if (changed) writeStoredIdSet(viewedStorageKey, next);
        return changed ? next : prev;
      });
    },
    [userId, viewedStorageKey]
  );

  const loadStories = useCallback(
    async ({ quiet = false } = {}) => {
      if (!userId) {
        setStories([]);
        setStoriesLoading(false);
        return;
      }
      if (!quiet) setStoriesLoading(true);
      try {
        const { data } = await client.get('/stories');
        const rows = (data.data || []).filter((s) => isStoryUnexpired(s));
        setStories(rows);
        mergeServerViewed(rows);
      } catch {
        if (!quiet) setStories([]);
      } finally {
        if (!quiet) setStoriesLoading(false);
      }
    },
    [userId, mergeServerViewed]
  );

  const loadDraftsCount = useCallback(async () => {
    if (!userId) {
      setDraftCount(0);
      return;
    }
    try {
      const { data } = await client.get('/stories/mine/drafts');
      setDraftCount((data.data || []).length);
    } catch {
      setDraftCount(0);
    }
  }, [userId]);

  // Auto-expire stories right when the soonest active story expires, plus a 30s sweep.
  useEffect(() => {
    if (!stories.length) return undefined;
    const now = Date.now();
    let soonestDelay = 30_000;
    for (const s of stories) {
      if (!s.expiresAt) continue;
      const remaining = new Date(s.expiresAt).getTime() - now;
      if (remaining > 0 && remaining + 250 < soonestDelay) {
        soonestDelay = remaining + 250;
      }
    }
    const timer = setTimeout(() => {
      const cutoff = Date.now();
      setStories((prev) => prev.filter((s) => isStoryUnexpired(s, cutoff)));
      setExpiryTick((t) => t + 1);
    }, soonestDelay);
    return () => clearTimeout(timer);
  }, [stories, expiryTick]);

  // Initial load
  useEffect(() => {
    if (!userId) {
      setStories([]);
      setStoriesLoading(false);
      setDraftCount(0);
      return;
    }
    loadStories().catch(() => {});
    loadDraftsCount().catch(() => {});
  }, [userId, loadStories, loadDraftsCount]);

  // Real-time socket sync + serverless fallback polling
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    let attached = null;

    async function onNew(payload) {
      if (!payload?.id) return;
      let story;
      try {
        const { data } = await client.get(`/stories/${payload.id}`);
        story = data.data;
      } catch {
        return;
      }
      if (cancelled || !story || !viewerCanSeeStory(story, currentUser?.id)) return;
      const isOwn = String(story.user?.id || story.user) === String(currentUser?.id);
      setStories((prev) => {
        if (prev.some((s) => String(s.id) === String(story.id))) return prev;
        return [story, ...prev];
      });
      if (!isOwn && story.viewed) mergeServerViewed([story]);

      if (!isOwn && !mutedUserIds.has(String(story.user?.id))) {
        const mode = notifSettings?.statusNotifications;
        const isSelected = (notifSettings?.statusNotificationsSelectedFriends || [])
          .map(String)
          .includes(String(story.user?.id));
        const allowed = mode !== 'off' && (mode !== 'selected' || isSelected);
        if (allowed && shouldNotify(notifSettings, { kind: 'status' })) {
          playNotificationSound(notifSettings);
          showNotificationPopup(
            { title: story.user?.username || 'Someone', body: 'Posted a new status update' },
            notifSettings,
            () => {}
          );
        }
      }
    }

    function onDeleted({ id } = {}) {
      if (!id) return;
      setStories((prev) => prev.filter((s) => String(s.id) !== String(id)));
    }

    function onSocketConnect() {
      if (!cancelled) loadStories({ quiet: true }).catch(() => {});
    }

    function detach() {
      if (!attached) return;
      attached.off('story:new', onNew);
      attached.off('story:deleted', onDeleted);
      attached.off('connect', onSocketConnect);
      attached = null;
    }

    function attach(socket) {
      if (!socket || cancelled || attached === socket) return;
      detach();
      attached = socket;
      socket.on('story:new', onNew);
      socket.on('story:deleted', onDeleted);
      socket.on('connect', onSocketConnect);
    }

    attach(getSocket() || connectSocket());
    const waitTimer = setInterval(() => {
      if (cancelled) return;
      attach(getSocket() || connectSocket());
    }, 1500);

    const pollTimer = setInterval(() => {
      if (cancelled || document.hidden) return;
      if (!getSocket()?.connected) loadStories({ quiet: true }).catch(() => {});
    }, 12_000);

    function onVisible() {
      if (document.visibilityState === 'visible') {
        loadStories({ quiet: true }).catch(() => {});
      }
    }
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      cancelled = true;
      clearInterval(waitTimer);
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      detach();
    };
  }, [currentUser?.id, notifSettings, loadStories, mergeServerViewed, mutedUserIds]);

  const markStoryViewed = useCallback(
    (storyId, { isOwn = false } = {}) => {
      const sid = String(storyId || '');
      if (!sid) return;
      setViewedIds((prev) => {
        if (prev.has(sid)) return prev;
        const next = new Set(prev);
        next.add(sid);
        writeStoredIdSet(viewedStorageKey, next);
        return next;
      });
      if (!isOwn) {
        client.post(`/stories/${sid}/view`).catch(() => {
          // Keep optimistic local viewed state even if view ping fails transiently.
        });
      }
    },
    [viewedStorageKey]
  );

  const toggleMuteUser = useCallback(
    async (targetUserId, shouldMute) => {
      const tid = String(targetUserId || '');
      if (!tid || tid === userId) return;
      const nextMute = typeof shouldMute === 'boolean' ? shouldMute : !mutedUserIds.has(tid);

      // Optimistic update
      setMutedUserIds((prev) => {
        const next = new Set(prev);
        if (nextMute) next.add(tid);
        else next.delete(tid);
        writeStoredIdSet(mutedStorageKey, next);
        return next;
      });

      try {
        const res = nextMute ? await muteStatusUser(tid) : await unmuteStatusUser(tid);
        if (res?.data) {
          onUserUpdated?.(res.data);
        }
      } catch {
        // Revert on API error
        setMutedUserIds((prev) => {
          const next = new Set(prev);
          if (nextMute) next.delete(tid);
          else next.add(tid);
          writeStoredIdSet(mutedStorageKey, next);
          return next;
        });
      }
    },
    [userId, mutedUserIds, mutedStorageKey, onUserUpdated]
  );

  const upsertPendingUpload = useCallback((entry) => {
    setPendingUploads((prev) => {
      const idx = prev.findIndex((p) => p.id === entry.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...entry };
        return next;
      }
      return [...prev, entry];
    });
  }, []);

  const removePendingUpload = useCallback((id) => {
    setPendingUploads((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const upsertPendingReply = useCallback((entry) => {
    if (!entry?.id) return;
    setPendingReplies((prev) => {
      const idx = prev.findIndex((p) => p.id === entry.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...entry };
        return next;
      }
      return [...prev, entry];
    });
  }, []);

  const removePendingReply = useCallback((id) => {
    setPendingReplies((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const userLookup = useMemo(() => {
    const map = new Map();
    for (const u of users) {
      if (u?.id) map.set(String(u.id), u);
    }
    return map;
  }, [users]);

  const {
    allGroups,
    ownGroup,
    recentGroups,
    viewedGroups,
    mutedGroups,
    unviewedContactCount,
  } = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map();
    for (const story of stories) {
      if (!isStoryUnexpired(story, nowMs)) continue;
      if (!viewerCanSeeStory(story, currentUser?.id)) continue;
      const uid = String(story.user?.id || story.user);
      if (!map.has(uid)) {
        const knownUser = userLookup.get(uid);
        map.set(uid, {
          user: {
            ...knownUser,
            ...story.user,
            id: uid,
          },
          items: [],
        });
      }
      map.get(uid).items.push(story);
    }

    const all = [...map.values()];
    for (const group of all) {
      group.items.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      const latestItem = group.items[group.items.length - 1];
      group.latestAt = latestItem?.createdAt || null;
      group.unviewedCount = group.items.reduce(
        (acc, item) => acc + (viewedIds.has(String(item.id)) ? 0 : 1),
        0
      );
      group.allViewed = group.items.length > 0 && group.unviewedCount === 0;
    }

    let own = null;
    const recent = [];
    const viewed = [];
    const muted = [];

    for (const g of all) {
      const uid = String(g.user?.id);
      if (uid === userId) {
        own = g;
        continue;
      }
      if (mutedUserIds.has(uid)) {
        muted.push(g);
      } else if (g.allViewed) {
        viewed.push(g);
      } else {
        recent.push(g);
      }
    }

    const byLatestDesc = (a, b) => new Date(b.latestAt || 0) - new Date(a.latestAt || 0);
    recent.sort(byLatestDesc);
    viewed.sort(byLatestDesc);
    muted.sort(byLatestDesc);

    const ordered = [
      ...(own ? [own] : []),
      ...recent,
      ...viewed,
      ...muted,
    ];

    return {
      allGroups: ordered,
      ownGroup: own,
      recentGroups: recent,
      viewedGroups: viewed,
      mutedGroups: muted,
      unviewedContactCount: recent.length,
    };
  }, [stories, currentUser?.id, userId, userLookup, viewedIds, mutedUserIds, expiryTick]);

  const getFirstUnviewedIndex = useCallback(
    (group) => {
      if (!group?.items?.length) return 0;
      const idx = group.items.findIndex((item) => !viewedIds.has(String(item.id)));
      return idx >= 0 ? idx : 0;
    },
    [viewedIds]
  );

  return {
    stories,
    storiesLoading,
    draftCount,
    viewedIds,
    mutedUserIds,
    pendingUploads,
    pendingReplies,
    allGroups,
    ownGroup,
    recentGroups,
    viewedGroups,
    mutedGroups,
    unviewedContactCount,
    loadStories,
    loadDraftsCount,
    markStoryViewed,
    toggleMuteUser,
    upsertPendingUpload,
    removePendingUpload,
    upsertPendingReply,
    removePendingReply,
    getFirstUnviewedIndex,
  };
}
