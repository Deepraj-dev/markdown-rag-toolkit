'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export function MotionReveal({ children, className, onScroll = false }: {
  children: ReactNode; className?: string; onScroll?: boolean;
}) {
  const reduced = useReducedMotion();
  const [entered, setEntered] = useState(!onScroll);
  const [ran, setRan] = useState(false);
  const play = entered && !ran && reduced === false;
  useEffect(() => { if (entered && reduced) setRan(true); }, [entered, reduced]);

  return <motion.div className={className} initial={false}
    animate={play ? { y: [12, 0], opacity: [0.78, 1] } : { y: 0, opacity: 1 }}
    onViewportEnter={() => setEntered(true)}
    onAnimationComplete={() => { if (play) setRan(true); }}
    viewport={{ once: true, amount: 0.16 }}
    transition={{ duration: play ? 0.44 : 0, ease: 'easeOut' }}>{children}</motion.div>;
}
