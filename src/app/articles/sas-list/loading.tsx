export default function Loading() {
  return (
    <article className="resource-page sm:p-4">
      <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
        <div className="h-10 w-64 rounded animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
        <div className="h-6 w-28 rounded animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
      </div>
      <div className="mb-2 h-4 w-[min(100%,720px)] rounded animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 8%, transparent)' }} />
      <div className="mb-3 flex flex-row items-center justify-between gap-2">
        <div className="h-4 w-28 rounded animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 8%, transparent)' }} />
        <div className="h-8 w-24 rounded-md animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
      </div>
      <div className="rounded-lg border p-3 shadow-sm" style={{
        borderColor: 'color-mix(in srgb, var(--line) 80%, transparent)',
        backgroundColor: 'var(--surface)',
      }}>
        <div className="mb-3 h-10 w-full rounded-xl animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <div className="h-8 rounded-lg animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
          <div className="h-8 rounded-lg animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
          <div className="h-8 rounded-lg animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
          <div className="h-8 rounded-lg animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)' }} />
        </div>
        <div className="mt-4 space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="grid grid-cols-3 gap-2 rounded border p-2 dark:grid-cols-8" style={{
              borderColor: 'color-mix(in srgb, var(--line) 80%, transparent)',
              backgroundColor: 'var(--surface-raised)',
            }}>
              {Array.from({ length: 8 }).map((__, cellIndex) => (
                <div key={cellIndex} className="h-4 rounded animate-pulse" style={{ backgroundColor: 'color-mix(in srgb, var(--foreground) 8%, transparent)' }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}
