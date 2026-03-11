import "../globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-4 sm:px-8 lg:px-10 xl:px-12 2xl:px-16 py-8 sm:py-20 min-h-screen w-full">
      <main className="prose prose-sm sm:prose-base dark:prose-invert max-w-none w-full">
        {children}
      </main>
    </div>
  );
}