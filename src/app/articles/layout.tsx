import "../globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-4 sm:px-8 lg:px-20 py-8 sm:py-20 min-h-screen font-[family-name:var(--font-geist-sans)] w-full">
      <main className="prose prose-sm sm:prose-base dark:prose-invert max-w-none w-full">
        {children}
      </main>
    </div>
  );
}