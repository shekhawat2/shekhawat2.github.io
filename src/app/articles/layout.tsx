import "../globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen w-full p-2">
      <main className="prose prose-sm sm:prose-base dark:prose-invert max-w-none w-full">
        {children}
      </main>
    </div>
  );
}