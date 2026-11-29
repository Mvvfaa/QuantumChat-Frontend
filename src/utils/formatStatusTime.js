/**
 * Formats a status timestamp in WhatsApp-style relative format,
 * e.g. "Just now", "Today, 10:42 AM", "Yesterday, 8:15 PM", or "Nov 27, 10:42 AM".
 */
export function formatStatusTimestamp(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return '';

  const diffMs = Date.now() - ms;
  if (diffMs >= 0 && diffMs < 60_000) {
    return 'Just now';
  }

  const timeStr = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfDate) / (24 * 60 * 60 * 1000));

  if (dayDiff === 0) {
    return `Today, ${timeStr}`;
  }
  if (dayDiff === 1) {
    return `Yesterday, ${timeStr}`;
  }

  const datePart = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${datePart}, ${timeStr}`;
}
