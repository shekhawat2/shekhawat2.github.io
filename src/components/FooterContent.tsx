"use client";

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import LastUpdated from './LastUpdated';
import { usePageContext } from './PageContext';

export default function FooterContent() {
  const { filePath } = usePageContext();

  return (
    <>
      <LastUpdated filePath={filePath} />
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
          priority
        />
      </Link>
    </>
  );
}
