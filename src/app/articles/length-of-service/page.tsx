"use client";

import { useMemo, useState } from "react";

type ServiceLength = {
  years: number;
  months: number;
  days: number;
  totalDays: number;
};

function parseLocalDate(value: string): Date | null {
  if (!value) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) {
    return null;
  }

  return new Date(year, month - 1, day);
}

function getServiceLength(startDate: Date, endDate: Date): ServiceLength {
  const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());

  // Step 1: Calculate remaining days in the start month
  const daysInStartMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const remainingDaysInStartMonth = daysInStartMonth - start.getDate() + 1;

  // Step 2: Calculate complete months from (start month + 1) to (end month - 1)
  let monthCount = 0;
  let tempYear = start.getFullYear();
  let tempMonth = start.getMonth() + 1;

  // Count months until we reach the end month
  while (tempYear < end.getFullYear() || (tempYear === end.getFullYear() && tempMonth < end.getMonth())) {
    monthCount++;
    tempMonth++;
    if (tempMonth > 11) {
      tempMonth = 0;
      tempYear++;
    }
  }

  let years = Math.floor(monthCount / 12);
  let months = monthCount % 12;

  // Step 3: Add the end month if we've reached it
  months += 1;
  if (months >= 12) {
    years += 1;
    months = 0;
  }

  // Days calculation: remaining days from start month + extra days from end month if not complete
  const daysInEndMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  let days = remainingDaysInStartMonth;

  // If end date is not the last day of the month, add those extra days
  if (end.getDate() < daysInEndMonth) {
    days += end.getDate();
    // Normalize: if days exceed days in end month, convert to extra month
    if (days > daysInEndMonth) {
      months += 1;
      days -= daysInEndMonth;
      if (months >= 12) {
        years += 1;
        months = 0;
      }
    }
  }

  const millisecondsInDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.floor((end.getTime() - start.getTime()) / millisecondsInDay) + 1;

  return { years, months, days, totalDays };
}

function getTodayInInputFormat() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function LengthOfServicePage() {
  const [joiningDateInput, setJoiningDateInput] = useState("");
  const [retirementDateInput, setRetirementDateInput] = useState(getTodayInInputFormat());

  const calculation = useMemo(() => {
    const joiningDate = parseLocalDate(joiningDateInput);
    const retirementDate = parseLocalDate(retirementDateInput);

    if (!joiningDate || !retirementDate) {
      return { error: "Please select both joining date and retirement date.", result: null as ServiceLength | null };
    }

    if (retirementDate < joiningDate) {
      return { error: "Retirement date cannot be earlier than joining date.", result: null as ServiceLength | null };
    }

    return { error: "", result: getServiceLength(joiningDate, retirementDate) };
  }, [joiningDateInput, retirementDateInput]);

  return (
    <article className="max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-3">Length of Service Calculator</h1>
        <p className="text-lg text-gray-600 dark:text-gray-400">
          Calculate the total service length by entering an employee&apos;s joining date and retirement or end date.
        </p>
      </div>

      <div className="not-prose mb-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          {/* Date of Joining Input */}
          <div className="relative">
            <div className="relative group">
              <input
                id="joining-date"
                type="date"
                value={joiningDateInput}
                onChange={(event) => setJoiningDateInput(event.target.value)}
                className="w-full px-0 py-4 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-all duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none"
                style={{
                  colorScheme: 'light dark',
                }}
              />
              <label
                htmlFor="joining-date"
                className="absolute left-0 -top-6 text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 transition-all duration-300"
              >
                Date of Joining
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-all duration-300"></div>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">When the employee joined the organization</p>
          </div>

          {/* Retirement / End Date Input */}
          <div className="relative">
            <div className="relative group">
              <input
                id="retirement-date"
                type="date"
                value={retirementDateInput}
                onChange={(event) => setRetirementDateInput(event.target.value)}
                className="w-full px-0 py-4 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-all duration-300 focus:border-indigo-600 dark:focus:border-indigo-400 focus:border-b-4 appearance-none"
                style={{
                  colorScheme: 'light dark',
                }}
              />
              <label
                htmlFor="retirement-date"
                className="absolute left-0 -top-6 text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 transition-all duration-300"
              >
                Retirement / End Date
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300 w-0 group-focus-within:w-full transition-all duration-300"></div>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">When the employee retired or ended service</p>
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
          <section className="not-prose rounded-xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950 dark:via-indigo-950 dark:to-purple-950 border border-blue-200 dark:border-blue-800 px-6 sm:px-8 py-8 shadow-lg">
            <h2 className="text-2xl font-bold mb-8 text-gray-900 dark:text-gray-50 flex items-center gap-2">
              <span className="text-2xl">📊</span>
              Service Length Details
            </h2>
            <div className="grid grid-cols-1 gap-6">
              <div className="rounded-xl bg-white dark:bg-gray-900 p-6 border border-blue-200 dark:border-blue-800 shadow-md hover:shadow-lg transition-shadow duration-300">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-3">
                  Service Duration
                </p>
                <p className="text-3xl font-bold text-blue-600 dark:text-blue-300 font-mono">
                  {calculation.result.years}y {calculation.result.months}m {calculation.result.days}d
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
                  {calculation.result.years} {calculation.result.years === 1 ? 'year' : 'years'}, {calculation.result.months} {calculation.result.months === 1 ? 'month' : 'months'}, {calculation.result.days} {calculation.result.days === 1 ? 'day' : 'days'}
                </p>
              </div>
            </div>
          </section>
        )
      )}

      {/* Hindi Information Section */}
      <div className="not-prose mt-12 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-6 sm:p-8">
        <h3 className="text-2xl font-bold mb-6 text-amber-900 dark:text-amber-100 flex items-center gap-2">
          <span className="text-2xl">📚</span>
          सेवा अवधि की गणना कैसे होती है?
        </h3>
        
        <div className="space-y-4 text-amber-900 dark:text-amber-100">
          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">✓ गणना की विधि:</h4>
            <p className="text-base mb-4 leading-relaxed">
              सेवा की अवधि को <span className="font-semibold">साल, महीने और दिन</span> के रूप में मापा जाता है। इसकी गणना इस प्रकार होती है:
            </p>
            <ol className="space-y-2 list-decimal list-inside">
              <li className="text-base">नियुक्ति वाले महीने के शेष दिन गिनें</li>
              <li className="text-base">बीच के सभी पूरे महीने जोड़ें</li>
              <li className="text-base">सेवा निवृत्ति वाले माह के दिन जोड़ें (यदि पूरा महीना न हो तो केवल निर्धारित तारीख तक के दिन)</li>
            </ol>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">📌 उदाहरण के साथ समझें:</h4>
            <div className="space-y-3 mb-4 bg-blue-50 dark:bg-blue-900 p-3 rounded">
              <p className="text-base">
                <span className="font-semibold">नियुक्ति की तारीख:</span> 15 जनवरी 2015
              </p>
              <p className="text-base">
                <span className="font-semibold">सेवा निवृत्ति की तारीख:</span> 28 फरवरी 2025
              </p>
              <hr className="border-blue-200 dark:border-blue-700 my-2" />
              <p className="text-base text-sm">
                <span className="font-semibold">गणना:</span>
              </p>
              <ul className="list-disc list-inside text-sm space-y-1 ml-2">
                <li>जनवरी में शेष दिन: 31 - 15 + 1 = <span className="font-semibold">17 दिन</span></li>
                <li>बीच के महीने: Feb 2015 से Jan 2025 = <span className="font-semibold">10 साल (120 महीने)</span></li>
                <li>फरवरी 2025 पूरा महीना है (28 तारीख तक) = <span className="font-semibold">1 महीना</span></li>
              </ul>
            </div>
            <p className="text-base font-semibold bg-green-100 dark:bg-green-900 px-3 py-2 rounded text-green-900 dark:text-green-100">
              ✓ परिणाम: 10 साल, 1 महीना, 17 दिन
            </p>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">💡 याद रखने वाली बातें:</h4>
            <ul className="space-y-2 list-disc list-inside">
              <li className="text-base">नियुक्ति की तारीख और सेवा निवृत्ति की तारीख <span className="font-semibold">दोनों शामिल</span> होती हैं</li>
              <li className="text-base">परिणाम <span className="font-semibold">Y (साल), M (महीना), D (दिन)</span> के रूप में दिया जाता है</li>
              <li className="text-base">यह कैलकुलेटर सही और तेजी से परिणाम देता है</li>
            </ul>
          </div>
        </div>
      </div>
    </article>
  );
}
