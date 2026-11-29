import { useMemo } from 'react';
import UserAvatar from './UserAvatar.jsx';

const AVATAR_GAP_PX = 3;
const STROKE_WIDTH_PX = 2.5;
const ARC_GAP_PX = 3;
const UNVIEWED_COLOR = '#25D366';
const VIEWED_COLOR = '#B0B3B8';

/**
 * WhatsApp-style segmented SVG ring around a UserAvatar.
 * - 1 item: full continuous circle
 * - N items: N arcs with 3px gap between arcs
 * - 3px gap between avatar edge and 2.5px stroke
 * - Partly viewed: grey viewed arcs first, green (#25D366) unviewed arcs after
 */
export default function StatusRing({
  userId,
  name,
  hasAvatar,
  avatarSize = 'story',
  items = [],
  viewedIds,
  showAddBadge = false,
  onAddClick,
  muted = false,
  className = '',
}) {
  const avatarPx = avatarSize === 'story' ? 52 : 44;
  const svgSize = avatarPx + 2 * (AVATAR_GAP_PX + STROKE_WIDTH_PX);
  const cx = svgSize / 2;
  const r = avatarPx / 2 + AVATAR_GAP_PX + STROKE_WIDTH_PX / 2;
  const circumference = 2 * Math.PI * r;

  const segments = useMemo(() => {
    if (!items.length) return [];
    const viewed = [];
    const unviewed = [];
    for (const item of items) {
      const isViewed = viewedIds ? viewedIds.has(String(item.id)) : Boolean(item.viewed);
      if (isViewed) viewed.push({ id: item.id, viewed: true });
      else unviewed.push({ id: item.id, viewed: false });
    }
    // Partly viewed status shows grey arcs first and green arcs after.
    return [...viewed, ...unviewed];
  }, [items, viewedIds]);

  const count = segments.length;

  return (
    <span
      className={`status-ring-wrap${muted ? ' is-muted' : ''} ${className}`.trim()}
      style={{ width: svgSize, height: svgSize }}
    >
      {count > 0 && (
        <svg
          className="status-ring-svg"
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          aria-hidden="true"
        >
          {count === 1 ? (
            <circle
              cx={cx}
              cy={cx}
              r={r}
              fill="none"
              strokeWidth={STROKE_WIDTH_PX}
              className={segments[0].viewed ? 'status-arc-viewed' : 'status-arc-unviewed'}
              style={{ stroke: segments[0].viewed ? VIEWED_COLOR : UNVIEWED_COLOR }}
            />
          ) : (
            (() => {
              const slot = circumference / count;
              // With round linecaps, each cap adds STROKE_WIDTH_PX / 2 on each end.
              const dashLen = Math.max(2, slot - (ARC_GAP_PX + STROKE_WIDTH_PX));
              const gapLen = Math.max(1, circumference - dashLen);
              return segments.map((seg, i) => {
                // Offset places each arc clockwise starting from 12 o'clock (-90deg).
                const offset = -(i * slot) + (ARC_GAP_PX + STROKE_WIDTH_PX) / 2;
                return (
                  <circle
                    key={seg.id || i}
                    cx={cx}
                    cy={cx}
                    r={r}
                    fill="none"
                    strokeWidth={STROKE_WIDTH_PX}
                    strokeLinecap="round"
                    strokeDasharray={`${dashLen} ${gapLen}`}
                    strokeDashoffset={offset}
                    transform={`rotate(-90 ${cx} ${cx})`}
                    className={seg.viewed ? 'status-arc-viewed' : 'status-arc-unviewed'}
                    style={{ stroke: seg.viewed ? VIEWED_COLOR : UNVIEWED_COLOR }}
                  />
                );
              });
            })()
          )}
        </svg>
      )}
      <span
        className="status-ring-avatar-slot"
        style={{ width: avatarPx, height: avatarPx }}
      >
        <UserAvatar
          userId={userId}
          name={name}
          hasAvatar={hasAvatar}
          size={avatarSize === 'story' ? 'story' : 'md'}
          className="status-ring-user-avatar"
        />
      </span>
      {showAddBadge && (
        onAddClick ? (
          <button
            type="button"
            className="status-avatar-plus-btn"
            aria-label="Add status"
            onClick={(e) => {
              e.stopPropagation();
              onAddClick(e);
            }}
          >
            +
          </button>
        ) : (
          <span className="status-avatar-plus-badge" aria-hidden="true">+</span>
        )
      )}
    </span>
  );
}
