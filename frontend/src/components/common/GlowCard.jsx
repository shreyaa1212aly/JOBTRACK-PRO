import { useEffect, useRef } from 'react';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function GlowCard({
  as: Component = 'div',
  className = '',
  children,
  tilt = true,
  interactive = true,
  delayIndex = 0,
  style = {},
  onPointerMove,
  onPointerLeave,
  ...rest
}) {
  const cardRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handlePointerMove = (event) => {
    onPointerMove?.(event);
    if (!interactive || prefersReducedMotion()) return;
    const el = cardRef.current;
    if (!el) return;

    const clientX = event.clientX;
    const clientY = event.clientY;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const px = Math.min(1, Math.max(0, x / rect.width));
      const py = Math.min(1, Math.max(0, y / rect.height));

      el.style.setProperty('--jt-mouse-x', `${x.toFixed(1)}px`);
      el.style.setProperty('--jt-mouse-y', `${y.toFixed(1)}px`);
      el.style.setProperty('--jt-spotlight-opacity', '1');

      if (tilt) {
        const maxTilt = 2.6;
        const tiltY = (px - 0.5) * 2 * maxTilt;
        const tiltX = (0.5 - py) * 2 * maxTilt;
        el.style.setProperty('--jt-tilt-x', `${tiltX.toFixed(2)}deg`);
        el.style.setProperty('--jt-tilt-y', `${tiltY.toFixed(2)}deg`);
      }
    });
  };

  const handlePointerLeave = (event) => {
    onPointerLeave?.(event);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--jt-spotlight-opacity', '0');
    el.style.setProperty('--jt-tilt-x', '0deg');
    el.style.setProperty('--jt-tilt-y', '0deg');
  };

  return (
    <Component
      ref={cardRef}
      className={`jt-glow-card ${tilt && interactive ? 'jt-glow-tilt' : ''} ${className}`.trim()}
      style={{
        '--jt-enter-delay': `${Math.min(Math.max(0, delayIndex), 10) * 45}ms`,
        ...style,
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...rest}
    >
      {children}
    </Component>
  );
}
