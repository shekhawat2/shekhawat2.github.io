'use client';

import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import GulaalAnimation from './GulaalAnimation';

interface HoliThemeContextType {
  isHoliTheme: boolean;
  toggleHoliTheme: () => void;
}

const HoliThemeContext = createContext<HoliThemeContextType | undefined>(undefined);
const subscribeToHydration = () => () => {};
const getClientHydrationSnapshot = () => true;
const getServerHydrationSnapshot = () => false;
const holiThemeListeners = new Set<() => void>();

function subscribeToHoliTheme(listener: () => void) {
  holiThemeListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    holiThemeListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function getHoliThemeSnapshot() {
  try {
    const stored = localStorage.getItem('holiTheme');
    return stored === null || stored === 'true';
  } catch (error) {
    console.error('Could not read Holi theme preference:', error);
    return true;
  }
}

const getHoliThemeServerSnapshot = () => true;

export function HoliThemeProvider({ children }: { children: React.ReactNode }) {
  const isHoliTheme = useSyncExternalStore(
    subscribeToHoliTheme,
    getHoliThemeSnapshot,
    getHoliThemeServerSnapshot
  );
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot
  );

  useEffect(() => {
    const stored = localStorage.getItem('holiTheme');
    if (stored === null) {
      // First time visitor - default to ON
      localStorage.setItem('holiTheme', 'true');
    }
    document.body.classList.toggle('holi-theme', isHoliTheme);
  }, [isHoliTheme]);

  const toggleHoliTheme = () => {
    const newValue = !isHoliTheme;
    localStorage.setItem('holiTheme', String(newValue));
    holiThemeListeners.forEach((listener) => listener());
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
