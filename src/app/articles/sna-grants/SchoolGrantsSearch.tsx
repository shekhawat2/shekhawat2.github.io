"use client";

import { useEffect, useMemo, useState } from "react";
import type { SnaGrantRecord } from "@/lib/sna-grants-types";

function formatFieldValue(label: string, value: string) {
  if (!/amount|expenditure|withdrawn|limit|remaining|block amt|^total\b|grant/i.test(label) || /%|percent/i.test(label)) {
    return value;
  }

  const numericValue = value.replace(/[₹,\s]/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(numericValue)) return value;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(numericValue));
}

function amountValue(value: string) {
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function schoolKey(record: SnaGrantRecord) {
  return `${record.schoolName}|${record.agencyCode}`;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

type ActivityGroup = {
  name: string;
  total: number;
  records: SnaGrantRecord[];
};

type SubcomponentGroup = {
  name: string;
  total: number;
  activities: ActivityGroup[];
};

type ComponentGroup = {
  name: string;
  total: number;
  subcomponents: SubcomponentGroup[];
};

function groupByGrantHierarchy(records: SnaGrantRecord[]): ComponentGroup[] {
  const components = new Map<
    string,
    { total: number; subcomponents: Map<string, { total: number; activities: Map<string, ActivityGroup> }> }
  >();

  for (const record of records) {
    const amount = amountValue(record.amount);
    const componentName =
      record.component || record.fields.find((item) => item.label === "Component")?.value || "Unspecified component";
    const subcomponentName =
      record.subcomponent ||
      record.fields.find((item) => item.label === "Subcomponent")?.value ||
      "Unspecified subcomponent";
    const component = components.get(componentName) ?? { total: 0, subcomponents: new Map() };
    const subcomponent = component.subcomponents.get(subcomponentName) ?? {
      total: 0,
      activities: new Map<string, ActivityGroup>(),
    };
    const activity = subcomponent.activities.get(record.grantName) ?? {
      name: record.grantName,
      total: 0,
      records: [],
    };

    component.total += amount;
    subcomponent.total += amount;
    activity.total += amount;
    activity.records.push(record);
    subcomponent.activities.set(record.grantName, activity);
    component.subcomponents.set(subcomponentName, subcomponent);
    components.set(componentName, component);
  }

  return Array.from(components, ([name, component]) => ({
    name,
    total: component.total,
    subcomponents: Array.from(component.subcomponents, ([subcomponentName, subcomponent]) => ({
      name: subcomponentName,
      total: subcomponent.total,
      activities: Array.from(subcomponent.activities.values()).sort((a, b) => a.name.localeCompare(b.name)),
    })).sort((a, b) => a.name.localeCompare(b.name)),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export default function SchoolGrantsSearch() {
  const [records, setRecords] = useState<SnaGrantRecord[]>([]);
  const [query, setQuery] = useState("");
  const [selectedSchoolKey, setSelectedSchoolKey] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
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

  const schoolOptions = useMemo(() => {
    const groups = new Map<string, SnaGrantRecord[]>();
    for (const record of records) {
      const key = schoolKey(record);
      const existing = groups.get(key);
      if (existing) existing.push(record);
      else groups.set(key, [record]);
    }

    return Array.from(groups, ([key, schoolRecords]) => ({
      key,
      schoolName: schoolRecords[0].schoolName,
      agencyCode: schoolRecords[0].agencyCode,
      records: schoolRecords,
    })).sort((a, b) => a.schoolName.localeCompare(b.schoolName));
  }, [records]);

  const suggestions = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (term.length < 2 || selectedSchoolKey) return [];
    return schoolOptions
      .filter(
        (school) =>
          school.schoolName.toLocaleLowerCase().includes(term) ||
          school.agencyCode.toLocaleLowerCase().includes(term)
      )
      .slice(0, 10);
  }, [query, schoolOptions, selectedSchoolKey]);

  const schoolGroups = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (selectedSchoolKey) {
      return schoolOptions
        .filter((school) => school.key === selectedSchoolKey)
        .map((school) => school.records);
    }
    if (term.length < 2) return [];
    return schoolOptions
      .filter(
        (school) =>
          school.schoolName.toLocaleLowerCase().includes(term) ||
          school.agencyCode.toLocaleLowerCase().includes(term)
      )
      .map((school) => school.records);
  }, [query, schoolOptions, selectedSchoolKey]);

  const matchingRecordCount = useMemo(
    () => schoolGroups.reduce((count, group) => count + group.length, 0),
    [schoolGroups]
  );

  const blockSummary = useMemo(() => {
    return {
      total: records.reduce((sum, record) => sum + amountValue(record.amount), 0),
      schoolCount: new Set(records.map(schoolKey)).size,
      activityCount: new Set(records.map((record) => record.grantName)).size,
      allocationCount: records.length,
      components: groupByGrantHierarchy(records),
    };
  }, [records]);

  function chooseSchool(key: string) {
    const school = schoolOptions.find((option) => option.key === key);
    if (!school) return;
    setQuery(school.schoolName);
    setSelectedSchoolKey(key);
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
  }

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

      <section className="mb-6 overflow-hidden rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50 shadow-sm dark:border-orange-900/70 dark:from-orange-950/60 dark:via-slate-950 dark:to-amber-950/60">
        <details>
          <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-4 text-slate-900 dark:text-slate-100 sm:px-6">
            <div className="min-w-0">
              <h2 className="break-words text-lg font-bold">Kotputli allocation dashboard</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {loading
                  ? "Loading school and grant counts..."
                  : error
                    ? "Grant counts unavailable."
                    : `${blockSummary.schoolCount} schools · ${blockSummary.activityCount} activity types · ${blockSummary.allocationCount} grant allocations`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total school allocations</p>
              <p className="whitespace-nowrap text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                {loading ? "Loading..." : error ? "Unavailable" : formatCurrency(blockSummary.total)}
              </p>
            </div>
          </summary>
          <div className="border-t border-orange-200/70 px-4 pb-4 pt-3 dark:border-orange-900/60 sm:px-6 sm:pb-6">
            <p className="mb-3 text-xs text-slate-600 dark:text-slate-400">
              SPARSH 2026-27 component and subcomponent totals, based on school allocations. Duplicate blank-school totals are excluded.
            </p>
            {blockSummary.components.length ? (
              <div className="space-y-2">
                {blockSummary.components.map((component) => (
                  <details
                    key={component.name}
                    className="rounded-xl border border-orange-200 bg-white/80 dark:border-orange-900/70 dark:bg-slate-900/70"
                  >
                    <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3 font-semibold text-slate-800 dark:text-slate-100">
                      <span className="min-w-0 break-words">{component.name}</span>
                      <span className="whitespace-nowrap text-right tabular-nums text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(component.total)}
                      </span>
                    </summary>
                    <div className="space-y-3 border-t border-orange-100 px-4 py-3 dark:border-orange-900/60">
                      {component.subcomponents.map((subcomponent) => (
                        <section key={subcomponent.name} className="rounded-lg bg-orange-50/70 p-3 dark:bg-slate-800/70">
                          <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
                            <h3 className="min-w-0 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
                              {subcomponent.name}
                            </h3>
                            <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {formatCurrency(subcomponent.total)}
                            </span>
                          </div>
                          <ul className="divide-y divide-slate-200/70 border-l-2 border-orange-200 pl-3 dark:divide-slate-700 dark:border-orange-800">
                            {subcomponent.activities.map((activity) => (
                              <li
                                key={activity.name}
                                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 py-2 first:pt-0 last:pb-0 text-sm text-slate-700 dark:text-slate-300"
                              >
                                <span className="min-w-0 break-words">{activity.name}</span>
                                <span className="whitespace-nowrap text-right tabular-nums">{formatCurrency(activity.total)}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            ) : loading ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Loading component totals...</p>
            ) : null}
          </div>
        </details>
      </section>

      <label htmlFor="school-grant-search" className="sr-only">
        Search by school name or agency code
      </label>
      <div className="relative">
        <input
          id="school-grant-search"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestionsOpen && suggestions.length > 0}
          aria-controls={suggestionsOpen && suggestions.length > 0 ? "school-grant-suggestions" : undefined}
          aria-activedescendant={activeSuggestion >= 0 ? `school-grant-option-${activeSuggestion}` : undefined}
          value={query}
          onFocus={() => setSuggestionsOpen(true)}
          onBlur={() => setSuggestionsOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedSchoolKey(null);
            setSuggestionsOpen(true);
            setActiveSuggestion(-1);
          }}
          onKeyDown={(event) => {
            if (!suggestions.length) {
              if (event.key === "Escape") setSuggestionsOpen(false);
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setSuggestionsOpen(true);
              setActiveSuggestion((current) => Math.min(current + 1, suggestions.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setSuggestionsOpen(true);
              setActiveSuggestion((current) => Math.max(current - 1, 0));
            } else if (event.key === "Enter" && activeSuggestion >= 0) {
              event.preventDefault();
              chooseSchool(suggestions[activeSuggestion].key);
            } else if (event.key === "Escape") {
              setSuggestionsOpen(false);
            }
          }}
          placeholder="Enter a school name or agency code..."
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-400/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        {suggestionsOpen && suggestions.length ? (
          <ul
            id="school-grant-suggestions"
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            {suggestions.map((school, index) => (
              <li key={school.key} role="presentation">
                <button
                  id={`school-grant-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={activeSuggestion === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseSchool(school.key)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm ${
                    activeSuggestion === index
                      ? "bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100"
                      : "text-slate-800 hover:bg-orange-50 dark:text-slate-200 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="font-medium">{school.schoolName}</span>
                  {school.agencyCode ? (
                    <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                      {school.agencyCode}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Source:{" "}
        <a
          href="https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/edit?gid=1376776623#gid=1376776623"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-orange-700 underline underline-offset-2 dark:text-orange-300"
        >
          SPARSH 2026-27 spreadsheet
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
            {matchingRecordCount} grant record{matchingRecordCount === 1 ? "" : "s"}
          </p>
          {schoolGroups.map((schoolRecords) => {
            const first = schoolRecords[0];
            const schoolTotal = schoolRecords.reduce((sum, record) => sum + amountValue(record.amount), 0);
            const components = groupByGrantHierarchy(schoolRecords);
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
                  <p className="mt-2 text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {schoolRecords.length} grant{schoolRecords.length === 1 ? "" : "s"} ·{" "}
                    {formatCurrency(schoolTotal)}
                  </p>
                </header>
                <div className="space-y-4 p-4 sm:p-6">
                  {components.map((component) => (
                    <section
                      key={component.name}
                      className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 bg-orange-50 px-4 py-3 dark:bg-orange-950/40">
                        <h3 className="min-w-0 break-words font-semibold text-slate-900 dark:text-slate-100">
                          {component.name}
                        </h3>
                        <span className="whitespace-nowrap text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                          {formatCurrency(component.total)}
                        </span>
                      </header>
                      <div className="space-y-3 p-3 sm:p-4">
                        {component.subcomponents.map((subcomponent) => (
                          <section
                            key={subcomponent.name}
                            className="rounded-lg border border-slate-200 dark:border-slate-800"
                          >
                            <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
                              <h4 className="min-w-0 break-words text-sm font-semibold text-slate-800 dark:text-slate-200">
                                {subcomponent.name}
                              </h4>
                              <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                {formatCurrency(subcomponent.total)}
                              </span>
                            </header>
                            <div className="space-y-2 p-3">
                              {subcomponent.activities.map((activity) => (
                                <details
                                  key={activity.name}
                                  className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                                >
                                  <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 text-sm text-slate-900 dark:text-slate-100">
                                    <span className="min-w-0 break-words font-medium">{activity.name}</span>
                                    <span className="whitespace-nowrap text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                                      {formatCurrency(activity.total)}
                                    </span>
                                  </summary>
                                  <div className="space-y-4 pt-3">
                                    {activity.records.map((record) => {
                                      const detailFields = record.fields.filter(
                                        (item) =>
                                          !["Component", "Subcomponent", "Grant amount"].includes(item.label)
                                      );
                                      return (
                                        <div
                                          key={record.id}
                                          className="border-t border-slate-100 pt-3 first:border-0 first:pt-0 dark:border-slate-800"
                                        >
                                          {detailFields.length ? (
                                            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                                              {detailFields.map((item, index) => (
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

                                          <div className="mt-3 flex flex-wrap gap-2">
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
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </details>
                              ))}
                            </div>
                          </section>
                        ))}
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
