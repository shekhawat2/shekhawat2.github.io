"use client";

import Link from 'next/link';
import Image from 'next/image';
import LastUpdated from './LastUpdated';
import { usePageContext } from './PageContext';

const footerStyle = {
  transform: 'translateZ(0)',
  backfaceVisibility: 'hidden' as const,
};

export default function Footer() {
  const { timestamp } = usePageContext();

  return (
    <footer
      className="fixed bottom-0 left-0 w-full z-50 py-2 flex flex-col justify-center items-center bg-white dark:bg-black border-t border-gray-200 dark:border-gray-800"
      style={footerStyle}
    >
      <LastUpdated timestamp={timestamp} />
      <Link
        className="flex items-center gap-2 px-4"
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
        />
      </Link>
    </footer>
  );
}
