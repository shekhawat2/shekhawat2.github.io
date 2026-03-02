'use client';

import { useEffect, useRef } from 'react';

const colors = [
  '#ff6b9d', // Pink
  '#ffa07a', // Orange
  '#ffd700', // Yellow
  '#98fb98', // Green
  '#87ceeb', // Blue
  '#dda0dd', // Purple
  '#ff69b4', // Hot Pink
  '#ff8c00', // Dark Orange
];

export default function GulaalAnimation() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Create gulaal particles periodically
    const createGulaal = () => {
      const particle = document.createElement('div');
      particle.className = 'gulaal';
      
      const color = colors[Math.floor(Math.random() * colors.length)];
      const size = Math.random() * 12 + 6; // 6-18px (more varied)
      const left = Math.random() * 100;
      const duration = Math.random() * 10 + 8; // 8-18 seconds (slower, more realistic)
      const delay = Math.random() * 3;
      
      particle.style.left = `${left}%`;
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      particle.style.backgroundColor = color;
      particle.style.animationDuration = `${duration}s`;
      particle.style.animationDelay = `${delay}s`;
      
      container.appendChild(particle);
      
      // Remove particle after animation
      setTimeout(() => {
        particle.remove();
      }, (duration + delay) * 1000);
    };

    // Create gulaal clouds
    const createCloud = () => {
      const cloud = document.createElement('div');
      cloud.className = 'gulaal-cloud';
      
      const color = colors[Math.floor(Math.random() * colors.length)];
      const size = Math.random() * 180 + 120; // 120-300px (larger clouds)
      const left = Math.random() * 100;
      const duration = Math.random() * 15 + 12; // 12-27 seconds (slower drift)
      
      cloud.style.left = `${left}%`;
      cloud.style.bottom = '-120px';
      cloud.style.width = `${size}px`;
      cloud.style.height = `${size}px`;
      cloud.style.backgroundColor = color;
      cloud.style.animationDuration = `${duration}s`;
      
      container.appendChild(cloud);
      
      setTimeout(() => {
        cloud.remove();
      }, duration * 1000);
    };

    // Create particles every 150ms (more frequent)
    const particleInterval = setInterval(createGulaal, 150);
    
    // Create clouds every 2.5 seconds
    const cloudInterval = setInterval(createCloud, 2500);
    
    // Initial burst - more particles
    for (let i = 0; i < 30; i++) {
      setTimeout(createGulaal, i * 80);
    }
    for (let i = 0; i < 5; i++) {
      setTimeout(createCloud, i * 800);
    }

    return () => {
      clearInterval(particleInterval);
      clearInterval(cloudInterval);
    };
  }, []);

  return <div ref={containerRef} className="gulaal-container" />;
}
