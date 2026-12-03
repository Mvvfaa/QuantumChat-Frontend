import { X } from 'lucide-react';

export const STATUS_STICKERS = [
  { id: 'fire-heart', emoji: '❤️‍🔥', label: 'Love it', bg: 'linear-gradient(135deg, #ff512f, #dd2476)' },
  { id: 'party-pop', emoji: '🥳', label: 'Congrats', bg: 'linear-gradient(135deg, #f7971e, #ffd200)' },
  { id: 'mind-blown', emoji: '🤯', label: 'Whoa!', bg: 'linear-gradient(135deg, #7f00ff, #e100ff)' },
  { id: 'laugh-cry', emoji: '🤣', label: 'Haha', bg: 'linear-gradient(135deg, #11998e, #38ef7d)' },
  { id: 'crown-king', emoji: '👑', label: 'Legend', bg: 'linear-gradient(135deg, #fc4a1a, #f7b733)' },
  { id: 'hundred', emoji: '💯', label: '100%', bg: 'linear-gradient(135deg, #ee0979, #ff6a00)' },
  { id: 'sparkles', emoji: '✨', label: 'Vibe', bg: 'linear-gradient(135deg, #4776e6, #8e54e9)' },
  { id: 'hug', emoji: '🫂', label: 'Hugs', bg: 'linear-gradient(135deg, #00b09b, #96c93d)' },
  { id: 'rocket', emoji: '🚀', label: 'Let’s go', bg: 'linear-gradient(135deg, #1a2980, #26d0ce)' },
  { id: 'clap', emoji: '👏', label: 'Bravo', bg: 'linear-gradient(135deg, #f857a6, #ff5858)' },
  { id: 'tears', emoji: '🥺', label: 'Aww', bg: 'linear-gradient(135deg, #4b6cb7, #182848)' },
  { id: 'coffee', emoji: '☕', label: 'Mood', bg: 'linear-gradient(135deg, #614385, #516395)' },
];

export default function StickerPicker({ onSelect, onClose, disabled = false }) {
  return (
    <div className="story-sticker-picker" role="dialog" aria-label="Sticker picker">
      <div className="story-reaction-picker-header">
        <span>Stickers</span>
        <button
          type="button"
          className="story-reaction-picker-close"
          aria-label="Close sticker picker"
          onClick={onClose}
        >
          <X size={15} strokeWidth={2.2} />
        </button>
      </div>
      <div className="story-sticker-grid">
        {STATUS_STICKERS.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            className="story-sticker-item"
            style={{ background: sticker.bg }}
            disabled={disabled}
            aria-label={`Send ${sticker.label} sticker`}
            onClick={() => onSelect?.(sticker)}
          >
            <span className="story-sticker-emoji" aria-hidden="true">{sticker.emoji}</span>
            <span className="story-sticker-label">{sticker.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
