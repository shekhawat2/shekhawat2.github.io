'use client';

import { useHoliTheme } from "./HoliThemeProvider";

export default function HoliToggle() {
  const { isHoliTheme, toggleHoliTheme } = useHoliTheme();

  return (
    <button
      onClick={toggleHoliTheme}
      className="fixed bottom-6 right-6 z-[10000] px-4 py-3 rounded-full font-medium transition-transform shadow-2xl border-2 hover:scale-110 active:scale-95"
      style={{
        backgroundImage: isHoliTheme 
          ? 'linear-gradient(135deg, #ff6b9d, #ffa07a, #ffd700, #98fb98, #87ceeb, #dda0dd)' 
          : 'linear-gradient(135deg, #6b7280, #9ca3af)',
        backgroundColor: isHoliTheme ? '#ff6b9d' : '#6b7280',
        backgroundSize: '200% 200%',
        borderColor: isHoliTheme ? '#ff6b9d' : '#6b7280',
        color: '#fff',
        textShadow: '0 2px 4px rgba(0,0,0,0.3)',
        animation: isHoliTheme ? 'holiGradient 3s ease infinite' : 'none',
      }}
      title={isHoliTheme ? "Turn OFF Holi Theme" : "Turn ON Holi Theme 🎨"}
    >
      {isHoliTheme ? '🎨 Holi ON' : '🎨 Holi OFF'}
    </button>
  );
}
