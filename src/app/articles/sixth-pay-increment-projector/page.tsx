"use client";

import { useMemo, useState } from "react";
import { formatCurrency } from "@/lib/format";

type IncrementRow = {
  year: number;
  openingTotalPay: number;
  incrementRaw: number;
  incrementRounded: number;
  closingTotalPay: number;
};

function calculateRoundedIncrement(totalPay: number): number {
  const value = totalPay * 0.03;
  return Math.floor(value / 10) * 10 + (value % 10 >= 0.5 ? 10 : 0);
}

function buildIncrementProjection(openingTotalPay: number): IncrementRow[] {
  const rows: IncrementRow[] = [];
  let currentPay = openingTotalPay;

  for (let year = 1; year <= 10; year++) {
    const incrementRaw = currentPay * 0.03;
    const incrementRounded = calculateRoundedIncrement(currentPay);
    const closingPay = currentPay + incrementRounded;

    rows.push({
      year,
      openingTotalPay: currentPay,
      incrementRaw,
      incrementRounded,
      closingTotalPay: closingPay,
    });

    currentPay = closingPay;
  }

  return rows;
}

export default function SixthPayIncrementProjector() {
  const [totalPay, setTotalPay] = useState("");

  const projection = useMemo(() => {
    const pay = Number(totalPay);
    if (!totalPay || isNaN(pay) || pay <= 0) return [];
    return buildIncrementProjection(pay);
  }, [totalPay]);

  return (
    <article className="prose prose-sm sm:prose-base prose-slate dark:prose-invert max-w-4xl mx-auto">
      <div className="space-y-2">
        <div>
          <h1>Sixth Pay Commission — 10 Year Increment Projector</h1>
          <p className="text-gray-600 dark:text-gray-400">
            Enter your current <strong>Total Pay (Basic Pay + Grade Pay)</strong> to see the next 10 annual increments at 3% each, as per the Sixth Pay Commission formula. Each row shows both the raw 3% value and the rounded-off value.
          </p>
        </div>

        <div className="not-prose rounded-xl bg-blue-50 dark:bg-blue-950 border-l-4 border-blue-500 p-3 shadow-md">
          <p className="text-blue-900 dark:text-blue-100 font-medium text-base">
            ℹ️ Formula: Annual increment = 3% of Total Pay, rounded up to the nearest ₹10 (i.e., if the fraction is ₹0.5 or more, it rounds up to the next ₹10).
          </p>
        </div>

        <div className="not-prose space-y-1">
          <div className="min-w-0 w-full">
            <label htmlFor="total-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Current Total Pay <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium text-lg">₹</span>
              <input
                id="total-pay"
                type="text"
                inputMode="numeric"
                value={totalPay}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === "") { setTotalPay(""); return; }
                  if (!/^\d+$/.test(value)) return;
                  setTotalPay(value);
                }}
                placeholder="Enter your current total pay"
                className="w-full px-3 py-3 pl-10 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
              />
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Total Pay = Basic Pay (Running Pay Band) + Grade Pay
            </p>
          </div>
        </div>

        {projection.length > 0 && (
          <section className="not-prose space-y-2">
            {/* Increment Table */}
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-2 shadow-md">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between mb-1">
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50">Next 10 Annual Increments</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Each row shows the raw 3% value alongside the official rounded-off figure.</p>
                </div>
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">{projection.length} increments</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                      <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-center font-semibold">#</th>
                      <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Opening Total Pay</th>
                      <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">3% (Raw)</th>
                      <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">3% (Rounded to ₹10)</th>
                      <th className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-semibold">Closing Total Pay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projection.map((row, index) => (
                      <tr key={row.year} className={index % 2 === 0 ? "bg-white dark:bg-gray-900" : "bg-gray-50 dark:bg-gray-800"}>
                        <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-center font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">
                          {row.year}
                        </td>
                        <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-800 dark:text-gray-200 whitespace-nowrap">
                          {formatCurrency(row.openingTotalPay)}
                        </td>
                        <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono text-gray-600 dark:text-gray-400 whitespace-nowrap">
                          ₹{row.incrementRaw.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                          {formatCurrency(row.incrementRounded)}
                        </td>
                        <td className="border border-gray-200 dark:border-gray-700 px-3 py-0.5 text-right font-mono font-bold text-green-700 dark:text-green-300 whitespace-nowrap">
                          {formatCurrency(row.closingTotalPay)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Formula Breakdown */}
            <div className="rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950 dark:to-indigo-950 border border-blue-200 dark:border-blue-800 p-4 shadow-md">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-2 flex items-center gap-2">
                <span>📐</span> Formula for Each Increment
              </h3>
              <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                <p className="font-medium">1. Raw 3% = Current Total Pay × 0.03</p>
                <p className="font-medium">2. Round up to nearest ₹10: <code className="bg-white dark:bg-gray-800 px-2 py-0.5 rounded text-xs font-mono">Math.floor(raw / 10) {'×'} 10 + (fraction {'>='} 0.5 ? 10 : 0)</code></p>
                <p>3. New Total Pay = Current Total Pay + Rounded Increment</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">This process repeats for each of the 10 years, using each previous closing total pay as the new base.</p>
              </div>
            </div>
          </section>
        )}

        {/* Information Cards */}
        <div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-3 mt-5">
          <div className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950 dark:to-orange-950 p-4 border-2 border-amber-300 dark:border-amber-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-1">📋 About Sixth Pay Increments</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Under the Sixth Pay Commission, annual increments are granted on 1st July each year at 3% of the total pay (Basic Pay + Grade Pay). The increment is rounded up to the next ₹10.
            </p>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950 p-4 border-2 border-purple-300 dark:border-purple-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-1">💡 How to Use</h3>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Enter your current Total Pay (Basic Pay in the running pay band + Grade Pay) in the input field. The calculator will project the next 10 annual increments, showing you both the raw 3% value and the officially rounded figure.
            </p>
          </div>
        </div>

        <div className="not-prose rounded-xl bg-gray-50 dark:bg-gray-900 p-6 border border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-bold text-gray-900 dark:text-gray-50 mb-3">⚠️ Disclaimer</h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            This calculator is provided for informational purposes only. The calculations are based on the Sixth Pay Commission increment formula as per the Rajasthan Civil Services (Revised Pay Rules) 2008. Actual increments may vary based on government orders and individual circumstances.
          </p>
        </div>
      </div>
    </article>
  );
}