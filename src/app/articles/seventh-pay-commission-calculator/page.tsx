"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { formatCurrency } from "@/lib/format";
import {
  TextField,
  MenuItem,
  ThemeProvider,
  createTheme,
} from "@mui/material";

type PayFixationResult = {
  existingBasicPay: number;
  payScale: string;
  gradePay: number;
  unroundedFitmentPay: number;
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

let fixationDataCache: FixationData | null = null;

async function loadFixationData() {
  if (fixationDataCache) return fixationDataCache;
  try {
    const response = await fetch('/files/rules/pay-scale-rules/seventh/fixation-tables.json');
    if (!response.ok) {
      throw new Error(`Pay fixation tables request failed (${response.status}).`);
    }
    const data: FixationData = await response.json();
    if (!Array.isArray(data.payScales) || !data.payMatrix || typeof data.fitmentFactor !== "number") {
      throw new Error("Pay fixation tables response has an invalid format.");
    }
    fixationDataCache = data;
    return data;
  } catch (error) {
    console.error('Failed to load fixation data:', error);
    return null;
  }
}

function roundToNearestRupee(num: number): number {
  // Seventh fitment is rounded to the nearest whole rupee before matrix lookup.
  return Math.round(num);
}

function resolveLevelFromScaleAndGradePay(
  payScaleData: PayScaleConfig[] | null,
  payScale: string,
  gradePay: number,
  level: string
): string | null {
  // Match the selected scale, grade pay, and level because some scales reuse
  // a grade-pay amount for multiple levels (for example GP 2400: L-5/L-6/L-7).
  if (!payScaleData) return null;
  const scaleConfig = payScaleData.find((item) => item.scale === payScale);
  if (!scaleConfig) return null;
  const mapping = scaleConfig.gradePayMappings.find((m) => m.gradePay === gradePay && m.level === level);
  return mapping?.level ?? null;
}

function calculateSeventhPayFixation(
  basicPay: number,
  payScale: string,
  gradePay: number,
  selectedLevel: string,
  payScaleData: PayScaleConfig[] | null,
  payMatrix: Record<string, PayMatrixLevel> | null,
  fitmentFactor: number
): PayFixationResult {
  // The basic pay entered by the user already includes grade pay (it is the
  // pre-revised total pay), so grade pay must NOT be added again here.
  // Grade pay is used only to resolve the applicable Level in the Pay Matrix.
  const unroundedFitmentPay = basicPay * fitmentFactor;
  const roundedPay = roundToNearestRupee(unroundedFitmentPay);
  const level = resolveLevelFromScaleAndGradePay(payScaleData, payScale, gradePay, selectedLevel) ?? "N/A";
  const levelCells = payMatrix ? (payMatrix[level]?.steps ?? []) : [];
  const matrixPay = levelCells.find((cell) => cell >= roundedPay) ?? levelCells[levelCells.length - 1] ?? roundedPay;
  return {
    existingBasicPay: basicPay,
    payScale,
    gradePay,
    unroundedFitmentPay,
    multipliedPay: roundedPay,
    level,
    matrixPay,
    fitmentFactor,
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
    const checkTheme = () => setIsDark(window.matchMedia("(prefers-color-scheme: dark)").matches);
    checkTheme();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", (e) => setIsDark(e.matches));
    return () => mq.removeEventListener("change", checkTheme);
  }, []);

  const [basicPay, setBasicPay] = useState("");
  const [payScale, setPayScale] = useState("");
  const [gradePay, setGradePay] = useState("");
  const [selectedLevel, setSelectedLevel] = useState("");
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

  useEffect(() => {
    let observer: IntersectionObserver | null = null;
    const timer = setTimeout(() => {
      if (!matrixTableRef.current) { setMatrixTableVisible(true); return; }
      observer = new IntersectionObserver(
        ([entry]) => { if (entry.isIntersecting) { setMatrixTableVisible(true); if (observer) observer.disconnect(); } },
        { rootMargin: "100px" }
      );
      observer.observe(matrixTableRef.current);
    }, 50);
    return () => { clearTimeout(timer); if (observer) observer.disconnect(); };
  }, []);

  const scaleGradePayOptions = useMemo(() => {
    if (!fixationData) return [] as Array<{ scale: string; gradePay: number; label: string; level: string }>;
    const options: Array<{ scale: string; gradePay: number; label: string; level: string }> = [];
    for (const scaleConfig of fixationData.payScales) {
      for (const mapping of scaleConfig.gradePayMappings) {
        options.push({
          scale: scaleConfig.scale,
          gradePay: mapping.gradePay,
          label: `${scaleConfig.scale} (GP: ₹${mapping.gradePay}) ⇒ ${mapping.level}`,
          level: mapping.level,
        });
      }
    }
    return options.sort((a, b) => {
      if (a.gradePay !== b.gradePay) return a.gradePay - b.gradePay;
      return parseInt(a.level.replace('L-', '')) - parseInt(b.level.replace('L-', ''));
    });
  }, [fixationData]);

  const calculation = useMemo(() => {
    if (!basicPay || !payScale || !gradePay || !selectedLevel || !fixationData) return { error: null, result: null };
    const basicPayNum = parseFloat(basicPay);
    const gradePayNum = parseFloat(gradePay);
    if (isNaN(basicPayNum) || basicPayNum <= 0) return { error: "Please enter a valid basic pay amount.", result: null };
    if (isNaN(gradePayNum) || gradePayNum <= 0) return { error: "Please enter a valid grade pay amount.", result: null };
    const resolvedLevel = resolveLevelFromScaleAndGradePay(fixationData.payScales, payScale, gradePayNum, selectedLevel);
    if (!resolvedLevel) return { error: "Selected pay scale and grade pay combination is not available in current mapping data.", result: null };
    const result = calculateSeventhPayFixation(basicPayNum, payScale, gradePayNum, selectedLevel, fixationData.payScales, fixationData.payMatrix, fixationData.fitmentFactor);
    return { error: null, result };
  }, [basicPay, payScale, gradePay, selectedLevel, fixationData]);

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
      if (!current || current.pb !== l.pb) { current = { pb: l.pb ?? null, count: 1 }; groups.push(current); }
      else current.count += 1;
    }
    return groups;
  }, [matrixLevels]);

  const scaleGroups = useMemo(() => {
    const groups: Array<{ scale: string | null; count: number }> = [];
    let current: { scale: string | null; count: number } | null = null;
    for (const l of matrixLevels) {
      if (!current || current.scale !== l.scale) { current = { scale: l.scale ?? null, count: 1 }; groups.push(current); }
      else current.count += 1;
    }
    return groups;
  }, [matrixLevels]);

  const theme = createTheme({ palette: { mode: isDark ? "dark" : "light" } });

  const tableHeaderBg = isDark ? "#2e1062" : "#d8b4fe"; // violet-950 for dark, purple-300 for light
  const tableHeaderText = isDark ? "#ffffff" : "#1f2937"; // white for dark, gray-800 for light

  const muiSx = {
    "& .MuiOutlinedInput-root": {
      borderRadius: "14px",
      backgroundColor: "transparent",
      fontWeight: 500,
      fontSize: "1rem",
      color: "inherit",
      "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
      "&:hover fieldset": { borderColor: "#3b82f6" },
      "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
    },
    "& .MuiOutlinedInput-input": { color: "inherit" },
    "& .MuiSelect-select": { color: "inherit" },
    "& .MuiSelect-select.Mui-disabled": { color: "inherit" },
  };

   const menuSx = {
     "& .MuiPaper-root": {
       bgcolor: isDark ? "#1f2937" : "#ffffff",
       borderRadius: "12px",
       border: "1px solid rgba(255,255,255,0.1)",
       minWidth: "100%",
       "& .MuiMenuList-root": {
         maxHeight: 300,
       },
       "& .MuiMenuItem-root": {
        borderRadius: "8px",
        mx: 0.5,
        my: 0.5,
        color: isDark ? "#ffffff" : "#1f2937",
        fontSize: "0.875rem",
        "&:hover": { bgcolor: isDark ? "#374151" : "#e5e7eb" },
        "&.Mui-selected": {
          bgcolor: isDark ? "#2563eb" : "#dbeafe",
          color: isDark ? "#fff" : "#1e40af",
          "&:hover": { bgcolor: isDark ? "#1e3a8a" : "#bfdbfe" },
        },
      },
    },
  };

  return (
    <article className="w-full max-w-7xl mx-auto px-2 pt-2 sm:px-3 lg:px-4">
      <ThemeProvider theme={theme}>
      <div className="space-y-2">
        <div>
          <h1>Seventh Pay Commission Pay Fixation Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate your pay fixation under the Seventh Pay Commission (Pay Matrix System) for Rajasthan government employees. Enter your existing basic pay (including grade pay), pay scale, and grade pay as on 01.01.2016.
          </p>
        </div>

        <div className="not-prose rounded-2xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-2.5 shadow-sm">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ This calculator is based on the{" "}
            <a href="/files/rules/pay-scale-rules/seventh/20260701_15054.pdf" className="font-bold underline">
              Rajasthan Civil Services (Revised Pay) Rules, 2017
            </a>
            {" "}— updated Seventh Pay rules PDF for the official revision schedule and fixation framework.
          </p>
        </div>

        <div className="not-prose space-y-2">
          <h3 className="text-xl font-bold mb-1 text-gray-900 dark:text-gray-50">Pay Details as on 01.01.2016</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Pay Scale & Grade Pay <span className="text-red-500">*</span>
              </label>
              <TextField
                value={payScale && gradePay && selectedLevel ? `${payScale}|${gradePay}|${selectedLevel}` : ""}
                onChange={(e) => {
                  const [scale, grade, level] = e.target.value.split("|");
                  setPayScale(scale);
                  setGradePay(grade);
                  setSelectedLevel(level);
                }}
                size="small"
                fullWidth
                select
                slotProps={{
                  select: {
                    displayEmpty: true,
                    renderValue: (selected: unknown): React.ReactNode => {
                      if (!selected) {
                        return <span style={{ color: isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.42)", fontWeight: 500, fontSize: "1rem" }}>Select pay scale and grade pay</span>;
                      }
                      const option = scaleGradePayOptions.find(o => `${o.scale}|${o.gradePay}|${o.level}` === selected);
                      return option?.label ?? (selected as string);
                    },
                    MenuProps: { disableScrollLock: true, sx: menuSx },
                  },
                }}
                sx={muiSx}
              >
                <MenuItem value="">
                  <em style={{ color: isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.42)", fontStyle: "normal" }}>Select pay scale and grade pay</em>
                </MenuItem>
                {dataLoaded && fixationData ? (
                  scaleGradePayOptions.map((option, idx) => (
                    <MenuItem key={`${option.scale}|${option.gradePay}|${option.level}|${idx}`} value={`${option.scale}|${option.gradePay}|${option.level}`}>
                      {option.label}
                    </MenuItem>
                  ))
                ) : (
                  <MenuItem disabled>{dataLoaded ? "Pay scale tables could not be loaded." : "Loading scales..."}</MenuItem>
                )}
              </TextField>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Select pre-revised pay scale and grade pay from rules data</p>
              {dataLoaded && !fixationData && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-300 mt-2">
                  Pay scale tables failed to load. Please refresh the page and try again.
                </p>
              )}
            </div>

            <div>
              <label className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Existing Basic Pay + Grade Pay (01.01.2016) <span className="text-red-500">*</span>
              </label>
              <TextField
                type="number"
                value={basicPay}
                onChange={(e) => setBasicPay(e.target.value)}
                placeholder="Enter basic pay + grade pay"
                size="small"
                fullWidth
                slotProps={{
                  htmlInput: { min: 0, step: 1 },
                }}
                sx={{
                  ...muiSx,
                  "& .MuiOutlinedInput-input::placeholder": {
                    color: isDark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.42)",
                    opacity: 1,
                  },
                }}
              />
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Enter the total of basic pay and grade pay from your pay slip — grade pay is not added again</p>
            </div>
          </div>
        </div>

        {calculation.error ? (
          <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-3 shadow-md">
            <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3"><span className="text-xl">⚠️</span>{calculation.error}</p>
          </div>
        ) : calculation.result && (
          <section className="not-prose space-y-3">
            <div className="rounded-2xl bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-2 border-green-500 p-3 sm:p-4 shadow-sm">
              <p className="text-gray-600 dark:text-gray-300 font-medium mb-1">REVISED BASIC PAY (Pay Matrix Cell)</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-green-700 dark:text-green-300">
                {formatCurrency(calculation.result.matrixPay)}
              </h2>
              <p className="text-gray-600 dark:text-gray-300 mt-2">
                Multiplied amount <span className="font-bold">{formatCurrency(calculation.result.multipliedPay)}</span> is mapped to next higher cell in <span className="font-bold">{calculation.result.level}</span>.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Existing Basic Pay + Grade Pay", value: formatCurrency(calculation.result.existingBasicPay), color: "gray" },
                { label: "Fitment Factor", value: String(calculation.result.fitmentFactor), color: "blue", note: "Standard factor for all employees" },
                { label: "Existing Pay Scale", value: calculation.result.payScale, color: "gray", note: "Used to derive Level" },
                { label: "Existing Grade Pay", value: formatCurrency(calculation.result.gradePay), color: "gray", note: "Used to derive Level" },
                { label: "Rounded Fitment Value", value: formatCurrency(calculation.result.multipliedPay), color: "green", note: "Basic Pay (already incl. Grade Pay) × fitment factor (rounded)" },
                { label: `Selected Matrix Cell (${calculation.result.level})`, value: formatCurrency(calculation.result.matrixPay), color: "green", note: "Next higher cell in selected Level" },
              ].map(({ label, value, color, note }) => (
                <div key={label} className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-gray-200 dark:border-gray-700">
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-semibold uppercase mb-0.5">{label}</p>
                  <p className={`text-xl font-bold ${color === "blue" ? "text-blue-600 dark:text-blue-400" : color === "green" ? "text-green-600 dark:text-green-400" : "text-gray-900 dark:text-gray-50"}`}>{value}</p>
                  {note && <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">{note}</p>}
                </div>
              ))}
            </div>

            <div className="not-prose">
              <button
                onClick={() => setShowFormula(!showFormula)}
                className="flex items-center gap-2 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium"
              >
                <span className="text-xl">{showFormula ? "−" : "+"}</span> View Calculation Formula
              </button>
              {showFormula && (
                <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950 rounded-xl border border-amber-200 dark:border-amber-700">
                  <div className="space-y-2">
                    <div className="bg-white dark:bg-gray-800 p-3 rounded font-mono text-sm space-y-1">
                      <div><span className="text-gray-600 dark:text-gray-400">Existing Basic Pay + Grade Pay (01.01.2016):</span><span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.existingBasicPay)}</span></div>
                      <div><span className="text-gray-600 dark:text-gray-400">× Fitment Factor:</span><span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{calculation.result.fitmentFactor}</span></div>
                      <div className="border-t border-gray-300 dark:border-gray-600 pt-1"><span className="text-gray-600 dark:text-gray-400">= Basic Pay (incl. Grade Pay) × Fitment Factor:</span><span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.unroundedFitmentPay)}</span></div>
                      <div><span className="text-gray-600 dark:text-gray-400">Rounded fitment value:</span><span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.multipliedPay)}</span></div>
                      <div><span className="text-gray-600 dark:text-gray-400">Pay Matrix result ({calculation.result.level}):</span><span className="ml-2 font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.matrixPay)}</span></div>
                    </div>
                    <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
                      <div><strong>Note 1:</strong> Multiply the entered Basic Pay (which already includes Grade Pay) by the fitment factor and round to the nearest rupee.</div>
                      <div><strong>Note 2:</strong> Pick equal or next higher cell in the applicable Level of the Pay Matrix.</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        <div className="not-prose grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950 dark:to-orange-950 p-3 border-2 border-amber-300 dark:border-amber-700">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">📋 About Seventh Pay Commission</h3>
            <p className="text-xs text-gray-700 dark:text-gray-300">
              The Seventh Pay Commission framework was implemented with effect from <strong>01.01.2016</strong> through the Rajasthan Civil Services (Revised Pay) Rules, 2017. Cash benefits were paid from <strong>01.10.2017</strong>. It introduced a <strong>Pay Matrix system with 24 Levels (L-1 to L-24)</strong>, replacing the Running Pay Band + Grade Pay system used in the Sixth Pay Commission.
            </p>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-cyan-50 to-blue-50 dark:from-cyan-950 dark:to-blue-950 p-3 border-2 border-cyan-300 dark:border-cyan-700">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">🔄 Key Changes</h3>
            <ul className="text-xs text-gray-700 dark:text-gray-300 space-y-0.5">
              <li>• Fitment Factor: 2.57 × Basic Pay only</li>
              <li>• <strong>No Grade Pay concept</strong> in Seventh Pay</li>
              <li>• New Pay Matrix system with 24 Levels</li>
              <li>• Effective from 01.01.2016</li>
            </ul>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 p-3 border-2 border-purple-300 dark:border-purple-700">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">💡 How to Use</h3>
            <p className="text-xs text-gray-700 dark:text-gray-300">
              Enter your existing basic pay including grade pay (the pre-revised total pay) as on 01.01.2016 from your pay slip or service records. Grade pay is not added again — it is used only to pick the applicable Level. The calculator will show your revised basic pay by applying the fitment factor of 2.57. This amount should then be matched with the appropriate Level cell in the Pay Matrix.
            </p>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-rose-50 to-red-50 dark:from-rose-950 dark:to-red-950 p-3 border-2 border-rose-300 dark:border-rose-700">
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">⚠️ Next Steps</h3>
            <ul className="text-xs text-gray-700 dark:text-gray-300 space-y-0.5">
              <li>• Calculate revised basic pay (using this calculator)</li>
              <li>• Refer to the updated Pay Matrix PDF and Schedule-I Part {"'"}B{"'"}</li>
              <li>• Match amount with the appropriate Level cell</li>
              <li>• Consult the Pay Fixation Authority if needed</li>
            </ul>
          </div>
        </div>

        {dataLoaded && fixationData && (
          <div className="not-prose mt-4" ref={matrixTableRef}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
              <div>
                <h2 className="text-xl font-bold mb-1 text-gray-900 dark:text-gray-50">Pay Matrix (Schedule-I Part B)</h2>
                <p className="text-xs text-gray-600 dark:text-gray-400">Amounts in ₹ (Indian Rupees)</p>
              </div>
              <a
                href="/files/rules/pay-scale-rules/seventh/paymatrix.pdf"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700 transition-colors"
              >
                Open Official Pay Matrix PDF
              </a>
            </div>
            {matrixTableVisible ? (
              <div className="w-full overflow-x-auto rounded-lg border border-gray-300 dark:border-gray-600" style={{ contain: 'layout' }}>
                <table className="border-collapse text-xs" style={{ width: '100%', minWidth: 1100 }}>
                  <thead style={{ backgroundColor: tableHeaderBg, color: tableHeaderText }} className="sticky top-0 z-10">
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px] w-10" style={{ backgroundColor: tableHeaderBg }} rowSpan={2}>C</th>
                      {pbGroups.map((g, idx) => (
                        <th key={`pb-${idx}`} colSpan={g.count} className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px]" style={{ backgroundColor: tableHeaderBg }}>{g.pb ?? ''}</th>
                      ))}
                    </tr>
                    <tr>
                      {scaleGroups.map((g, idx) => (
                        <th key={`scale-${idx}`} colSpan={g.count} className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px]" style={{ backgroundColor: tableHeaderBg }}>{g.scale ?? ''}</th>
                      ))}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px] w-10" style={{ backgroundColor: tableHeaderBg }}>Existing<br/>Grade<br/>Pay</th>
                      {matrixLevels.map((l) => {
                        const info = GP_MAP[l.level];
                        return <th key={`gp-${l.level}`} className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px] w-10" style={{ backgroundColor: tableHeaderBg }}>{info ? info.gp : '-'}</th>;
                      })}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px] w-10" style={{ backgroundColor: tableHeaderBg }}>GP<br/>No.</th>
                      {matrixLevels.map((l) => {
                        const info = GP_MAP[l.level];
                        return <th key={`gpno-${l.level}`} className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-medium text-[9px] w-10" style={{ backgroundColor: tableHeaderBg }}>{info ? info.no : '-'}</th>;
                      })}
                    </tr>
                    <tr>
                      <th className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[10px] w-10" style={{ backgroundColor: tableHeaderBg }}>Levels</th>
                      {matrixLevels.map((l) => (
                        <th key={l.level} className="border border-gray-300 dark:border-gray-600 px-0.5 py-1 text-center font-semibold text-[9px] w-10" style={{ backgroundColor: tableHeaderBg }}>{l.level}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: Math.max(0, ...matrixLevels.map((l) => (l.steps ?? []).length)) }).map((_, cellIndex) => (
                      <tr key={cellIndex} className={cellIndex % 2 === 0 ? 'bg-white dark:bg-gray-950' : 'bg-gray-50 dark:bg-gray-900'}>
                        <td className="border border-gray-300 dark:border-gray-600 px-0.5 py-0.5 font-bold text-gray-900 dark:text-gray-100 text-center bg-gray-100 dark:bg-gray-800 text-[10px] w-10">{cellIndex + 1}</td>
                        {matrixLevels.map((lvlObj) => (
                          <td key={`${lvlObj.level}-${cellIndex}`} className="border border-gray-300 dark:border-gray-600 px-0.5 py-0.5 text-right font-mono text-[10px] text-gray-900 dark:text-gray-200 whitespace-nowrap w-12">
                            {lvlObj.steps && lvlObj.steps[cellIndex] ? lvlObj.steps[cellIndex].toLocaleString('en-IN') : '-'}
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
            <p className="text-[10px] text-gray-600 dark:text-gray-400 mt-1">
              * Rows show cell numbers (1-40), columns show levels (L-1 to L-24). Match your calculated pay with the next higher value in your applicable level.
            </p>
          </div>
        )}

        <div className="not-prose rounded-2xl bg-gray-50 dark:bg-gray-900 p-3 border border-gray-200 dark:border-gray-700">
          <h3 className="text-sm font-bold text-gray-900 dark:text-gray-50 mb-2">⚠️ Disclaimer</h3>
          <p className="text-xs text-gray-700 dark:text-gray-300">
            This calculator is provided for informational purposes only. It shows the basic calculation of revised basic pay using the fitment factor of 2.57 as per the Rajasthan Civil Services (Revised Pay) Rules, 2017. The actual pay fixation requires matching the calculated amount with the appropriate Level in the Pay Matrix as specified in Schedule-I of the Rules. For official verification and final pay fixation, please refer to the actual government orders and consult your pay fixation authority or HR department.
          </p>
        </div>
      </div>
      </ThemeProvider>
    </article>
  );
}
