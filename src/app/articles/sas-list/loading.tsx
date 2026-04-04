export default function Loading() {
  return (
    <article className="w-full max-w-none px-0 py-3">
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <div className="h-10 w-64 rounded bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
        <div className="h-6 w-28 rounded bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
      </div>
      <div className="mb-2 h-4 w-[min(100%,720px)] rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
      <div className="mb-3 flex flex-row items-center justify-between gap-2">
        <div className="h-4 w-28 rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
        <div className="h-8 w-24 rounded-md bg-amber-100/80 dark:bg-amber-950/60 animate-pulse" />
      </div>
      <div className="rounded-lg border border-orange-200 bg-white p-3 shadow-sm dark:border-orange-900/70 dark:bg-slate-900/90">
        <div className="mb-3 h-10 w-full rounded-xl bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <div className="h-8 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
          <div className="h-8 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
          <div className="h-8 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
          <div className="h-8 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 animate-pulse" />
        </div>
        <div className="mt-4 space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="grid grid-cols-3 gap-2 rounded border border-orange-100 p-2 dark:border-orange-900/50 sm:grid-cols-8">
              {Array.from({ length: 8 }).map((__, cellIndex) => (
                <div key={cellIndex} className="h-4 rounded bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}
