import React from 'react';
import LastUpdated from './LastUpdated';
import FooterContent from './FooterContent';

export default function Footer() {
  return (
    <footer
      className="fixed bottom-0 left-0 w-full z-50 py-2 flex flex-col justify-center items-center
                 will-change-transform transform-gpu"
      style={{
        transform: 'translateZ(0)',
        WebkitTransform: 'translateZ(0)',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
      }}
    >
      <FooterContent />
    </footer>
  );
}
