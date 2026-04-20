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
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <footer
      ref={ref}
      className="fixed bottom-0 left-0 w-full z-50 py-0 flex flex-col justify-center items-center bg-white/65 dark:bg-black/60"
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
