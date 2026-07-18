"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { formatCurrency } from "@/lib/format";

type PayFixationResult = {
  existingBasicPay: number;
  payScale: string;
  gradePay: number;
  multipliedPay: number;
  level: string;
  matrixPay: number;
  fitmentFactor: number;
};

type GradePayMapping = {
  gradePay: number;
  gradePayNo?: string;
  level: string;
};

type PayScaleConfig = {
  scale: string;
  name: string;
  gradePayMappings: GradePayMapping[];
};

type PayMatrixLevel = {
  pb?: string | null;
  scale?: string | null;
  steps: number[];
};

type FixationData = {
  payScales: PayScaleConfig[];
  payMatrix: Record<string, PayMatrixLevel>;
  fitmentFactor: number;
  metadata: {
    source: string;
    scheduleReference: string;
    ruleReference: string;
  };
};

// Module-level cache for fixation data
let fixationDataCache: FixationData | null = null;

async function loadFixationData() {
  if (fixationDataCache) {
    return fixationDataCache;
  }

  try {
    const response = await fetch('/files/rules/pay-scale-rules/seventh/fixation-tables.json');
    const data: FixationData = await response.json();
    fixationDataCache = data;
    return data;
  } catch (error) {
    console.error('Failed to load fixation data:', error);
    return null;
  }
}

function roundToNearestRupee(num: number): number {
  return Math.round(num);
}

function resolveLevelFromScaleAndGradePay(
  payScaleData: PayScaleConfig[] | null,
  payScale: string,
  gradePay: number
): string | null {
  if (!payScaleData) return null;
  const scaleConfig = payScaleData.find((item) => item.scale === payScale);
  if (!scaleConfig) return null;
  const mapping = scaleConfig.gradePayMappings.find((m) => m.gradePay === gradePay);
  return mapping?.level ?? null;
}

function calculateSeventhPayFixation(
  basicPay: number,
  payScale: string,
  gradePay: number,
  payScaleData: PayScaleConfig[] | null,
  payMatrix: Record<string, PayMatrixLevel> | null,
  fitmentFactor: number
): PayFixationResult {
  const multipliedPay = basicPay * fitmentFactor;
  const roundedPay = roundToNearestRupee(multipliedPay);
  const level = resolveLevelFromScaleAndGradePay(payScaleData, payScale, gradePay) ?? "N/A";
  const levelCells = payMatrix ? (payMatrix[level]?.steps ?? []) : [];
  const matrixPay = levelCells.find((cell) => cell >= roundedPay) ?? roundedPay;

  return {
    existingBasicPay: basicPay,
    payScale,
    gradePay,
    multipliedPay: roundedPay,
    level,
    matrixPay,
    fitmentFactor: fitmentFactor,
  };
}

const GP_MAP: Record<string, { gp: number; no: string }> = {
  'L-1': { gp: 1700, no: '2' },
  'L-2': { gp: 1750, no: '3' },
  'L-3': { gp: 1900, no: '4' },
  'L-4': { gp: 2000, no: '5' },
  'L-5': { gp: 2400, no: '9' },
  'L-6': { gp: 2400, no: '9A' },
  'L-7': { gp: 2400, no: '9B' },
  'L-8': { gp: 2800, no: '10' },
  'L-9': { gp: 2800, no: '10A' },
  'L-10': { gp: 3600, no: '11' },
  'L-11': { gp: 4200, no: '12' },
  'L-12': { gp: 4800, no: '14' },
  'L-13': { gp: 5400, no: '15' },
  'L-14': { gp: 5400, no: '15' },
  'L-15': { gp: 6000, no: '16' },
  'L-16': { gp: 6600, no: '17' },
  'L-17': { gp: 6800, no: '18' },
  'L-18': { gp: 7200, no: '19' },
  'L-19': { gp: 7600, no: '20' },
  'L-20': { gp: 8200, no: '21' },
  'L-21': { gp: 8700, no: '22' },
  'L-22': { gp: 8900, no: '23' },
  'L-23': { gp: 9500, no: '23A' },
  'L-24': { gp: 10000, no: '24' },
};

export default function SeventhPayCommissionCalculator() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    // Check initial theme
    const checkTheme = () => {
      const isDarkMode = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setIsDark(isDarkMode);
    };

    checkTheme();

    // Listen for theme changes
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => setIsDark(e.matches);
    mediaQuery.addEventListener("change", handleChange);

    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const [basicPay, setBasicPay] = useState("");
  const [payScale, setPayScale] = useState("");
  const [gradePay, setGradePay] = useState("");
  const [showFormula, setShowFormula] = useState(false);
  const [fixationData, setFixationData] = useState<FixationData | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [matrixTableVisible, setMatrixTableVisible] = useState(false);
  const matrixTableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadFixationData().then((data) => {
      setFixationData(data);
      setDataLoaded(true);
    });
  }, []);

  // Intersection Observer for lazy loading Pay Matrix table
  useEffect(() => {
    let observer: IntersectionObserver | null = null;

    const timer = setTimeout(() => {
      if (!matrixTableRef.current) {
        setMatrixTableVisible(true);
        return;
      }

      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setMatrixTableVisible(true);
            if (observer) observer.disconnect();
          }
        },
        { rootMargin: "100px" }
      );

      observer.observe(matrixTableRef.current);
    }, 50);

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, []);

  const scaleGradePayOptions = useMemo(() => {
    if (!fixationData) return [] as Array<{ scale: string; gradePay: number; label: string }>;
    const options: Array<{ scale: string; gradePay: number; label: string }> = [];

    for (const scaleConfig of fixationData.payScales) {
      for (const mapping of scaleConfig.gradePayMappings) {
        options.push({
          scale: scaleConfig.scale,
          gradePay: mapping.gradePay,
          label: `${scaleConfig.scale} (GP: ₹${mapping.gradePay}) ⇒ ${mapping.level}`
        });
      }
    }

    return options.sort((a, b) => {
      if (a.gradePay !== b.gradePay) return a.gradePay - b.gradePay;
      // Extract level number from label like "5200-20200 (GP: ₹2800) ⇒ L-9"
      const levelA = parseInt(a.label.match(/L-(\d+)/)?.[1] ?? "0");
      const levelB = parseInt(b.label.match(/L-(\d+)/)?.[1] ?? "0");
      return levelA - levelB;
    });
  }, [fixationData]);

  const calculation = useMemo(() => {
    if (!basicPay || !payScale || !gradePay || !fixationData) {
      return { error: null, result: null };
    }

    const basicPayNum = parseFloat(basicPay);
    const gradePayNum = parseFloat(gradePay);

    if (isNaN(basicPayNum) || basicPayNum <= 0) {
      return { error: "Please enter a valid basic pay amount.", result: null };
    }

    if (isNaN(gradePayNum) || gradePayNum <= 0) {
      return { error: "Please enter a valid grade pay amount.", result: null };
    }

    const resolvedLevel = resolveLevelFromScaleAndGradePay(fixationData.payScales, payScale, gradePayNum);
    if (!resolvedLevel) {
      return { error: "Selected pay scale and grade pay combination is not available in current mapping data.", result: null };
    }

    const result = calculateSeventhPayFixation(
      basicPayNum,
      payScale,
      gradePayNum,
      fixationData.payScales,
      fixationData.payMatrix,
      fixationData.fitmentFactor
    );

    return { error: null, result };
  }, [basicPay, payScale, gradePay, fixationData]);

  const matrixLevels = useMemo(() => {
    if (!fixationData) return [] as Array<{ level: string; pb?: string | null; scale?: string | null; steps: number[] }>;
    return Object.entries(fixationData.payMatrix)
      .sort(([levelA], [levelB]) => parseInt(levelA.replace('L-', '')) - parseInt(levelB.replace('L-', '')))
      .map(([level, lvlObj]) => ({ level, pb: lvlObj.pb ?? null, scale: lvlObj.scale ?? null, steps: lvlObj.steps ?? [] }));
  }, [fixationData]);

  const pbGroups = useMemo(() => {
    const groups: Array<{ pb: string | null; count: number }> = [];
    let current: { pb: string | null; count: number } | null = null;
    for (const l of matrixLevels) {
      if (!current || current.pb !== l.pb) {
        current = { pb: l.pb ?? null, count: 1 };
        groups.push(current);
      } else {
        current.count += 1;
      }
    }
    return groups;
  }, [matrixLevels]);

  const scaleGroups = useMemo(() => {
    const groups: Array<{ scale: string | null; count: number }> = [];
    let current: { scale: string | null; count: number } | null = null;
    for (const l of matrixLevels) {
      if (!current || current.scale !== l.scale) {
        current = { scale: l.scale ?? null, count: 1 };
        groups.push(current);
      } else {
        current.count += 1;
      }
    }
    return groups;
  }, [matrixLevels]);

  const tableHeaderBg = isDark ? "#2e1062" : "#d8b4fe"; // violet-950 for dark, purple-300 for light
  const tableHeaderText = isDark ? "#ffffff" : "#1f2937"; // white for dark, gray-800 for light

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-4xl mx-auto">
      <div className="space-y-6">
        <div>
          <h1>Seventh Pay Commission Pay Fixation Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate your pay fixation under the Seventh Pay Commission (Pay Matrix System) for Rajasthan government employees. Enter your existing basic pay, pay scale, and grade pay as on 01.01.2016.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-5 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ This calculator is based on the {" "}
            <a href="/files/rules/pay-scale-rules/seventh/F-RULES-7063-30102017.pdf" className="font-bold underline">
              Rajasthan Civil Services (Revised Pay) Rules, 2017
            </a>
            {" "} - Notification No. F. 15(1)FD/Rules/2017 dated 30th October, 2017
          </p>
        </div>

        <div className="not-prose space-y-4">
          <h3 className="text-xl font-bold mb-4 text-gray-900 dark:text-gray-50">Pay Details as on 01.01.2016</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="pay-scale-grade" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Pay Scale & Grade Pay <span className="text-red-500">*</span>
              </label>
              <select
                id="pay-scale-grade"
                value={payScale && gradePay ? `${payScale}|${gradePay}` : ""}
                onChange={(e) => {
                  const [scale, grade] = e.target.value.split("|");
                  setPayScale(scale);
                  setGradePay(grade);
                }}
                className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              >
                <option value="">Select pay scale and grade pay</option>
                {dataLoaded && fixationData ? (
                  scaleGradePayOptions.map((option, idx) => (
                    <option key={`${option.scale}|${option.gradePay}|${idx}`} value={`${option.scale}|${option.gradePay}`}>
                      {option.label}
                    </option>
                  ))
                ) : (
                  <option disabled>Loading scales...</option>
                )}
              </select>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Select pre-revised pay scale and grade pay from rules data</p>
            </div>

            <div className="relative">
              <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Existing Basic Pay (01.01.2016) <span className="text-red-500">*</span>
              </label>
              <input
                id="basic-pay"
                type="text"
                inputMode="numeric"
                value={basicPay}
                onChange={(e) => setBasicPay(e.target.value)}
                placeholder="Enter basic pay amount"
                min="0"
                step="1"
                className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">₹</span>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">From your pay slip or service record</p>
            </div>

          </div>
        </div>

        {calculation.error ? (
          <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-5 shadow-md">
            <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
              <span className="text-xl">⚠️</span>
              {calculation.error}
            </p>
          </div>
        ) : (
          calculation.result && (
            <section className="not-prose space-y-6">
              {/* Main Result Card */}
              <div className="rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-6 sm:p-8 shadow-lg">
                <p className="text-gray-600 dark:text-gray-300 font-medium mb-2">REVISED BASIC PAY (Pay Matrix Cell)</p>
                <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300">
                  {formatCurrency(calculation.result.matrixPay)}
                </h2>
                <p className="text-gray-600 dark:text-gray-300 mt-3">
                  Multiplied amount <span className="font-bold">{formatCurrency(calculation.result.multipliedPay)}</span> is mapped to next higher cell in <span className="font-bold">{calculation.result.level}</span>.
                </p>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Existing Basic Pay (30.09.17)</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.existingBasicPay)}</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Fitment Factor</p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{calculation.result.fitmentFactor}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Standard factor for all employees</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Existing Pay Scale</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{calculation.result.payScale}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Used to derive Level</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Existing Grade Pay</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.gradePay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Used to derive Level</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Rounded Fitment Value</p>
                  <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(calculation.result.multipliedPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Basic × 2.57 (rounded to nearest rupee)</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Selected Matrix Cell ({calculation.result.level})</p>
                  <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(calculation.result.matrixPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Immediate equal or next higher cell in selected Level</p>
                </div>
              </div>

              {/* Formula Explanation */}
              <div className="not-prose">
                <button
                  onClick={() => setShowFormula(!showFormula)}
                  className="flex items-center gap-2 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium"
                >
                  <span className="text-xl">{showFormula ? "−" : "+"}</span>
                  View Calculation Formula
                </button>

                {showFormula && (
                  <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950 rounded-lg border border-amber-200 dark:border-amber-700">
                    <div className="space-y-3">
                      <div>
                        <p className="text-sm font-semibold text-gray-900 dark:text-gray-50 mb-2">Calculation Formula:</p>
                        <div className="bg-white dark:bg-gray-800 p-3 rounded font-mono text-sm space-y-2">
                          <div>
                            <span className="text-gray-600 dark:text-gray-400">Existing Basic Pay (01.01.2016):</span>
                            <span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.existingBasicPay)}</span>
                          </div>
                          <div>
                            <span className="text-gray-600 dark:text-gray-400">× Fitment Factor:</span>
                            <span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{calculation.result.fitmentFactor}</span>
                          </div>
                          <div className="border-t border-gray-300 dark:border-gray-600 pt-2">
                            <span className="text-gray-600 dark:text-gray-400">= Revised Basic Pay (before rounding):</span>
                            <span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.existingBasicPay * calculation.result.fitmentFactor)}</span>
                          </div>
                          <div>
                            <span className="text-gray-600 dark:text-gray-400">Rounded fitment value:</span>
                            <span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.multipliedPay)}</span>
                          </div>
                          <div>
                            <span className="text-gray-600 dark:text-gray-400">Pay Matrix result ({calculation.result.level}):</span>
                            <span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.matrixPay)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="bg-white dark:bg-gray-800 p-3 rounded">
                        <div className="text-xs text-gray-600 dark:text-gray-400 space-y-2">
                          <div><strong>Note 1:</strong> Multiply existing basic pay by 2.57 and round.</div>
                          <div><strong>Note 2:</strong> Pick equal or next higher cell in the applicable Level of the Pay Matrix.</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )
        )}

        {/* Information Cards */}
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
          <div className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950 dark:to-orange-950 p-6 border-2 border-amber-300 dark:border-amber-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">📋 About Seventh Pay Commission</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              The Seventh Pay Commission framework was implemented with effect from <strong>01.01.2016</strong> through the Rajasthan Civil Services (Revised Pay) Rules, 2017. Cash benefits were paid from <strong>01.10.2017</strong>. It introduced a <strong>Pay Matrix system with 24 Levels (L-1 to L-24)</strong>, replacing the Running Pay Band + Grade Pay system used in the Sixth Pay Commission.
            </p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950 dark:to-blue-950 p-6 border-2 border-cyan-300 dark:border-cyan-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">🔄 Key Changes</h3>
            <ul className="text-sm text-gray-700 dark:text-gray-300 space-y-1">
              <li>• Fitment Factor: 2.57 × Basic Pay only</li>
              <li>• <strong>No Grade Pay concept</strong> in Seventh Pay</li>
              <li>• New Pay Matrix system with 24 Levels (L-1 to L-24)</li>
              <li>• Effective from 01.01.2016 (Cash benefits from 01.10.2017)</li>
            </ul>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 p-6 border-2 border-purple-300 dark:border-purple-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">💡 How to Use</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Enter your existing basic pay as on 01.01.2016 from your pay slip or service records. The calculator will show your revised basic pay by applying the fitment factor of 2.57. This amount should then be matched with the appropriate Level cell in the Pay Matrix.
            </p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-rose-50 to-red-50 dark:from-rose-950 dark:to-red-950 p-6 border-2 border-rose-300 dark:border-rose-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">⚠️ Next Steps</h3>
            <ul className="text-sm text-gray-700 dark:text-gray-300 space-y-1">
              <li>• Calculate revised basic pay (using this calculator)</li>
              <li>• Refer to Pay Matrix Schedule-I Part {"'"}B{"'"}</li>
              <li>• Match amount with appropriate Level cell</li>
              <li>• Consult Pay Fixation Authority if needed</li>
            </ul>
          </div>
        </div>

        {/* Pay Matrix Table */}
        {dataLoaded && fixationData && (
          <div className="not-prose mt-8" ref={matrixTableRef}>
            <h2 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50">Pay Matrix (Schedule-I Part B)</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">
              Amounts in ₹ (Indian Rupees)
            </p>
            {matrixTableVisible ? (
              <div className="overflow-x-auto rounded-lg border border-gray-300 dark:border-gray-600 will-change-transform" style={{ contain: 'layout' }}>
                <table className="border-collapse text-xs" style={{ width: 'auto' }}>
                  <thead style={{ backgroundColor: tableHeaderBg, color: tableHeaderText }} className="sticky top-0 z-10">
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-8" style={{ backgroundColor: tableHeaderBg }} rowSpan={2}>C</th>
                      {pbGroups.map((g, idx) => (
                        <th
                          key={`pb-${idx}`}
                          colSpan={g.count}
                          className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px]"
                          style={{ backgroundColor: tableHeaderBg }}
                        >
                          {g.pb ?? ''}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {scaleGroups.map((g, idx) => (
                        <th
                          key={`scale-${idx}`}
                          colSpan={g.count}
                          className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px]"
                          style={{ backgroundColor: tableHeaderBg }}
                        >
                          {g.scale ?? ''}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-8" style={{ backgroundColor: tableHeaderBg }} rowSpan={1}>Existing<br/>Grade<br/>Pay</th>
                      {matrixLevels.map((l) => {
                        const info = GP_MAP[l.level];
                        return (
                          <th
                            key={`gp-${l.level}`}
                            className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px] w-10"
                            style={{ backgroundColor: tableHeaderBg }}
                          >
                            {info ? info.gp : '-'}
                          </th>
                        );
                      })}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-8" style={{ backgroundColor: tableHeaderBg }} rowSpan={1}>GP<br/>No.</th>
                      {matrixLevels.map((l) => {
                        const info = GP_MAP[l.level];
                        return (
                          <th
                            key={`gpno-${l.level}`}
                            className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px] w-10"
                            style={{ backgroundColor: tableHeaderBg }}
                          >
                            {info ? info.no : '-'}
                          </th>
                        );
                      })}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-8" style={{ backgroundColor: tableHeaderBg }}>Levels</th>
                      {matrixLevels.map((l) => (
                        <th
                          key={l.level}
                          className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-10"
                          style={{ backgroundColor: tableHeaderBg }}
                        >
                          {l.level}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({
                      length: Math.max(
                        0,
                        ...matrixLevels.map((l) => (l.steps ?? []).length)
                      ),
                    }).map((_, cellIndex) => (
                      <tr
                        key={cellIndex}
                        className={`${
                          cellIndex % 2 === 0
                            ? 'bg-white dark:bg-gray-950'
                            : 'bg-gray-50 dark:bg-gray-900'
                        }`}
                      >
                        <td className="border border-gray-300 dark:border-gray-600 px-0.5 py-0.5 font-bold text-gray-900 dark:text-gray-100 text-center bg-gray-100 dark:bg-gray-800 text-[9px] w-8">
                          {cellIndex + 1}
                        </td>
                        {matrixLevels.map((lvlObj) => (
                          <td
                            key={`${lvlObj.level}-${cellIndex}`}
                            className="border border-gray-300 dark:border-gray-600 px-0.5 py-0.5 text-right font-mono text-[9px] text-gray-900 dark:text-gray-200 whitespace-nowrap w-10"
                          >
                            {lvlObj.steps && lvlObj.steps[cellIndex]
                              ? lvlObj.steps[cellIndex].toLocaleString('en-IN')
                              : '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-gray-300 dark:border-gray-600 p-4 bg-gray-50 dark:bg-gray-900">
                <p className="text-gray-600 dark:text-gray-400">Pay Matrix loading...</p>
              </div>
            )}
            <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-2">
              * Rows show cell numbers (1-40), columns show levels (L-1 to L-24). Match your calculated pay with the next higher value in your applicable level.
            </p>
          </div>
        )}

        <div className="not-prose rounded-xl bg-gray-50 dark:bg-gray-900 p-6 border border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">⚠️ Disclaimer</h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            This calculator is provided for informational purposes only. It shows the basic calculation of revised basic pay using the fitment factor of 2.57 as per the Rajasthan Civil Services (Revised Pay) Rules, 2017. The actual pay fixation requires matching the calculated amount with the appropriate Level in the Pay Matrix as specified in Schedule-I of the Rules. For official verification and final pay fixation, please refer to the actual government orders and consult your pay fixation authority or HR department.
          </p>
        </div>
      </div>
    </article>
  );
}