export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="article-layout-frame w-full px-2 py-3 sm:px-4 sm:py-5">
      <main className="article-layout-content w-full">
        {children}
      </main>
    </div>
  );
}
