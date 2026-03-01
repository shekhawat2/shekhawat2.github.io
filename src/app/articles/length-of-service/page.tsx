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

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate() + 1; // +1 to include both joining and retirement dates

  if (days < 0) {
    const previousMonthLastDate = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
    days += previousMonthLastDate;
    months -= 1;
  }

  if (months < 0) {
    months += 12;
    years -= 1;
  }

  const millisecondsInDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.floor((end.getTime() - start.getTime()) / millisecondsInDay) + 1; // +1 for inclusive counting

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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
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
              <div className="rounded-xl bg-white dark:bg-gray-900 p-6 border border-purple-200 dark:border-purple-800 shadow-md hover:shadow-lg transition-shadow duration-300">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-3">
                  Total Days
                </p>
                <p className="text-3xl font-bold text-purple-600 dark:text-purple-300 font-mono">
                  {calculation.result.totalDays}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-3">
                  {calculation.result.totalDays.toLocaleString()} complete {calculation.result.totalDays === 1 ? 'day' : 'days'} of service
                </p>
              </div>
            </div>
          </section>
        )
      )}
    </article>
  );
}
