"use client";

import Link from 'next/link';
import Image from 'next/image';
import LastUpdated from './LastUpdated';
import { usePageContext } from './PageContext';
import { useEffect, useRef } from 'react';

const footerStyle = {
  transform: 'translateZ(0)',
  backfaceVisibility: 'hidden' as const,
};

export default function Footer() {
  const { timestamp } = usePageContext();
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function update() {
      const el = ref.current;
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().height || 0);
      try {
        document.documentElement.style.setProperty('--site-footer-height', `${h}px`);
      } catch {}
    }

    update();
    const ro = new ResizeObserver(() => update());
    if (ref.current) ro.observe(ref.current);
    return () => {
      ro.disconnect();
    };
  }, []);

  return (
    <footer
      ref={ref}
      className="site-footer fixed bottom-0 left-0 z-50 flex w-full flex-col items-center justify-center py-1"
      style={footerStyle}
    >
      <LastUpdated timestamp={timestamp} />
      <Link
        className="flex items-center gap-2 px-4 -mt-0.5"
        href="https://shekhawat2.github.io"
        target="_blank"
        rel="noopener noreferrer"
      >
        By{' '}
        <Image
          src="/shekhawat.svg"
          alt="Shekhawat Logo"
          className="dark:invert"
          width={100}
          height={20}
          style={{ height: '100%', width: 'auto', color: 'transparent' }}
          loading="eager"
          priority
        />
      </Link>
    </footer>
  );
}
