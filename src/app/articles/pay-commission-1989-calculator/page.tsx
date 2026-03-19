"use client";

import { useMemo, useState, useEffect, useRef, useCallback } from "react";

type PayFixationResult = {
  basicPay: number;
  da: number;
  ir1: number;
  ir2: number;
  total: number;
  fixationBenefits: number;
  revisedPay: number;
  revisedScale: string;
  revisedRange: string;
  personalPay: number;
  mappingOnly?: boolean;
};

type FixationTableData = {
  [scaleNo: string]: {
    existingScale?: string;
    range: string;
    revisedScale: string;
    revisedRange: string;
    dataType?: "mapping" | "fixation";
    confidence?: "low" | "medium" | "high";
    entries: Array<{
      basicPay: number;
      da: number;
      ir1: number;
      ir2: number;
      total: number;
      fixationBenefits: number;
      revisedPay: number;
      personalPay: number;
    }>;
  };
};

// Scale information to be loaded from fixation tables
const SCALE_INFO: Record<string, {scaleNo: string; existingScale: string; range: string; revisedScale: string}> = {};

let fixationTables: FixationTableData = {};

async function loadFixationTables() {
  if (Object.keys(fixationTables).length > 0) {
    return; // Already loaded
  }
  
  try {
    const response = await fetch('/files/rules/pay-scale-rules/1989/fixation-tables.json');
    const data = await response.json();
    fixationTables = data;
    
    // Build SCALE_INFO from loaded data
    for (const [scaleNo, scaleData] of Object.entries(fixationTables)) {
      SCALE_INFO[scaleNo] = {
        scaleNo,
        existingScale: scaleData.existingScale || scaleNo,
        range: scaleData.range,
        revisedScale: scaleData.revisedScale
      };
    }
  } catch (error) {
    console.error('Failed to load fixation tables:', error);
  }
}

function formatCurrency(num: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(num);
}

function parseRangeStart(range: string): number {
  const match = range.match(/^(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function getValidBasicPayAmounts(scaleNo: string): number[] | null {
  const scaleData = fixationTables[scaleNo];
  if (!scaleData || scaleData.dataType === "mapping" || !scaleData.entries || scaleData.entries.length === 0) {
    return null;
  }

  // Get unique basic pay amounts and sort them
  const basicPays = Array.from(new Set(scaleData.entries.map(entry => entry.basicPay)));
  return basicPays.sort((a, b) => a - b);
}

function calculateFixation(scaleNo: string, basicPay: number): PayFixationResult | null {
  const scaleData = fixationTables[scaleNo];
  if (!scaleData || !scaleData.entries) {
    return null;
  }

  // Find exact match or closest lower match
  let match = scaleData.entries.find(row => row.basicPay === basicPay);
  
  if (!match) {
    // Find closest lower value
    const lower = scaleData.entries
      .filter(row => row.basicPay <= basicPay)
      .sort((a, b) => b.basicPay - a.basicPay)[0];
    if (lower) {
      match = lower;
    }
  }

  if (!match) {
    return null;
  }

  return {
    basicPay: match.basicPay,
    da: match.da,
    ir1: match.ir1,
    ir2: match.ir2,
    total: match.total,
    fixationBenefits: match.fixationBenefits,
    revisedPay: match.revisedPay,
    revisedScale: scaleData.revisedScale,
    revisedRange: scaleData.revisedRange,
    personalPay: match.personalPay,
  };
}

export default function PayCommission1989CalculatorPage() {
  const [scaleNo, setScaleNo] = useState("");
  const [basicPay, setBasicPay] = useState("");
  const [scalesLoaded, setScalesLoaded] = useState(false);
  const [availableScales, setAvailableScales] = useState<string[]>([]);
  const [tablesSectionVisible, setTablesSectionVisible] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  const tablesSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadFixationTables().then(() => {
      setAvailableScales(Object.keys(SCALE_INFO).sort((a, b) => parseInt(a) - parseInt(b)));
      setScalesLoaded(true);
    });
  }, []);

  // Intersection Observer for lazy loading tables section
  useEffect(() => {
    let observer: IntersectionObserver | null = null;

    const timer = setTimeout(() => {
      if (!tablesSectionRef.current) {
        setTablesSectionVisible(true);
        return;
      }

      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setTablesSectionVisible(true);
            if (observer) observer.disconnect();
          }
        },
        { rootMargin: "100px" }
      );

      observer.observe(tablesSectionRef.current);
    }, 50);

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, []);

  const toggleTableExpanded = useCallback((scaleKey: string) => {
    setExpandedTables((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(scaleKey)) {
        newSet.delete(scaleKey);
      } else {
        newSet.add(scaleKey);
      }
      return newSet;
    });
  }, []);

  const validBasicPayAmounts = useMemo(() => {
    if (!scaleNo || !scalesLoaded) return null;
    return getValidBasicPayAmounts(scaleNo);
  }, [scaleNo, scalesLoaded]);

  const selectedScaleData = useMemo(() => {
    if (!scaleNo) return null;
    return fixationTables[scaleNo] || null;
  }, [scaleNo, scalesLoaded]);

  const selectedScaleHasFixationEntries = Boolean(
    selectedScaleData?.dataType !== "mapping" && selectedScaleData?.entries?.length
  );

  const calculation = useMemo(() => {
    const basicPayNum = parseFloat(basicPay);

    if (!scaleNo) {
      return { error: "Please select a pay scale number.", result: null };
    }

    const scaleData = fixationTables[scaleNo];
    if (!scaleData) {
      return { error: "Selected scale data was not found in the loaded tables.", result: null };
    }

    if (scaleData.dataType === "mapping" || !scaleData.entries || scaleData.entries.length === 0) {
      const rangeStart = parseRangeStart(scaleData.range);
      const revisedRangeStart = parseRangeStart(scaleData.revisedRange);

      return {
        error: null,
        result: {
          basicPay: !Number.isNaN(basicPayNum) && basicPayNum > 0 ? basicPayNum : rangeStart,
          da: 0,
          ir1: 0,
          ir2: 0,
          total: 0,
          fixationBenefits: 0,
          revisedPay: revisedRangeStart,
          revisedScale: scaleData.revisedScale,
          revisedRange: scaleData.revisedRange,
          personalPay: 0,
          mappingOnly: true,
        },
      };
    }

    if (!basicPay || isNaN(basicPayNum) || basicPayNum <= 0) {
      return { error: "Please enter a valid basic pay amount.", result: null };
    }

    // Check if the entered amount is a valid basic pay for this scale
    if (validBasicPayAmounts && !validBasicPayAmounts.includes(basicPayNum)) {
      const validAmountsStr = validBasicPayAmounts.map(a => `₹${a.toLocaleString('en-IN')}`).join(", ");
      return { error: `Basic pay ₹${basicPayNum.toLocaleString('en-IN')} is not valid for Scale ${scaleNo}. Valid amounts are: ${validAmountsStr}`, result: null };
    }

    const result = calculateFixation(scaleNo, basicPayNum);

    if (!result) {
      return { error: `Basic pay ₹${basicPayNum.toLocaleString('en-IN')} not found in Scale ${scaleNo}. Please enter a valid amount.`, result: null };
    }

    return { error: null, result };
  }, [scaleNo, basicPay, validBasicPayAmounts]);

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-4xl mx-auto">
      <div className="space-y-6">
        <div>
          <h1>Pay Commission 1989 Pay Fixation Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate your revised pay fixation under Rajasthan Civil Services (Revised Pay Scales) Rules, 1989.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-5 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ This calculator is based on the {" "}
            <a href="/files/rules/pay-scale-rules/1989/RCS_RevisedPayRules1989.pdf" className="font-bold underline">
              Rajasthan Civil Services (Revised Pay Scales) Rules, 1989
            </a>
            {" "} (Rajasthan)
          </p>
        </div>

        {scalesLoaded && availableScales.length === 0 && (
          <div className="not-prose rounded-xl bg-amber-50 dark:bg-amber-950 border-l-4 border-amber-500 p-5 shadow-md">
            <p className="text-amber-900 dark:text-amber-100 font-medium text-base">
              ⚠️ Fixation table data for the 1989 rules is not available yet. You can still use the rule PDF linked above.
            </p>
          </div>
        )}

        <div className="not-prose space-y-4">
          <h3 className="text-xl font-bold mb-4 text-gray-900 dark:text-gray-50">Pay Details as on 01.09.1988</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="scale-no" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Existing Pay Scale No. <span className="text-red-500">*</span>
              </label>
              <select
                id="scale-no"
                value={scaleNo}
                onChange={(e) => setScaleNo(e.target.value)}
                className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              >
                <option value="">-- Select Scale --</option>
                {scalesLoaded ? (
                  availableScales.map((key) => (
                    <option key={key} value={key}>
                      Existing Scale {SCALE_INFO[key]?.existingScale} ({SCALE_INFO[key]?.range})
                    </option>
                  ))
                ) : (
                  <option>Loading scales...</option>
                )}
              </select>
            </div>

            <div className="relative">
              <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Basic Pay (01.09.1988) {selectedScaleHasFixationEntries ? <span className="text-red-500">*</span> : <span className="text-gray-500">(Optional)</span>}
              </label>
              <div className="relative">
                <span className="absolute left-1 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">₹</span>
              <input
                id="basic-pay"
                type="text"
                inputMode="numeric"
                value={basicPay}
                onChange={(e) => {
                  const value = e.target.value;
                  // allow empty
                  if (value === "") {
                    setBasicPay("");
                    return;
                  }
                  
                  // allow only numbers
                  if (!/^\d+$/.test(value)) return;
                  
                  // allow any numeric input - validation happens in calculation
                  setBasicPay(value);
                }}
                placeholder="Enter basic pay amount"
                list="basic-pay-options"
                required={selectedScaleHasFixationEntries}
                className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              />
              </div>
              <datalist id="basic-pay-options">
                {validBasicPayAmounts?.map((amount) => (
                  <option key={amount} value={amount} />
                ))}
              </datalist>
              {validBasicPayAmounts && validBasicPayAmounts.length > 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                  Valid amounts: {validBasicPayAmounts.map(a => a.toLocaleString('en-IN')).join(", ")}
                </p>
              )}
              {scaleNo && !selectedScaleHasFixationEntries && (
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">
                  This scale currently has range mapping from the PDF, but no stage-wise basic pay rows.
                </p>
              )}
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
                <p className="text-gray-600 dark:text-gray-300 font-medium mb-2">
                  {calculation.result.mappingOnly ? "REVISED PAY SCALE MAPPING" : "REVISED BASIC PAY"}
                </p>
                <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300">
                  {calculation.result.mappingOnly ? calculation.result.revisedRange : formatCurrency(calculation.result.revisedPay)} {calculation.result.personalPay !== 0 && (
                  <span className="ml-2 text-3xl text-gray-700 dark:text-gray-200">
                    + {formatCurrency(calculation.result.personalPay)}
                    <span className="font-semibold">(Personal Pay)</span>
                  </span>
                )}
                </h2>
                <p className="text-gray-600 dark:text-gray-300 mt-3">
                  Revised Pay Scale No. <span className="font-bold text-gray-900 dark:text-gray-50">{calculation.result.revisedScale}</span>{!calculation.result.mappingOnly && (
                    <> | Pay Fixation Benefits: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.fixationBenefits)}</span></>
                  )}
                </p>
                <p className="text-gray-600 dark:text-gray-300 mt-1">
                  Revised Range: <span className="font-bold text-gray-900 dark:text-gray-50">{calculation.result.revisedRange}</span>
                </p>
              </div>

              {calculation.result.mappingOnly && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-900 p-4 border border-amber-300 dark:border-amber-700">
                  <p className="text-sm text-gray-800 dark:text-gray-200">
                    This result is based on scale-to-scale mapping extracted from the 1989 PDF tables. Stage-wise fixation rows were not clearly available in machine-readable form for this scale.
                  </p>
                </div>
              )}

              {/* Details Grid */}
              {!calculation.result.mappingOnly && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Basic Pay (01.09.1988)</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.basicPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">From Scale {scaleNo}</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">D.A.</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.da)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Dearness Allowance</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Interim Relief - I</p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{formatCurrency(calculation.result.ir1)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">₹100</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Interim Relief - II</p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{formatCurrency(calculation.result.ir2)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">@ 10% of Total (min ₹100)</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Fixation Benefit</p>
                  <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{formatCurrency(calculation.result.fixationBenefits)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">@ 40% of Basic Pay (min ₹100)</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Total Amount Befor Fixation</p>
                  <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(calculation.result.total)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Sum of all components</p>
                </div>
              </div>
              )}

              {/* Calculation Breakdown */}
              {!calculation.result.mappingOnly && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-900 p-4 border border-amber-300 dark:border-amber-700">
                <p className="font-semibold text-gray-700 dark:text-gray-200 mb-3">📋 Calculation Breakdown</p>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Basic Pay:</span>
                    <span className="font-semibold">{formatCurrency(calculation.result.basicPay)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>+ D.A.:</span>
                    <span className="font-semibold">{formatCurrency(calculation.result.da)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>+ Interim Relief-I @ ₹100:</span>
                    <span className="font-semibold">{formatCurrency(calculation.result.ir1)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>+ Interim Relief-II @ 10% of Basic Pay (min ₹100):</span>
                    <span className="font-semibold">{formatCurrency(calculation.result.ir2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>+ Fixation Benefits @ 40% of Basic Pay:</span>
                    <span className="font-semibold">{formatCurrency(calculation.result.fixationBenefits)}</span>
                  </div>
                  <div className="border-t border-amber-300 dark:border-amber-600 pt-2 mt-2 flex justify-between font-bold text-base">
                    <span>Total Amount Before Fixation:</span>
                    <span className="text-green-700 dark:text-green-300">{formatCurrency(calculation.result.total)}</span>
                  </div>
                  <div className="border-t border-amber-300 dark:border-amber-600 pt-2 mt-2 flex justify-between font-bold text-base">
                    <span>Fixation Done at:</span>
                    <span className="text-green-700 dark:text-green-300">{formatCurrency(calculation.result.revisedPay)}</span>
                  </div>
                  {calculation.result.personalPay !== 0 && (
                  <div className="border-t border-amber-300 dark:border-amber-600 pt-2 mt-2 flex justify-between font-bold text-base">
                    <span>Personal Pay (Difference of Total Amount before Fixation and Revised Pay):</span>
                    <span className="text-green-700 dark:text-green-300">{formatCurrency(calculation.result.personalPay)}</span>
                  </div>
                )}
                </div>
              </div>
              )}

              {/* Information Cards */}
              <div className="space-y-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                  <h4 className="font-bold text-lg mb-3">📖 About Pay Fixation (Pay Commission 1989)</h4>
                  <ul className="space-y-2 text-sm">
                    <li>• Applies to Rajasthan Civil Services under the 1989 revised pay rules</li>
                    <li>• Based on your Basic Pay as on 01.09.1988</li>
                    <li>• Fixation is mapped from official tables where data is available</li>
                    <li>• Refer to the official rule PDF for authoritative interpretation</li>
                  </ul>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                  <h4 className="font-bold text-lg mb-3">🔍 How to Use This Calculator</h4>
                  <div className="space-y-2 text-sm">
                    <p><span className="font-semibold">Step 1:</span> Select your existing pay scale number</p>
                    <p><span className="font-semibold">Step 2:</span> Enter your basic pay as on 01.09.1988 (optional for mapping-only scales)</p>
                    <p><span className="font-semibold">Step 3:</span> The calculator shows scale-to-scale mapping extracted from the official PDF tables</p>
                    <p><span className="font-semibold">Step 4:</span> View revised scale and revised range</p>
                  </div>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                  <h4 className="font-bold text-lg mb-3">⚠️ Important Notes</h4>
                  <ul className="space-y-2 text-sm">
                    <li>• This calculator currently uses OCR-extracted scale mapping from the official PDF tables</li>
                    <li>• Stage-wise fixation entries are not fully available in machine-readable form for all scales</li>
                    <li>• Scale 21 is included from low-confidence OCR evidence and should be verified from the original PDF</li>
                    <li>• All available pay scales from the PDF are now loaded ({scalesLoaded ? Object.keys(fixationTables).length : 'loading...'} scales)</li>
                    <li>• For official pay fixation certificate, contact your HR/Finance office</li>
                  </ul>
                </div>
              </div>

              {/* Hindi Information */}
              <div className="space-y-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                  <h4 className="font-bold text-lg mb-3">📝 वेतन आयोग 1989 (Pay Commission 1989)</h4>
                  <ul className="space-y-2 text-sm">
                    <li>• 1989 के संशोधित वेतन नियम राज्य कर्मचारियों पर लागू होते हैं</li>
                    <li>• पुराना वेतन नई वेतनमान संरचना में समायोजित किया गया</li>
                    <li>• आधिकारिक विवरण के लिए PDF नियमावली देखें</li>
                    <li>• यह कैलकुलेटर अनुमानित गणना के लिए है</li>
                  </ul>
                </div>
              </div>
            </section>
          )
        )}

        {/* Fixation Tables Reference */}
        <div className="not-prose mt-8" ref={tablesSectionRef}>
          <h3 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50">Pay Commission 1989 Scale Mapping Tables</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
            Amounts in ₹ (Indian Rupees)
          </p>

          {tablesSectionVisible && scalesLoaded ? (
            <div className="space-y-3">
              {Object.entries(fixationTables)
                .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
                .map(([scaleKey, scaleData]) => {
                  const isExpanded = expandedTables.has(scaleKey);
                  const isMappingTable = scaleData.dataType === "mapping";
                  const totalEntries = scaleData.entries.length;
                  const displayEntries = isExpanded ? scaleData.entries : scaleData.entries.slice(0, 5);

                  return (
                    <div key={scaleKey} className="rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden">
                      <div className="bg-indigo-500 dark:bg-indigo-700 text-white px-3 py-1.5 text-center font-bold text-sm">
                        Table {scaleKey}
                      </div>
                      <div className="bg-blue-600 dark:bg-blue-800 text-white px-2 py-2 grid grid-cols-2 items-center">
                        <div>
                          <p className="text-xs">Existing Scale No: {scaleData.existingScale || scaleKey}</p>
                          <p className="text-xs">Original: {scaleData.range}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs">Revised Scale No: {scaleData.revisedScale}</p>
                          <p className="text-xs">Revised: {scaleData.revisedRange}</p>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        {isMappingTable ? (
                          <table className="border-collapse text-xs w-full">
                            <thead className="bg-gray-200 dark:bg-gray-700">
                              <tr>
                                <th className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-semibold text-xs">Existing Scale No.</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-semibold text-xs">Existing Range</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-semibold text-xs">Revised Scale No.</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-semibold text-xs">Revised Range</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-white dark:bg-gray-900">
                                <td className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{scaleData.existingScale || scaleKey}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{scaleData.range}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{scaleData.revisedScale}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-2 py-1 text-center font-mono text-xs font-bold text-green-700 dark:text-green-300 whitespace-nowrap">{scaleData.revisedRange}</td>
                              </tr>
                            </tbody>
                          </table>
                        ) : (
                        <table className="border-collapse text-xs w-full">
                          <thead className="bg-gray-200 dark:bg-gray-700">
                            <tr>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Basic</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">DA</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">IR-I</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">IR-II</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Fixation</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Total</th>
                              <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Revised Pay</th>
                            </tr>
                          </thead>
                          <tbody>
                            {displayEntries.map((row, idx: number) => (
                              <tr
                                key={idx}
                                className={`${
                                  idx % 2 === 0
                                    ? 'bg-white dark:bg-gray-900'
                                    : 'bg-gray-50 dark:bg-gray-800'
                                }`}
                              >
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.basicPay.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.da.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.ir1.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.ir2.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">{row.fixationBenefits.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">{row.total.toLocaleString('en-IN')}</td>
                                <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs font-bold text-green-700 dark:text-green-300 whitespace-nowrap">
                                  {row.revisedPay.toLocaleString('en-IN')}
                                  {row.personalPay !== 0 && (
                                    <span className="ml-1 text-yellow-700 dark:text-yellow-300">
                                      + {row.personalPay.toLocaleString('en-IN')}
                                      </span>
                                    )}
                                    </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        )}
                      </div>

                      {totalEntries > 5 && (
                        <button
                          onClick={() => toggleTableExpanded(scaleKey)}
                          className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 px-4 py-2 text-sm font-semibold transition-colors"
                        >
                          {isExpanded ? '▼ Show Less' : `► Show All (${totalEntries} entries)`}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          ) : (
            <p className="text-gray-600 dark:text-gray-400">Tables loading...</p>
          )}
        </div>

        {/* Note about PDF */}
        <div className="not-prose rounded-lg bg-gray-100 dark:bg-gray-800 p-4 border border-gray-300 dark:border-gray-600">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            <strong>📄 Complete Details:</strong> For complete and official pay scale details, refer to the{" "}
            <a href="/files/rules/pay-scale-rules/1989/RCS_RevisedPayRules1989.pdf" className="font-semibold underline hover:text-blue-600">
              RCS_RevisedPayRules1989.pdf
            </a>
            {" "}document (Public Files - Pay Scale Rules - 1989)
          </p>
        </div>
      </div>
    </article>
  );
}
