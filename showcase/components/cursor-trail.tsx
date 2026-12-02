'use client';

import { motion, useSpring } from 'motion/react';
import { useEffect } from 'react';

const positionSpring = { stiffness: 500, damping: 40, mass: 0.35 };
const fadeSpring = { stiffness: 290, damping: 30, mass: 0.35 };

export function CursorTrail() {
  const x = useSpring(0, positionSpring);
  const y = useSpring(0, positionSpring);
  const opacity = useSpring(0, fadeSpring);

  useEffect(() => {
    const canAnimate = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let active = false;
    let idleTimer: number | undefined;

    function hide() {
      window.clearTimeout(idleTimer);
      active = false;
      opacity.set(0);
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return;

      if (!active) {
        x.jump(event.clientX);
        y.jump(event.clientY);
        opacity.set(1);
        active = true;
      } else {
        x.set(event.clientX);
        y.set(event.clientY);
      }

      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(hide, 200);
    }

    function syncListener() {
      if (canAnimate.matches) {
        window.addEventListener('pointermove', move, { passive: true });
      } else {
        window.removeEventListener('pointermove', move);
        hide();
      }
    }

    syncListener();
    canAnimate.addEventListener('change', syncListener);
    document.documentElement.addEventListener('pointerleave', hide);
    window.addEventListener('blur', hide);

    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('pointermove', move);
      canAnimate.removeEventListener('change', syncListener);
      document.documentElement.removeEventListener('pointerleave', hide);
      window.removeEventListener('blur', hide);
    };
  }, [x, y, opacity]);

  return (
    <div className="cursor-trail" aria-hidden="true">
      <motion.span style={{ x, y, opacity }} />
    </div>
  );
}
