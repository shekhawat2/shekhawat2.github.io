"use client";

import { useEffect, useMemo, useState } from "react";

type Commission = "fifth" | "sixth" | "seventh";

type FifthScale = {
  range: string;
  revisedRange: string;
  entries: Array<{
    revisedPay: number;
  }>;
};

type SixthScale = {
  existingScale?: string;
  range: string;
  revisedRange: string;
  gradePay?: string;
  entries: Array<{
    basicPay: number;
    revisedPay: number;
    gradePay: number;
    totalPay: number;
  }>;
};

type SeventhFixationData = {
  payScales: Array<{
    gradePayMappings: Array<{
      gradePay: number;
      level: string;
    }>;
  }>;
  payMatrix: Record<string, { steps: number[] }>;
  fitmentFactor: number;
};

type PayState = {
  commission: Commission;
  basic: number;
  gradePay?: number;
  total?: number;
  level?: string;
};

type TimelineEntry = {
  date: string;
  event: string;
  commission: string;
  basic: number;
  gradePay?: number;
  total?: number;
  level?: string;
};

type CalculationOutput = {
  finalState: PayState;
  timeline: TimelineEntry[];
  transitionDate?: Date;
  transitionText?: string;
};

type SixthFixationCandidate = {
  tableNo: string;
  existingScale?: string;
  range: string;
  gradePay: number;
};

const FIFTH_START = new Date(1996, 8, 1);
const SIXTH_START = new Date(2006, 0, 1);
const SEVENTH_START = new Date(2016, 0, 1);

let fifthTablesCache: Record<string, FifthScale> | null = null;
let sixthTablesCache: Record<string, SixthScale> | null = null;
let seventhDataCache: SeventhFixationData | null = null;

function parseInputDate(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;

  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }

  return dt;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function nextAnniversaryDate(joiningDate: Date, currentDate: Date): Date {
  const anniversary = new Date(
    currentDate.getFullYear(),
    joiningDate.getMonth(),
    joiningDate.getDate()
  );

  if (anniversary <= currentDate) {
    anniversary.setFullYear(anniversary.getFullYear() + 1);
  }

  return anniversary;
}

function nextJulyIncrementDate(currentDate: Date): Date {
  const year = currentDate.getFullYear();
  const july = new Date(year, 6, 1);
  if (july <= currentDate) {
    return new Date(year + 1, 6, 1);
  }
  return july;
}

function getJulyIncrementEligibilityDate(entryDate: Date): Date {
  const firstJuly = new Date(entryDate.getFullYear(), 6, 1);
  const monthsBeforeFirstJuly =
    (firstJuly.getFullYear() - entryDate.getFullYear()) * 12 +
    (firstJuly.getMonth() - entryDate.getMonth()) -
    (firstJuly.getDate() < entryDate.getDate() ? 1 : 0);

  if (monthsBeforeFirstJuly >= 6) {
    return firstJuly;
  }

  return new Date(entryDate.getFullYear() + 1, 6, 1);
}

function resolveStartingCommission(joiningDate: Date): Commission {
  if (joiningDate < SIXTH_START) return "fifth";
  if (joiningDate < SEVENTH_START) return "sixth";
  return "seventh";
}

function getNextCommissionDate(commission: Commission): Date | null {
  if (commission === "fifth") return SIXTH_START;
  if (commission === "sixth") return SEVENTH_START;
  return null;
}

function getNextFifthBasic(sortedBasics: number[], currentBasic: number): number {
  const idx = sortedBasics.findIndex((v) => v === currentBasic);
  if (idx === -1) {
    return sortedBasics[0];
  }
  if (idx >= sortedBasics.length - 1) {
    return sortedBasics[idx];
  }
  return sortedBasics[idx + 1];
}

function applySixthIncrement(basic: number, gradePay: number): number {
  const incrementRaw = (basic + gradePay) * 0.03;
  const rounded = Math.round(incrementRaw / 10) * 10;
  return basic + rounded;
}

function getLevelNumber(level: string): number {
  return Number(level.replace("L-", ""));
}

function resolveLevelFromGradePay(data: SeventhFixationData, gradePay: number): string | null {
  const levels: string[] = [];

  for (const scale of data.payScales) {
    for (const mapping of scale.gradePayMappings) {
      if (mapping.gradePay === gradePay) {
        levels.push(mapping.level);
      }
    }
  }

  if (!levels.length) return null;

  return levels.sort((a, b) => getLevelNumber(a) - getLevelNumber(b))[0] ?? null;
}

function getFifthToSixthCandidates(
  fifthScaleNo: string,
  fifthTables: Record<string, FifthScale>,
  sixthTables: Record<string, SixthScale>
): SixthFixationCandidate[] {
  const fifthScale = fifthTables[fifthScaleNo];
  const fifthRange = fifthScale?.revisedRange;
  const allTableNos = Object.keys(sixthTables).sort((a, b) => Number(a) - Number(b));

  const exactCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return table?.existingScale === fifthScaleNo && (!fifthRange || table.range === fifthRange);
  });

  const rangeCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return Boolean(fifthRange) && table?.range === fifthRange;
  });

  const scaleCandidates = allTableNos.filter((tableNo) => {
    const table = sixthTables[tableNo];
    return table?.existingScale === fifthScaleNo;
  });

  const rankedCandidates =
    exactCandidates.length > 0
      ? exactCandidates
      : rangeCandidates.length > 0
        ? rangeCandidates
        : scaleCandidates.length > 0
          ? scaleCandidates
          : [];

  return rankedCandidates.map((tableNo) => ({
    tableNo,
    existingScale: sixthTables[tableNo]?.existingScale,
    range: sixthTables[tableNo]?.range ?? "",
    gradePay: Number(sixthTables[tableNo]?.gradePay ?? 0),
  }));
}

function applyFifthToSixthFixation(
  fifthBasic: number,
  fifthScaleNo: string,
  fifthTables: Record<string, FifthScale>,
  sixthTables: Record<string, SixthScale>,
  preferredTableNo?: string
): {
  basic: number;
  gradePay: number;
  total: number;
  tableNo: string;
  selectionMode: "manual-table" | "auto-lowest-gp" | "fallback-first-table";
  candidateCount: number;
} | null {
  const candidates = getFifthToSixthCandidates(fifthScaleNo, fifthTables, sixthTables);
  const allTableNos = Object.keys(sixthTables).sort((a, b) => Number(a) - Number(b));
  const fallbackTableNo = allTableNos[0];
  const candidateTableNos = candidates.map((item) => item.tableNo);

  const hasManualTable = Boolean(preferredTableNo) && candidateTableNos.includes(preferredTableNo ?? "");
  const selectedTableNo = hasManualTable
    ? (preferredTableNo as string)
    : candidates
        .slice()
        .sort((a, b) => (a.gradePay - b.gradePay) || (Number(a.tableNo) - Number(b.tableNo)))[0]
        ?.tableNo ?? fallbackTableNo;

  const selected = sixthTables[selectedTableNo];

  if (!selected?.entries?.length) return null;

  const sorted = [...selected.entries].sort((a, b) => a.basicPay - b.basicPay);
  const matched = sorted
    .filter((row) => row.basicPay <= fifthBasic)
    .at(-1) ?? sorted[0];

  return {
    basic: matched.revisedPay,
    gradePay: matched.gradePay,
    total: matched.totalPay,
    tableNo: selectedTableNo,
    selectionMode:
      hasManualTable
        ? "manual-table"
        : candidates.length > 0
          ? "auto-lowest-gp"
          : "fallback-first-table",
    candidateCount: candidates.length,
  };
}

function applySixthToSeventhFixation(
  sixthBasic: number,
  sixthGradePay: number,
  seventhData: SeventhFixationData
): { basic: number; level: string; total: number } | null {
  const level = resolveLevelFromGradePay(seventhData, sixthGradePay);
  if (!level) return null;

  const steps = seventhData.payMatrix[level]?.steps;
  if (!steps?.length) return null;

  const multiplied = Math.round((sixthBasic + sixthGradePay) * seventhData.fitmentFactor);
  const matrixCell = steps.find((step) => step >= multiplied) ?? steps[steps.length - 1];

  return {
    basic: matrixCell,
    level,
    total: matrixCell,
  };
}

async function loadAllData() {
  if (fifthTablesCache && sixthTablesCache && seventhDataCache) {
    return {
      fifthTables: fifthTablesCache,
      sixthTables: sixthTablesCache,
      seventhData: seventhDataCache,
    };
  }

  const [fifthRes, sixthRes, seventhRes] = await Promise.all([
    fetch("/files/rules/pay-scale-rules/fifth/fixation-tables.json"),
    fetch("/files/rules/pay-scale-rules/sixth/fixation-tables.json"),
    fetch("/files/rules/pay-scale-rules/seventh/fixation-tables.json"),
  ]);

  const [fifthTables, sixthTables, seventhData] = await Promise.all([
    fifthRes.json() as Promise<Record<string, FifthScale>>,
    sixthRes.json() as Promise<Record<string, SixthScale>>,
    seventhRes.json() as Promise<SeventhFixationData>,
  ]);

  fifthTablesCache = fifthTables;
  sixthTablesCache = sixthTables;
  seventhDataCache = seventhData;

  return { fifthTables, sixthTables, seventhData };
}

export default function PayFixationIncrementCalculatorPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fifthTables, setFifthTables] = useState<Record<string, FifthScale>>({});
  const [sixthTables, setSixthTables] = useState<Record<string, SixthScale>>({});
  const [seventhData, setSeventhData] = useState<SeventhFixationData | null>(null);

  const [joiningDate, setJoiningDate] = useState("2005-07-15");

  const [fifthScaleNo, setFifthScaleNo] = useState("1");
  const [fifthBasic, setFifthBasic] = useState("2550");
  const [sixthTableOverride, setSixthTableOverride] = useState("");

  const [sixthBasic, setSixthBasic] = useState("4750");
  const [sixthGradePay, setSixthGradePay] = useState("1300");

  useEffect(() => {
    loadAllData()
      .then(({ fifthTables: f, sixthTables: s, seventhData: sv }) => {
        setFifthTables(f);
        setSixthTables(s);
        setSeventhData(sv);

        const fifthKeys = Object.keys(f).sort((a, b) => Number(a) - Number(b));
        if (fifthKeys.length) {
          setFifthScaleNo((prev) => (f[prev] ? prev : fifthKeys[0]));
        }
      })
      .catch(() => {
        setLoadError("Failed to load pay fixation tables.");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const fifthScaleOptions = useMemo(
    () => Object.keys(fifthTables).sort((a, b) => Number(a) - Number(b)),
    [fifthTables]
  );

  const fifthBasics = useMemo(() => {
    const table = fifthTables[fifthScaleNo];
    if (!table?.entries?.length) return [] as number[];
    const basics = Array.from(new Set(table.entries.map((row) => row.revisedPay)));
    return basics.sort((a, b) => a - b);
  }, [fifthScaleNo, fifthTables]);

  const fifthToSixthCandidates = useMemo(() => {
    if (!Object.keys(fifthTables).length || !Object.keys(sixthTables).length) {
      return [] as SixthFixationCandidate[];
    }
    return getFifthToSixthCandidates(fifthScaleNo, fifthTables, sixthTables);
  }, [fifthScaleNo, fifthTables, sixthTables]);

  useEffect(() => {
    if (!sixthTableOverride) return;
    const valid = fifthToSixthCandidates.some((item) => item.tableNo === sixthTableOverride);
    if (!valid) {
      setSixthTableOverride("");
    }
  }, [fifthToSixthCandidates, sixthTableOverride]);

  const startCommission = useMemo(() => {
    const dt = parseInputDate(joiningDate);
    if (!dt) return null;
    return resolveStartingCommission(dt);
  }, [joiningDate]);

  const nextCommissionDate = useMemo(() => {
    if (!startCommission) return null;
    return getNextCommissionDate(startCommission);
  }, [startCommission]);

  const calculation = useMemo(() => {
    if (loading || loadError || !seventhData) {
      return { error: loadError, result: null as CalculationOutput | null };
    }

    const join = parseInputDate(joiningDate);
    if (!join) {
      return {
        error: "Please enter a valid joining date.",
        result: null as CalculationOutput | null,
      };
    }

    if (join < FIFTH_START) {
      return {
        error: "This tool currently supports joining date from 01-09-1996 onward.",
        result: null as CalculationOutput | null,
      };
    }

    const commission = resolveStartingCommission(join);
    const transitionDate = getNextCommissionDate(commission);

    let state: PayState;

    if (commission === "fifth") {
      const basic = Number(fifthBasic);
      if (!Number.isFinite(basic) || basic <= 0 || !fifthBasics.includes(basic)) {
        return {
          error: "Select a valid Fifth CPC basic pay.",
          result: null as CalculationOutput | null,
        };
      }
      state = { commission: "fifth", basic };
    } else if (commission === "sixth") {
      const basic = Number(sixthBasic);
      const gp = Number(sixthGradePay);
      if (!Number.isFinite(basic) || basic <= 0 || !Number.isFinite(gp) || gp <= 0) {
        return {
          error: "Enter valid Sixth CPC basic and grade pay.",
          result: null as CalculationOutput | null,
        };
      }
      state = { commission: "sixth", basic, gradePay: gp, total: basic + gp };
    } else {
      const seventhState: PayState = {
        commission: "seventh",
        basic: 0,
      };
      const seventhTimeline: TimelineEntry[] = [
        {
          date: formatDate(join),
          event: "Starting point",
          commission: "SEVENTH",
          basic: 0,
        },
      ];

      return {
        error: null,
        result: {
          finalState: seventhState,
          timeline: seventhTimeline,
          transitionText: "No next pay commission is configured after Seventh CPC.",
        },
      };
    }

    const timeline: TimelineEntry[] = [
      {
        date: formatDate(join),
        event: "Starting pay",
        commission: commission.toUpperCase(),
        basic: state.basic,
        gradePay: state.gradePay,
        total: state.total,
        level: state.level,
      },
    ];

    if (!transitionDate) {
      return {
        error: null,
        result: {
          finalState: state,
          timeline,
          transitionText: "No next pay commission transition is configured.",
        },
      };
    }

    let cursor = new Date(join.getFullYear(), join.getMonth(), join.getDate());

    if (commission === "fifth") {
      while (cursor < transitionDate) {
        const inc = nextAnniversaryDate(join, cursor);
        if (inc >= transitionDate) break;

        cursor = inc;
        state = {
          commission: "fifth",
          basic: getNextFifthBasic(fifthBasics, state.basic),
        };

        timeline.push({
          date: formatDate(cursor),
          event: "Annual increment",
          commission: "FIFTH",
          basic: state.basic,
        });
      }

      if (isSameDay(transitionDate, SIXTH_START)) {
        const fixed = applyFifthToSixthFixation(
          state.basic,
          fifthScaleNo,
          fifthTables,
          sixthTables,
          sixthTableOverride || undefined
        );
        if (!fixed) {
          return {
            error: "Automatic Fifth to Sixth fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "sixth",
          basic: fixed.basic,
          gradePay: fixed.gradePay,
          total: fixed.total,
        };

        timeline.push({
          date: formatDate(transitionDate),
          event:
            fixed.selectionMode === "manual-table"
              ? `Automatic fixation to Sixth CPC (Table ${fixed.tableNo}, chosen from rules options)`
              : fixed.selectionMode === "auto-lowest-gp" && fixed.candidateCount > 1
                ? `Automatic fixation to Sixth CPC (Table ${fixed.tableNo}, auto-picked from ${fixed.candidateCount} valid tables)`
                : `Automatic fixation to Sixth CPC (Table ${fixed.tableNo})`,
          commission: "SIXTH",
          basic: state.basic,
          gradePay: state.gradePay,
          total: state.total,
        });

        return {
          error: null,
          result: {
            finalState: state,
            timeline,
            transitionDate,
            transitionText: "Calculated from joining date up to Sixth CPC transition with automatic fixation.",
          },
        };
      }
    }

    if (commission === "sixth") {
      const firstEligible = getJulyIncrementEligibilityDate(join);
      let firstDone = false;

      while (cursor < transitionDate) {
        const incDate = firstDone
          ? nextJulyIncrementDate(cursor)
          : firstEligible > cursor
            ? firstEligible
            : nextJulyIncrementDate(cursor);

        if (incDate >= transitionDate) break;

        cursor = incDate;
        const gp = state.gradePay ?? 0;
        const nextBasic = applySixthIncrement(state.basic, gp);
        state = {
          commission: "sixth",
          basic: nextBasic,
          gradePay: gp,
          total: nextBasic + gp,
        };

        firstDone = true;

        timeline.push({
          date: formatDate(cursor),
          event: "Annual increment (3%)",
          commission: "SIXTH",
          basic: state.basic,
          gradePay: state.gradePay,
          total: state.total,
        });
      }

      if (isSameDay(transitionDate, SEVENTH_START)) {
        const fixed = applySixthToSeventhFixation(state.basic, state.gradePay ?? 0, seventhData);
        if (!fixed) {
          return {
            error: "Automatic Sixth to Seventh fixation failed.",
            result: null as CalculationOutput | null,
          };
        }

        state = {
          commission: "seventh",
          basic: fixed.basic,
          level: fixed.level,
          total: fixed.total,
        };

        timeline.push({
          date: formatDate(transitionDate),
          event: `Automatic fixation to Seventh CPC (${fixed.level})`,
          commission: "SEVENTH",
          basic: state.basic,
          total: state.total,
          level: state.level,
        });

        return {
          error: null,
          result: {
            finalState: state,
            timeline,
            transitionDate,
            transitionText: "Calculated from joining date up to Seventh CPC transition with automatic fixation.",
          },
        };
      }
    }

    return {
      error: null,
      result: {
        finalState: state,
        timeline,
        transitionDate,
      },
    };
  }, [
    fifthBasic,
    fifthBasics,
    fifthScaleNo,
    fifthTables,
    joiningDate,
    loadError,
    loading,
    seventhData,
    sixthBasic,
    sixthGradePay,
    sixthTableOverride,
    sixthTables,
  ]);

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-5xl mx-auto">
      <div className="space-y-6">
        <div>
          <h1>Automatic Pay Fixation to Next Commission</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Enter joining date. The tool auto-detects initial commission, applies increments till next commission, and performs fixation automatically.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-5 shadow-md text-sm sm:text-base text-blue-900 dark:text-blue-100">
          Initial commission is automatic:
          <ul className="list-disc pl-5 mt-2">
            <li>Before 01-01-2006: Fifth CPC</li>
            <li>01-01-2006 to 31-12-2015: Sixth CPC</li>
            <li>From 01-01-2016: Seventh CPC</li>
          </ul>
        </div>

        <section className="not-prose rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 sm:p-6 space-y-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Input</h2>

          <div>
            <label htmlFor="joining-date" className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Joining Date
            </label>
            <input
              id="joining-date"
              type="date"
              value={joiningDate}
              onChange={(e) => setJoiningDate(e.target.value)}
              className="mt-1 w-full sm:w-72 rounded-lg border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
            />
          </div>

          {startCommission && (
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 p-3 text-sm text-gray-700 dark:text-gray-300">
              Auto-selected initial commission: <strong>{startCommission.toUpperCase()}</strong>
              {nextCommissionDate ? ` | Next transition date: ${formatDate(nextCommissionDate)}` : " | No next commission configured"}
            </div>
          )}

          {startCommission === "fifth" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-indigo-50 dark:bg-indigo-950 border border-indigo-200 dark:border-indigo-800">
              <div>
                <label htmlFor="fifth-scale" className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  Fifth CPC Scale No.
                </label>
                <select
                  id="fifth-scale"
                  value={fifthScaleNo}
                  onChange={(e) => setFifthScaleNo(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {fifthScaleOptions.map((scaleNo) => (
                    <option key={scaleNo} value={scaleNo}>
                      Scale {scaleNo} ({fifthTables[scaleNo]?.revisedRange})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="fifth-basic" className="text-sm font-semibold text-indigo-900 dark:text-indigo-200">
                  Starting Fifth Basic Pay
                </label>
                <select
                  id="fifth-basic"
                  value={fifthBasic}
                  onChange={(e) => setFifthBasic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                >
                  {fifthBasics.map((basic) => (
                    <option key={basic} value={basic}>
                      {formatCurrency(basic)}
                    </option>
                  ))}
                </select>
              </div>

              {fifthToSixthCandidates.length > 1 && (
                <div className="sm:col-span-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 p-3">
                  <p className="text-sm text-amber-900 dark:text-amber-200 font-semibold">
                    Multiple valid Sixth fixation tables found for this scale.
                  </p>
                  <p className="text-xs text-amber-900 dark:text-amber-200 mt-1">
                    In Education section entries, the same pre-revised scale can map to different Grade Pays based on post/cadre and senior/selection scale status. Select the table that matches your post on 01-01-2006.
                  </p>
                  <label htmlFor="sixth-table-override" className="mt-2 block text-sm font-semibold text-amber-900 dark:text-amber-200">
                    Sixth Fixation Table (Optional Override)
                  </label>
                  <select
                    id="sixth-table-override"
                    value={sixthTableOverride}
                    onChange={(e) => setSixthTableOverride(e.target.value)}
                    className="mt-1 w-full sm:w-[28rem] rounded-lg border-2 border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                  >
                    <option value="">Auto (lowest GP among valid tables)</option>
                    {fifthToSixthCandidates.map((item) => (
                      <option key={item.tableNo} value={item.tableNo}>
                        Table {item.tableNo} | Existing Scale {item.existingScale ?? "-"} | Range {item.range} | GP {item.gradePay}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {startCommission === "sixth" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800">
              <div>
                <label htmlFor="sixth-basic" className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Starting Sixth Basic (Pay Band)
                </label>
                <input
                  id="sixth-basic"
                  type="number"
                  min={0}
                  value={sixthBasic}
                  onChange={(e) => setSixthBasic(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-emerald-300 dark:border-emerald-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label htmlFor="sixth-gp" className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Starting Grade Pay
                </label>
                <input
                  id="sixth-gp"
                  type="number"
                  min={0}
                  value={sixthGradePay}
                  onChange={(e) => setSixthGradePay(e.target.value)}
                  className="mt-1 w-full rounded-lg border-2 border-emerald-300 dark:border-emerald-700 bg-white dark:bg-gray-800 px-3 py-2 text-gray-900 dark:text-gray-100"
                />
              </div>
            </div>
          )}
        </section>

        <section className="not-prose rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 sm:p-6 space-y-4">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Result</h2>

          {loading && <p className="text-gray-600 dark:text-gray-300">Loading fixation tables...</p>}

          {calculation.error && !loading && (
            <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950 p-3 text-red-800 dark:text-red-200 text-sm">
              {calculation.error}
            </div>
          )}

          {calculation.result && !calculation.error && (
            <div className="space-y-5">
              {calculation.result.transitionText && (
                <div className="rounded-lg border border-blue-300 bg-blue-50 dark:bg-blue-950 p-3 text-blue-800 dark:text-blue-200 text-sm">
                  {calculation.result.transitionText}
                </div>
              )}

              <div className="rounded-lg border border-green-300 bg-green-50 dark:bg-green-950 p-4">
                <p className="text-sm text-green-800 dark:text-green-200">
                  Final state
                  {calculation.result.transitionDate ? ` on ${formatDate(calculation.result.transitionDate)}` : ""}
                </p>
                <p className="text-2xl font-bold text-green-900 dark:text-green-100">
                  {calculation.result.finalState.total
                    ? formatCurrency(calculation.result.finalState.total)
                    : calculation.result.finalState.basic > 0
                      ? formatCurrency(calculation.result.finalState.basic)
                      : "Not applicable"}
                </p>
                <p className="text-sm text-green-800 dark:text-green-200">
                  Commission: {calculation.result.finalState.commission.toUpperCase()}
                  {calculation.result.finalState.level ? ` | Level: ${calculation.result.finalState.level}` : ""}
                  {calculation.result.finalState.gradePay ? ` | GP: ${formatCurrency(calculation.result.finalState.gradePay)}` : ""}
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                <table className="w-full min-w-[700px] border-collapse text-sm">
                  <thead className="bg-gray-100 dark:bg-gray-800">
                    <tr>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Date</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Event</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Commission</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Basic</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Grade Pay</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-left">Level</th>
                      <th className="border-b border-gray-200 dark:border-gray-700 px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculation.result.timeline.map((row, idx) => (
                      <tr key={`${row.date}-${row.event}-${idx}`} className="odd:bg-white even:bg-gray-50 dark:odd:bg-gray-900 dark:even:bg-gray-800/40">
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.date}</td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.event}</td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.commission}</td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">{formatCurrency(row.basic)}</td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">
                          {row.gradePay ? formatCurrency(row.gradePay) : "-"}
                        </td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2">{row.level ?? "-"}</td>
                        <td className="border-b border-gray-100 dark:border-gray-800 px-3 py-2 text-right">
                          {row.total ? formatCurrency(row.total) : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </article>
  );
}
