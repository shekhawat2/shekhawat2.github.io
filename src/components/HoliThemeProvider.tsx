'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import GulaalAnimation from './GulaalAnimation';

interface HoliThemeContextType {
  isHoliTheme: boolean;
  toggleHoliTheme: () => void;
}

const HoliThemeContext = createContext<HoliThemeContextType | undefined>(undefined);

export function HoliThemeProvider({ children }: { children: React.ReactNode }) {
  const [isHoliTheme, setIsHoliTheme] = useState(true); // Default ON
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('holiTheme');
    if (stored !== null) {
      const enabled = stored === 'true';
      setIsHoliTheme(enabled);
      if (enabled) {
        document.body.classList.add('holi-theme');
      } else {
        document.body.classList.remove('holi-theme');
      }
    } else {
      // First time visitor - default to ON
      document.body.classList.add('holi-theme');
      localStorage.setItem('holiTheme', 'true');
    }
  }, []);

  const toggleHoliTheme = () => {
    const newValue = !isHoliTheme;
    setIsHoliTheme(newValue);
    localStorage.setItem('holiTheme', String(newValue));
    
    if (newValue) {
      document.body.classList.add('holi-theme');
    } else {
      document.body.classList.remove('holi-theme');
    }
  };

  if (!mounted) {
    return <>{children}</>;
  }

  return (
    <HoliThemeContext.Provider value={{ isHoliTheme, toggleHoliTheme }}>
      {isHoliTheme && <GulaalAnimation />}
      {children}
    </HoliThemeContext.Provider>
  );
}

export function useHoliTheme() {
  const context = useContext(HoliThemeContext);
  if (context === undefined) {
    // Return default values during SSR or initial render
    return {
      isHoliTheme: false,
      toggleHoliTheme: () => {},
    };
  }
  return context;
}
