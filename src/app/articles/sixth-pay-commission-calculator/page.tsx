"use client";

import { useMemo, useState, useEffect, useRef, useCallback } from "react";

type PayFixationResult = {
  basicPay: number;
  revisedPay: number;
  gradePay: number;
  totalPay: number;
  revisedScaleNo: string;
};

type SixthPayTableData = {
  [scaleNo: string]: {
    existingScale?: string;
    range: string;
    revisedScale: string;
    revisedRange: string;
    gradePay: string;
    entries: Array<{
      basicPay: number;
      revisedPay: number;
      gradePay: number;
      totalPay: number;
    }>;
  };
};

// Sixth Pay table data
let fixationTables: SixthPayTableData = {};

async function loadFixationTables() {
  if (Object.keys(fixationTables).length > 0) {
    return; // Already loaded
  }
  
  try {
    const response = await fetch('/files/rules/pay-scale-rules/sixth/fixation-tables.json');
    fixationTables = await response.json();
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

function getValidBasicPayAmounts(scaleNo: string): number[] | null {
  const scaleData = fixationTables[scaleNo];
  if (!scaleData || !scaleData.entries || scaleData.entries.length === 0) {
    return null;
  }

  // Get unique basic pay amounts and sort them
  const basicPays = Array.from(new Set(scaleData.entries.map(entry => entry.basicPay)));
  return basicPays.sort((a, b) => a - b);
}

function calculateFixation(tableNo: string, basicPay: number): PayFixationResult | null {
  const sixthPayTable = fixationTables[tableNo];
  if (!sixthPayTable || !sixthPayTable.entries) {
    return null;
  }

  // Find exact match or closest lower match in Sixth Pay table
  let match = sixthPayTable.entries.find(row => row.basicPay === basicPay);
  
  if (!match) {
    const lowerEntries = sixthPayTable.entries.filter(row => row.basicPay <= basicPay);
    if (lowerEntries.length > 0) {
      const sorted = lowerEntries.sort((a, b) => b.basicPay - a.basicPay);
      match = sorted[0];
    }
  }

  if (!match) {
    return null;
  }

  return {
    basicPay: match.basicPay,
    revisedPay: match.revisedPay,
    gradePay: match.gradePay,
    totalPay: match.totalPay,
    revisedScaleNo: tableNo
  };
}

export default function SixthPayCommissionCalculator() {
  const [scaleNo, setScaleNo] = useState("1");
  const [basicPay, setBasicPay] = useState("");
  const [scalesLoaded, setScalesLoaded] = useState(false);
  const [availableScales, setAvailableScales] = useState<string[]>([]);
  const [tablesSectionVisible, setTablesSectionVisible] = useState(false);
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set());
  const tablesSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadFixationTables().then(() => {
      const scales = Object.keys(fixationTables).sort((a, b) => parseInt(a) - parseInt(b));
      setAvailableScales(scales);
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

    const calculation = useMemo(() => {
      const basicPayNum = parseFloat(basicPay);

    if (!scaleNo) {
      return { error: "Please select a pay scale number.", result: null };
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
          <h1>Sixth Pay Commission Pay Fixation Calculator</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Calculate your pay fixation under the Sixth Pay Commission for Rajasthan government employees. Enter the pay scale/table number and basic pay as on 01.09.2006 to get your Running Pay Band and Grade Pay.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-5 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ This calculator is based on the {" "}
            <a href="/files/rules/pay-scale-rules/sixth/RCS_RevisedPayRules2008.pdf" className="font-bold underline">
              Rajasthan Civil Services (Revised Pay Rules) 2008
            </a>
            {" "} - Schedule III (Fixation of Pay in Running Pay Band and Grade Pay)
          </p>
        </div>

        <div className="not-prose space-y-4">
          <h3 className="text-xl font-bold mb-4 text-gray-900 dark:text-gray-50">Pay Details as on 01.09.2006</h3>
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
                  availableScales.map((key) => {
                    const tableData = fixationTables[key];
                    const existingScale = tableData.existingScale || key;
                    return (
                      <option key={key} value={key}>
                        Existing Scale {existingScale} (Table {key}: {tableData.range})
                      </option>
                    );
                  })
                ) : (
                  <option>Loading tables...</option>
                )}
              </select>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                Select the Sixth Pay table number
              </p>
            </div>

            <div className="relative">
              <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
                Basic Pay (01.09.2006) <span className="text-red-500">*</span>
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
                required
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
                <p className="text-gray-600 dark:text-gray-300 font-medium mb-2">TOTAL PAY (Running Pay Band + Grade Pay)</p>
                <h2 className="text-4xl sm:text-5xl font-bold text-green-700 dark:text-green-300">
                  {formatCurrency(calculation.result.totalPay)}
                </h2>
                <p className="text-gray-600 dark:text-gray-300 mt-3">
                  Table {calculation.result.revisedScaleNo} | Running Pay Band: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.revisedPay)}</span> + Grade Pay: <span className="font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.gradePay)}</span>
                </p>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Basic Pay (01.09.06)</p>
                  <p className="text-2xl font-bold text-gray-900 dark:text-gray-50">{formatCurrency(calculation.result.basicPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">From Table {scaleNo}</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Running Pay Band</p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{formatCurrency(calculation.result.revisedPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Revised pay in pay band</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Grade Pay</p>
                  <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{formatCurrency(calculation.result.gradePay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Fixed based on scale</p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 font-semibold uppercase mb-1">Total Pay</p>
                  <p className="text-2xl font-bold text-green-600 dark:text-green-400">{formatCurrency(calculation.result.totalPay)}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">Running Pay Band + Grade Pay</p>
                </div>
              </div>
            </section>
          )
        )}

        {/* Information Cards */}
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
          <div className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950 dark:to-orange-950 p-6 border-2 border-amber-300 dark:border-amber-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">📋 About Sixth Pay Commission</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              The Sixth Pay Commission introduced the Running Pay Band + Grade Pay system for Rajasthan state government employees with effect from 01.09.2006. This replaced the traditional pay scale system.
            </p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 p-6 border-2 border-purple-300 dark:border-purple-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">💡 How to Use</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Select the appropriate pay scale/table number from the Sixth Pay Commission pay rules and enter the basic pay as on 01.09.2006. The calculator will show your revised pay in the running pay band, grade pay, and total pay.
            </p>
          </div>
        </div>

        {/* Sixth Pay Fixation Tables */}
        {scalesLoaded && Object.keys(fixationTables).length > 0 && (
          <div className="not-prose mt-8" ref={tablesSectionRef}>
            <h2 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50">Sixth Pay Commission Fixation Tables (Schedule III)</h2>
            <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
              Amounts in ₹ (Indian Rupees)
            </p>
            {tablesSectionVisible ? (
              <div className="space-y-3">
                {Object.entries(fixationTables)
                  .sort(([a], [b]) => parseInt(a) - parseInt(b))
                  .map(([tableNo, tableData]) => {
                    const isExpanded = expandedTables.has(tableNo);
                    const totalEntries = tableData.entries.length;
                    const displayEntries = isExpanded ? tableData.entries : tableData.entries.slice(0, 5);

                    return (
                      <div key={tableNo} className="rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden">
                        <div className="bg-indigo-500 dark:bg-indigo-700 text-white px-3 py-1.5 text-center font-bold text-sm">
                          Table {tableNo}
                        </div>
                        <div className="bg-blue-600 dark:bg-blue-800 text-white px-2 py-2 grid grid-cols-2 items-center">
                          <div>
                            <p className="text-xs">Existing Scale: {tableData.existingScale ?? tableNo}</p>
                            <p className="text-xs">Original: {tableData.range}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs">Revised Scale: {tableData.revisedScale}</p>
                            <p className="text-xs">Revised: {tableData.revisedRange}</p>
                            <p className="text-xs">Grade Pay: ₹{tableData.gradePay}</p>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="border-collapse text-xs w-full">
                            <thead className="bg-gray-200 dark:bg-gray-700">
                              <tr>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Basic Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Revised Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Grade Pay</th>
                                <th className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-semibold text-xs">Total Pay</th>
                              </tr>
                            </thead>
                            <tbody>
                              {displayEntries.map((entry, idx) => (
                                <tr
                                  key={idx}
                                  className={`${
                                    idx % 2 === 0
                                      ? 'bg-white dark:bg-gray-900'
                                      : 'bg-gray-50 dark:bg-gray-800'
                                  }`}
                                >
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.basicPay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.revisedPay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                    {entry.gradePay.toLocaleString('en-IN')}
                                  </td>
                                  <td className="border border-gray-300 dark:border-gray-600 px-1 py-0.5 text-center font-mono text-xs font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                                    {entry.totalPay.toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {totalEntries > 5 && (
                          <button
                            onClick={() => toggleTableExpanded(tableNo)}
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
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-2">
              * Shows pay fixation entries: Basic Pay | Revised Pay (Running Pay Band) | Grade Pay | Total Pay
            </p>
          </div>
        )}

        <div className="not-prose rounded-xl bg-gray-50 dark:bg-gray-900 p-6 border border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">⚠️ Disclaimer</h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            This calculator is provided for informational purposes only. The calculations are based on Schedule III of the Rajasthan Civil Services (Revised Pay Rules) 2008. For official verification, please refer to the actual government orders and consult your pay fixation authority.
          </p>
        </div>


      </div>
    </article>
  );
}
