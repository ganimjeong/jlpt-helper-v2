import React, { useRef, useState } from 'react';

export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

interface UseCardSwipeOptions {
  enabled: boolean;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onSwipeUp?: () => void;
  onSwipeDown?: () => void;
  onTap?: () => void;
}

export function vibrateLight(ms = 12) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore unsupported browsers
    }
  }
}

export function useCardSwipe({
  enabled,
  onSwipeLeft,
  onSwipeRight,
  onSwipeUp,
  onSwipeDown,
  onTap,
}: UseCardSwipeOptions) {
  const startRef = useRef<{ x: number; y: number; time: number; moved: boolean } | null>(null);
  const lastTouchEndRef = useRef<number>(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const THRESHOLD_X = 76;
  const THRESHOLD_Y = 72;

  const activeIntent: SwipeDirection | null = (() => {
    if (!dragging) return null;
    if (Math.abs(offset.x) >= Math.abs(offset.y)) {
      if (offset.x < -36) return 'left';
      if (offset.x > 36) return 'right';
    } else {
      if (offset.y < -36) return 'up';
      if (offset.y > 42) return 'down';
    }
    return null;
  })();

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    // Ignore touches starting on interactive buttons inside card
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a')) return;

    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), moved: false };
    setDragging(true);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (!startRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startRef.current.x;
    const dy = t.clientY - startRef.current.y;

    if (Math.hypot(dx, dy) > 10) {
      startRef.current.moved = true;
    }

    if (!enabled) {
      // Before reveal: only allow subtle vertical nudge for audio (down) or ignore drag
      if (dy > 14 && Math.abs(dy) > Math.abs(dx)) {
        setOffset({ x: 0, y: Math.min(dy * 0.45, 55) });
      }
      return;
    }

    // Dampen drag smoothly
    setOffset({
      x: Math.max(-150, Math.min(150, dx * 0.85)),
      y: Math.max(-130, Math.min(110, dy * 0.7)),
    });
  };

  const onTouchEnd = () => {
    lastTouchEndRef.current = Date.now();
    const start = startRef.current;
    startRef.current = null;
    setDragging(false);

    if (!start) {
      setOffset({ x: 0, y: 0 });
      return;
    }

    const { x, y } = offset;
    setOffset({ x: 0, y: 0 });

    // Tap gesture
    if (!start.moved && Date.now() - start.time < 320) {
      vibrateLight(8);
      onTap?.();
      return;
    }

    // Down swipe triggers audio even before reveal
    if (y > 46 && Math.abs(y) > Math.abs(x)) {
      vibrateLight(10);
      onSwipeDown?.();
      return;
    }

    if (!enabled) return;

    if (Math.abs(x) >= Math.abs(y)) {
      if (x <= -THRESHOLD_X) {
        vibrateLight(18);
        onSwipeLeft?.();
      } else if (x >= THRESHOLD_X) {
        vibrateLight(14);
        onSwipeRight?.();
      }
    } else if (y <= -THRESHOLD_Y) {
      vibrateLight(16);
      onSwipeUp?.();
    }
  };

  const onClick = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndRef.current < 500) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a')) return;
    onTap?.();
  };

  const cardStyle: React.CSSProperties = {
    transform: `translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${offset.x * 0.045}deg)`,
    transition: dragging ? 'none' : 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
  };

  return {
    bindSwipe: {
      onClick,
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel: onTouchEnd,
    },
    cardStyle,
    activeIntent,
    dragging,
  };
}
