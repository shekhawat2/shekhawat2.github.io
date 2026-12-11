"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  SnaGrantRecord,
  SnaGrantSchoolSummary,
  SnaGrantSummary,
} from "@/lib/sna-grants-types";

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

function ExpandIndicator() {
  return (
    <span
      aria-hidden="true"
      className="sna-grants-expand-indicator grid size-7 shrink-0 place-items-center rounded-full border border-slate-300 bg-white text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
    >
      <svg
        className="size-4"
        viewBox="0 0 20 20"
        fill="none"
      >
        <path
          d="m5 7.5 5 5 5-5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-3.5 shrink-0"
      viewBox="0 0 20 20"
      fill="none"
    >
      <path
        d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5M4 13v3h12v-3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BudgetHeads({ heads }: { heads: string[] }) {
  if (!heads.length) return null;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Budget head</span>
      {heads.map((head) => (
        <span
          key={head}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {head}
        </span>
      ))}
    </div>
  );
}

type ActivityGroup = {
  name: string;
  total: number;
  records: SnaGrantRecord[];
};

type SubcomponentGroup = {
  name: string;
  total: number;
  budgetHeads: string[];
  activities: ActivityGroup[];
};

type ComponentGroup = {
  name: string;
  total: number;
  block: number;
  expenditure: number;
  subcomponents: SubcomponentGroup[];
};

function groupByGrantHierarchy(
  records: SnaGrantRecord[],
  componentSummaries: Array<{ name: string; block?: number; expenditure: number }> = []
): ComponentGroup[] {
  const components = new Map<
    string,
    {
      total: number;
      subcomponents: Map<
        string,
        { name: string; total: number; budgetHead: string; activities: Map<string, ActivityGroup> }
      >;
    }
  >();

  for (const record of records) {
    const amount = amountValue(record.amount);
    const componentName =
      record.component || record.fields.find((item) => item.label === "Component")?.value || "Unspecified component";
    const subcomponentName =
      record.subcomponent ||
      record.fields.find((item) => item.label === "Subcomponent")?.value ||
      "Unspecified subcomponent";
    const budgetHead = record.fields.find((item) => item.label === "Budget head")?.value.trim() ?? "";
    const subcomponentKey = `${subcomponentName}\u0000${budgetHead}`;
    const component = components.get(componentName) ?? { total: 0, subcomponents: new Map() };
    const subcomponent = component.subcomponents.get(subcomponentKey) ?? {
      name: subcomponentName,
      total: 0,
      budgetHead,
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
    component.subcomponents.set(subcomponentKey, subcomponent);
    components.set(componentName, component);
  }

  return Array.from(components, ([name, component]) => ({
    name,
    total: component.total,
    block: componentSummaries.find((item) => item.name === name)?.block ?? 0,
    expenditure: componentSummaries.find((item) => item.name === name)?.expenditure ?? 0,
    subcomponents: Array.from(component.subcomponents.values(), (subcomponent) => ({
      name: subcomponent.name,
      total: subcomponent.total,
      budgetHeads: subcomponent.budgetHead ? [subcomponent.budgetHead] : [],
      activities: Array.from(subcomponent.activities.values()).sort((a, b) => a.name.localeCompare(b.name)),
    })).sort((a, b) => a.name.localeCompare(b.name) || a.budgetHeads.join().localeCompare(b.budgetHeads.join())),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export default function SchoolGrantsSearch() {
  const [records, setRecords] = useState<SnaGrantRecord[]>([]);
  const [grantSummary, setGrantSummary] = useState<SnaGrantSummary | null>(null);
  const [schoolSummaries, setSchoolSummaries] = useState<SnaGrantSchoolSummary[]>([]);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [selectedSchoolKey, setSelectedSchoolKey] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadRecords() {
      try {
        const response = await fetch("/api/sna-grants", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          records?: SnaGrantRecord[];
          summary?: SnaGrantSummary;
          schoolSummaries?: SnaGrantSchoolSummary[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(data.error || "Unable to load school grant data.");
        }
        setRecords(data.records ?? []);
        setGrantSummary(data.summary ?? null);
        setSchoolSummaries(data.schoolSummaries ?? []);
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
    const term = selectedSchoolKey ? "" : query.trim().toLocaleLowerCase();
    return schoolOptions
      .filter(
        (school) =>
          school.schoolName.toLocaleLowerCase().includes(term) ||
          school.agencyCode.toLocaleLowerCase().includes(term)
      );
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
      total: grantSummary?.allocation ?? records.reduce((sum, record) => sum + amountValue(record.amount), 0),
      block: grantSummary?.block ?? 0,
      expenditure: grantSummary?.expenditure ?? 0,
      remaining: grantSummary?.remaining ?? 0,
      schoolCount: new Set(records.map(schoolKey)).size,
      activityCount: new Set(records.map((record) => record.grantName)).size,
      allocationCount: records.length,
      components: groupByGrantHierarchy(records, grantSummary?.components),
    };
  }, [grantSummary, records]);

  function chooseSchool(key: string) {
    const school = schoolOptions.find((option) => option.key === key);
    if (!school) return;
    setQuery(school.schoolName);
    setSelectedSchoolKey(key);
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
  }

  return (
    <section className="sna-grants-page-enter mx-auto w-full max-w-7xl px-3 py-3 sm:px-5 sm:py-4">
      <header className="mb-4 text-center sm:mb-5">
        <h1 className="bg-gradient-to-r from-orange-600 via-amber-500 to-red-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-orange-300 dark:via-amber-200 dark:to-rose-300 sm:text-4xl">
          School Grants 2026-27
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Search Kotputli block grant records by school name or agency code.
        </p>
      </header>

      <section className="sna-grants-dashboard mb-4 overflow-hidden rounded-2xl border border-orange-200/90 bg-gradient-to-br from-orange-50 via-white to-amber-50 shadow-sm transition-shadow duration-300 hover:shadow-lg dark:border-orange-900/70 dark:from-orange-950/60 dark:via-slate-950 dark:to-amber-950/60 sm:mb-5">
        <details className="sna-grants-disclosure">
          <summary className="sna-grants-dashboard-summary grid list-none cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3 text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500 [&::-webkit-details-marker]:hidden dark:text-slate-100 sm:px-5">
            <div className="min-w-0">
              <h2 className="text-lg font-bold">Kotputli block grant summary</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {loading
                  ? "Loading school and grant counts..."
                  : error
                    ? "Grant counts unavailable."
                    : `${blockSummary.schoolCount} schools · ${blockSummary.activityCount} activities · ${blockSummary.allocationCount} grant allocations`}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total allocation</p>
              <p className="whitespace-nowrap text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 sm:text-lg">
                {loading ? "Loading..." : error ? "Unavailable" : formatCurrency(blockSummary.total)}
              </p>
            </div>
            <ExpandIndicator />
          </summary>
          <div className="sna-grants-dashboard-content border-t border-orange-200/70 px-3 pb-3 pt-3 dark:border-orange-900/60 sm:px-5 sm:pb-4">
          <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            SPARSH 2026-27 totals
          </p>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Component remaining amount is allocation minus block amount and expenditure.
          </p>
          <dl className="mb-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
            {[
              { label: "Allocation", value: blockSummary.total, tone: "border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" },
              { label: "Block amount", value: blockSummary.block, tone: "border-sky-200 bg-sky-50/80 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200" },
              { label: "Expenditure", value: blockSummary.expenditure, tone: "border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" },
              { label: "Remaining amount", value: blockSummary.remaining, tone: "border-violet-200 bg-violet-50/80 text-violet-800 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-200" },
            ].map(({ label, value, tone }) => (
              <div key={label} className={`sna-grants-metric-card min-w-0 rounded-lg border px-2.5 py-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:px-3 sm:py-2.5 ${tone}`}>
                <dt className="text-xs font-semibold">{label}</dt>
                <dd className="mt-0.5 break-words text-sm font-extrabold tabular-nums sm:text-base">
                  {formatCurrency(Number(value))}
                </dd>
              </div>
            ))}
          </dl>
          {blockSummary.components.length ? (
            <div>
              <h3 className="mb-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">Component-wise figures</h3>
              <div className="space-y-1">
                {blockSummary.components.map((component) => (
                  <details
                    key={component.name}
                    className="sna-grants-disclosure rounded-xl border border-orange-200 bg-white/80 dark:border-orange-900/70 dark:bg-slate-900/70"
                  >
                    <summary className="sna-grants-component-summary grid list-none cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-3 py-2 text-slate-800 transition-all duration-200 ease-out hover:bg-orange-50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500 [&::-webkit-details-marker]:hidden dark:text-slate-100 dark:hover:bg-slate-800 sm:grid-cols-[minmax(180px,1fr)_minmax(0,2fr)_auto] sm:gap-x-4 sm:px-3.5">
                      <span className="min-w-0 break-words text-sm font-semibold">{component.name}</span>
                      <span className="col-span-2 grid grid-cols-2 gap-x-2 gap-y-1 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:grid-cols-4 sm:gap-x-3">
                        {[
                          { label: "Allocation", value: component.total, tone: "text-emerald-700 dark:text-emerald-300" },
                          { label: "Block amount", value: component.block, tone: "text-sky-700 dark:text-sky-300" },
                          { label: "Expenditure", value: component.expenditure, tone: "text-amber-700 dark:text-amber-300" },
                          { label: "Remaining amount", value: component.total - component.block - component.expenditure, tone: "text-violet-700 dark:text-violet-300" },
                        ].map(({ label, value, tone }) => (
                          <span key={label} className="sna-grants-component-metric min-w-0 rounded-md px-1.5 py-1 transition-colors duration-150 hover:bg-orange-100/80 dark:hover:bg-slate-700/80 sm:px-2">
                            <span className="block text-[9px] font-medium leading-3 text-slate-500 dark:text-slate-400 sm:text-[10px]">{label}</span>
                            <span className={`block break-words text-[11px] font-bold leading-4 tabular-nums sm:text-xs ${tone}`}>
                              {formatCurrency(Number(value))}
                            </span>
                          </span>
                        ))}
                      </span>
                      <span className="col-start-2 row-start-1 justify-self-end sm:col-start-3 sm:row-start-1"><ExpandIndicator /></span>
                    </summary>
                    <div className="space-y-2 border-t border-orange-100 px-3 py-2 dark:border-orange-900/60">
                      {component.subcomponents.map((subcomponent) => (
                        <section
                          key={`${subcomponent.name}-${subcomponent.budgetHeads.join("-")}`}
                          className="rounded-lg bg-orange-50/70 p-2.5 dark:bg-slate-800/70"
                        >
                          <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
                            <div className="min-w-0">
                              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Subcomponent</p>
                              <h3 className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
                                {subcomponent.name}
                              </h3>
                              <BudgetHeads heads={subcomponent.budgetHeads} />
                            </div>
                            <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {formatCurrency(subcomponent.total)}
                            </span>
                          </div>
                          <ul className="divide-y divide-slate-200/70 border-l-2 border-orange-200 pl-3 dark:divide-slate-700 dark:border-orange-800">
                            {subcomponent.activities.map((activity) => (
                              <li
                                key={activity.name}
                                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 py-1.5 first:pt-0 last:pb-0 text-sm text-slate-700 dark:text-slate-300"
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
          ref={searchInputRef}
          id="school-grant-search"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestionsOpen && suggestions.length > 0}
          aria-controls={suggestionsOpen && suggestions.length > 0 ? "school-grant-suggestions" : undefined}
          aria-activedescendant={activeSuggestion >= 0 ? `school-grant-option-${activeSuggestion}` : undefined}
          value={query}
          onFocus={() => {
            setSuggestionsOpen(true);
            setActiveSuggestion(-1);
          }}
          onClick={() => setSuggestionsOpen(true)}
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
          placeholder="Choose a school or search by name or agency code..."
          className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-4 pr-12 text-base text-slate-900 shadow-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-400/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          aria-label={suggestionsOpen ? "Close school list" : "Show all schools"}
          aria-expanded={suggestionsOpen && suggestions.length > 0}
          aria-controls={suggestionsOpen && suggestions.length > 0 ? "school-grant-suggestions" : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setSuggestionsOpen((open) => !open);
            setActiveSuggestion(-1);
            searchInputRef.current?.focus();
          }}
          className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-orange-700 transition-colors hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-orange-300 dark:hover:bg-slate-800"
        >
          <svg
            aria-hidden="true"
            className={`size-5 transition-transform duration-200 ${suggestionsOpen ? "rotate-180" : ""}`}
            viewBox="0 0 20 20"
            fill="none"
          >
            <path
              d="m5 7.5 5 5 5-5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {suggestionsOpen && suggestions.length ? (
          <div className="sna-grants-suggestions-panel relative z-20 mt-2 w-full overflow-hidden rounded-xl border border-orange-200 bg-white shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/30">
            <div className="flex items-center justify-between gap-2 border-b border-orange-100 bg-gradient-to-r from-orange-50 to-white px-3 py-2 dark:border-slate-800 dark:from-orange-950/40 dark:to-slate-900">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <svg
                  aria-hidden="true"
                  className="size-4 shrink-0 text-orange-600 dark:text-orange-300"
                  viewBox="0 0 20 20"
                  fill="none"
                >
                  <path
                    d="m3 8 7-4 7 4M5 9v7h10V9M8 16v-4h4v4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="truncate">Choose a school</span>
              </span>
              <span className="shrink-0 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-800 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-200">
                {suggestions.length === schoolOptions.length
                  ? `${suggestions.length} schools`
                  : `${suggestions.length} matches`}
              </span>
            </div>
            <ul
              id="school-grant-suggestions"
              role="listbox"
              className="max-h-[42vh] overscroll-contain overflow-y-auto p-1.5 sm:max-h-80"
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
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] leading-5 transition-colors sm:px-3 sm:text-sm ${
                      activeSuggestion === index
                        ? "bg-orange-100 text-orange-950 dark:bg-orange-950/70 dark:text-orange-100"
                        : "text-slate-800 hover:bg-orange-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="min-w-0 break-words font-medium">{school.schoolName}</span>
                    {school.agencyCode ? (
                      <span className="max-w-[38%] shrink-0 truncate rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {school.agencyCode}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Source:{" "}
        <a
          href="https://docs.google.com/spreadsheets/d/1YtvoYQy1VnDUxOqUMiD-CfrQ2ecqHxSlTtsaplTTYz4/edit"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-orange-700 underline underline-offset-2 dark:text-orange-300"
        >
          SPARSH 2026-27 spreadsheet
        </a>
        {" · "}Data is cached until refreshed by an admin.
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
        <div className="sna-grants-results-enter mt-4 space-y-4">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200" aria-live="polite">
            {schoolGroups.length} school{schoolGroups.length === 1 ? "" : "s"} found ·{" "}
            {matchingRecordCount} grant record{matchingRecordCount === 1 ? "" : "s"}
          </p>
          {schoolGroups.map((schoolRecords) => {
            const first = schoolRecords[0];
            const agencyName = first.fields.find((item) => item.label === "Agency name as per SNA")?.value;
            const schoolTotal = schoolRecords.reduce((sum, record) => sum + amountValue(record.amount), 0);
            const schoolSummary = schoolSummaries.find(
              (item) => item.schoolName === first.schoolName && item.agencyCode === first.agencyCode
            );
            const components = groupByGrantHierarchy(schoolRecords, schoolSummary?.components);
            return (
              <article
                key={`${first.schoolName}-${first.agencyCode}`}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:border-orange-200 hover:shadow-md motion-reduce:transition-none dark:border-slate-800 dark:bg-slate-950 dark:hover:border-orange-900"
              >
                <header className="border-b border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {first.schoolName}
                  </h2>
                  {agencyName ? (
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                      <span className="font-medium">Agency name as per SNA SPARSH:</span> {agencyName}
                    </p>
                  ) : null}
                  {first.agencyCode ? (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Agency code: {first.agencyCode}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {schoolRecords.length} grant allocation{schoolRecords.length === 1 ? "" : "s"}
                    </span>
                    <span className="tabular-nums text-emerald-700 dark:text-emerald-300">
                      <span className="font-medium">Allocation:</span> {formatCurrency(schoolTotal)}
                    </span>
                    <span className="tabular-nums text-amber-700 dark:text-amber-300">
                      <span className="font-medium">Expenditure:</span> {formatCurrency(schoolSummary?.expenditure ?? 0)}
                    </span>
                  </div>
                </header>
                <div className="space-y-3 p-3 sm:p-4">
                  {components.map((component) => (
                    <section
                      key={component.name}
                      className="overflow-hidden rounded-xl border border-slate-200 transition-colors duration-200 hover:border-orange-200 dark:border-slate-800 dark:hover:border-orange-900"
                    >
                      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-orange-50 px-4 py-2.5 dark:bg-orange-950/40">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Component</p>
                          <h3 className="break-words font-semibold text-slate-900 dark:text-slate-100">{component.name}</h3>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
                          <span className="text-emerald-700 dark:text-emerald-300">
                            <span className="font-medium">Alloc.</span> {formatCurrency(component.total)}
                          </span>
                          <span className="text-amber-700 dark:text-amber-300">
                            <span className="font-medium">Exp.</span> {formatCurrency(component.expenditure)}
                          </span>
                        </div>
                      </header>
                      <div className="space-y-2 p-2.5 sm:p-3">
                        {component.subcomponents.map((subcomponent) => (
                          <section
                            key={`${subcomponent.name}-${subcomponent.budgetHeads.join("-")}`}
                            className="rounded-lg border border-slate-200 dark:border-slate-800"
                          >
                            <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                              <div className="min-w-0">
                                <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Subcomponent</p>
                                <h4 className="break-words text-sm font-semibold text-slate-800 dark:text-slate-200">
                                  {subcomponent.name}
                                </h4>
                                <BudgetHeads heads={subcomponent.budgetHeads} />
                              </div>
                              <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                {formatCurrency(subcomponent.total)}
                              </span>
                            </header>
                            <div className="space-y-2 p-3">
                              {subcomponent.activities.map((activity) => (
                                <details
                                  key={activity.name}
                                  className="sna-grants-disclosure rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                                >
                                  <summary className="grid list-none cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 text-sm text-slate-900 transition-colors hover:text-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-100 dark:hover:text-orange-300 [&::-webkit-details-marker]:hidden">
                                    <span className="min-w-0 break-words font-medium">{activity.name}</span>
                                    <span className="whitespace-nowrap text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                                      {formatCurrency(activity.total)}
                                    </span>
                                    <ExpandIndicator />
                                  </summary>
                                  <div className="space-y-4 pt-3">
                                    {activity.records.map((record) => {
                                      const detailFields = record.fields.filter(
                                        (item) =>
                                          ![
                                            "School name in SPARSH",
                                            "Agency name as per SNA",
                                            "Component",
                                            "Subcomponent",
                                            "Budget head",
                                            "Grant amount",
                                          ].includes(item.label)
                                      );
                                      return (
                                        <div
                                          key={record.id}
                                          className="border-t border-slate-100 pt-3 first:border-0 first:pt-0 dark:border-slate-800"
                                        >
                                          {detailFields.length ? (
                                            <dl className="grid grid-cols-3 gap-x-2">
                                              {detailFields.map((item, index) => (
                                                <div key={`${item.label}-${index}`} className="min-w-0">
                                                  <dt className="text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-400 sm:text-xs">
                                                    {item.label}
                                                  </dt>
                                                  <dd className="break-words text-xs text-slate-800 dark:text-slate-200">
                                                    {formatFieldValue(item.label, item.value)}
                                                  </dd>
                                                </div>
                                              ))}
                                            </dl>
                                          ) : null}

                                          <div className="mt-3 flex w-full min-w-0 gap-2">
                                            {record.sanctionUrl ? (
                                              <a
                                                href={record.sanctionUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                aria-label="Download sanction"
                                                className="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-orange-600 px-2 py-2 text-[10px] font-semibold text-white hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400 sm:px-3 sm:text-xs"
                                              >
                                                <DownloadIcon />
                                                <span className="truncate sm:hidden">Sanction</span>
                                                <span className="hidden truncate sm:inline">Download sanction</span>
                                              </a>
                                            ) : null}
                                            {record.guidelinesUrl ? (
                                              <a
                                                href={record.guidelinesUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                aria-label="Download guideline"
                                                className="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-lg border border-sky-600 px-2 py-2 text-[10px] font-semibold text-sky-800 hover:bg-sky-50 dark:border-sky-400 dark:text-sky-200 dark:hover:bg-sky-950/50 sm:px-3 sm:text-xs"
                                              >
                                                <DownloadIcon />
                                                <span className="truncate sm:hidden">Guideline</span>
                                                <span className="hidden truncate sm:inline">Download guideline</span>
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
