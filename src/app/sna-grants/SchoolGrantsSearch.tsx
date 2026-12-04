"use client";

import { useEffect, useMemo, useState } from "react";
import type { SnaGrantRecord } from "@/lib/sna-grants-types";

function formatFieldValue(label: string, value: string) {
  return /amount|expenditure|withdrawn|limit|remaining|block amt/i.test(label)
    ? `₹${value}`
    : value;
}

export default function SchoolGrantsSearch() {
  const [records, setRecords] = useState<SnaGrantRecord[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadRecords() {
      try {
        const response = await fetch("/api/sna-grants", { signal: controller.signal });
        const data = (await response.json()) as {
          records?: SnaGrantRecord[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || "Unable to load school grant data.");
        }
        setRecords(data.records ?? []);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load school grant data.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadRecords();
    return () => controller.abort();
  }, []);

  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (term.length < 2) return [];
    return records.filter(
      (record) =>
        record.schoolName.toLocaleLowerCase().includes(term) ||
        record.agencyCode.toLocaleLowerCase().includes(term)
    );
  }, [query, records]);

  const schoolGroups = useMemo(() => {
    const groups = new Map<string, SnaGrantRecord[]>();
    for (const record of matches) {
      const key = `${record.schoolName}|${record.agencyCode}`;
      const existing = groups.get(key);
      if (existing) existing.push(record);
      else groups.set(key, [record]);
    }
    return Array.from(groups.values());
  }, [matches]);

  return (
    <section className="mx-auto w-full max-w-5xl px-2 py-4">
      <header className="mb-6 text-center">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl">
          School Grants 2026-27
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Search Kotputli block grant records by school name or agency code.
        </p>
      </header>

      <label htmlFor="school-grant-search" className="sr-only">
        Search by school name or agency code
      </label>
      <input
        id="school-grant-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Enter a school name or agency code..."
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-400/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Source:{" "}
        <a
          href="https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/edit?gid=1376776623#gid=1376776623"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-orange-700 underline underline-offset-2 dark:text-orange-300"
        >
          SNA HEAD 2026-27 spreadsheet
        </a>
        {" · "}Data refreshes every 15 minutes.
      </p>

      {loading ? (
        <p className="mt-8 rounded-xl bg-slate-100 p-5 text-center text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          Loading grant data...
        </p>
      ) : error ? (
        <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : query.trim().length < 2 ? (
        <p className="mt-8 rounded-xl bg-slate-100 p-5 text-center text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          Start typing at least two characters to find a school.
        </p>
      ) : schoolGroups.length === 0 ? (
        <p className="mt-8 rounded-xl bg-slate-100 p-5 text-center text-sm text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          No schools matched “{query.trim()}”.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200" aria-live="polite">
            {schoolGroups.length} school{schoolGroups.length === 1 ? "" : "s"} found ·{" "}
            {matches.length} grant record{matches.length === 1 ? "" : "s"}
          </p>
          {schoolGroups.map((schoolRecords) => {
            const first = schoolRecords[0];
            return (
              <article
                key={`${first.schoolName}-${first.agencyCode}`}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950"
              >
                <header className="border-b border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {first.schoolName}
                  </h2>
                  {first.agencyCode ? (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Agency code: {first.agencyCode}
                    </p>
                  ) : null}
                </header>
                <div className="space-y-4 p-4 sm:p-6">
                  {schoolRecords.map((record) => (
                    <section
                      key={record.id}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                            {record.grantName}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {record.sourceSheet}
                          </p>
                        </div>
                        {record.amount ? (
                          <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                            {formatFieldValue(
                              record.sourceSheet === "FUND ALLOCATION" ? "Total Limit" : "Grant amount",
                              record.amount
                            )}
                          </p>
                        ) : null}
                      </div>

                      {record.fields.length ? (
                        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                          {record.fields.map((item, index) => (
                            <div key={`${item.label}-${index}`} className="min-w-0">
                              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                {item.label}
                              </dt>
                              <dd className="break-words text-sm text-slate-800 dark:text-slate-200">
                                {formatFieldValue(item.label, item.value)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}

                      <div className="mt-4 flex flex-wrap gap-2">
                        {record.sanctionUrl ? (
                          <a
                            href={record.sanctionUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400"
                          >
                            Download sanction
                          </a>
                        ) : null}
                        {record.guidelinesUrl ? (
                          <a
                            href={record.guidelinesUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-sky-600 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-400 dark:text-sky-200 dark:hover:bg-sky-950/50"
                          >
                            Download guideline
                          </a>
                        ) : null}
                        {!record.sanctionUrl && !record.guidelinesUrl ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            No sanction or guideline links are listed for this record in the sheet.
                          </p>
                        ) : null}
                      </div>
                    </section>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
