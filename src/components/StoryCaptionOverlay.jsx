import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Instagram-style draggable caption. Position is stored as % of the *visible
 * media* (x/y 0-100), not of the surrounding box: the composer shows the photo
 * small with letterbox bars while the viewer shows it full screen, so a % of
 * the box would land the caption somewhere else for viewers.
 */

/** Where the photo/video is actually drawn inside `container` (object-fit: contain aware). */
function getMediaBox(container) {
  const c = container.getBoundingClientRect();
  const media = [...container.children].find((el) => el.tagName === 'IMG' || el.tagName === 'VIDEO');
  if (!media) return { left: 0, top: 0, width: c.width, height: c.height };

  const r = media.getBoundingClientRect();
  const naturalW = media.naturalWidth || media.videoWidth || 0;
  const naturalH = media.naturalHeight || media.videoHeight || 0;
  let width = r.width;
  let height = r.height;
  let offsetX = 0;
  let offsetY = 0;
  if (naturalW && naturalH && r.width && r.height) {
    const scale = Math.min(r.width / naturalW, r.height / naturalH);
    width = naturalW * scale;
    height = naturalH * scale;
    offsetX = (r.width - width) / 2;
    offsetY = (r.height - height) / 2;
  }
  return { left: r.left - c.left + offsetX, top: r.top - c.top + offsetY, width, height };
}

function sameBox(a, b) {
  return a && b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

export default function StoryCaptionOverlay({ caption, onCaptionChange, style, onStyleChange, editable = true }) {
  const nodeRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [box, setBox] = useState(null);

  // Track the media's drawn area: it changes when the image loads and on resize.
  useLayoutEffect(() => {
    const container = nodeRef.current?.parentElement;
    if (!container) return undefined;
    const update = () => {
      const next = getMediaBox(container);
      setBox((prev) => (sameBox(prev, next) ? prev : next));
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    let media = [];
    // (Re)bind to the current <img>/<video>: in the viewer the decrypted media
    // can mount after this overlay does.
    const bindMedia = () => {
      media.forEach((el) => {
        el.removeEventListener('load', update);
        el.removeEventListener('loadedmetadata', update);
        ro?.unobserve(el);
      });
      media = [...container.children].filter((el) => el.tagName === 'IMG' || el.tagName === 'VIDEO');
      media.forEach((el) => {
        el.addEventListener('load', update);
        el.addEventListener('loadedmetadata', update);
        ro?.observe(el);
      });
      update();
    };
    bindMedia();
    ro?.observe(container);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(bindMedia) : null;
    mo?.observe(container, { childList: true });
    window.addEventListener('resize', update);
    return () => {
      media.forEach((el) => {
        el.removeEventListener('load', update);
        el.removeEventListener('loadedmetadata', update);
      });
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  function clamp(n) {
    return Math.min(96, Math.max(4, n));
  }

  function pointFromEvent(e, container) {
    const rect = container.getBoundingClientRect();
    const area = getMediaBox(container);
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clamp(((clientX - rect.left - area.left) / (area.width || 1)) * 100),
      y: clamp(((clientY - rect.top - area.top) / (area.height || 1)) * 100),
    };
  }

  function startDrag(e) {
    if (!editable || !onStyleChange) return;
    const container = nodeRef.current?.parentElement;
    if (!container) return;
    setDragging(true);

    function move(ev) {
      ev.preventDefault();
      onStyleChange({ ...style, ...pointFromEvent(ev, container) });
    }
    function end() {
      setDragging(false);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
    }
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
  }

  const left = box ? `${box.left + (style.x / 100) * box.width}px` : `${style.x}%`;
  const top = box ? `${box.top + (style.y / 100) * box.height}px` : `${style.y}%`;

  return (
    <div
      ref={nodeRef}
      className={`story-free-caption${dragging ? ' dragging' : ''}${editable ? ' editable' : ''}`}
      style={{
        left,
        top,
        maxWidth: box ? `${Math.max(box.width * 0.9, 80)}px` : undefined,
        color: style.color,
        background: style.background,
        fontSize: `${style.fontSize}px`,
        textAlign: style.align,
      }}
      onMouseDown={startDrag}
      onTouchStart={startDrag}
    >
      {editable ? (
        <textarea
          rows={1}
          maxLength={200}
          value={caption}
          placeholder="Tap to add caption…"
          onChange={(e) => onCaptionChange(e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        />
      ) : (
        <span>{caption}</span>
      )}
    </div>
  );
}
