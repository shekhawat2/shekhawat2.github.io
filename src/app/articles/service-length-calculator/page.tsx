"use client";

import { useMemo, useState, useRef } from "react";
import { formatMonthName } from "@/lib/time";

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

  // Parse DD/MM/YYYY format
  const [day, month, year] = value.split("/").map(Number);
  if (!year || !month || !day) {
    return null;
  }

  // Validate ranges
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const parsedDate = new Date(year, month - 1, day);
  if (
    parsedDate.getFullYear() !== year ||
    parsedDate.getMonth() !== month - 1 ||
    parsedDate.getDate() !== day
  ) {
    return null;
  }

  return parsedDate;
}

function getServiceLength(startDate: Date, endDate: Date): ServiceLength {
  const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());

  const millisecondsInDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.floor((end.getTime() - start.getTime()) / millisecondsInDay) + 1;

  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return { years: 0, months: 0, days: totalDays, totalDays };
  }

  const daysInStartMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const daysInEndMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();

  let days = daysInStartMonth - start.getDate() + 1;
  let totalMonths = 0;

  const monthCursor = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  const endMonthStart = new Date(end.getFullYear(), end.getMonth(), 1);

  while (monthCursor < endMonthStart) {
    totalMonths += 1;
    monthCursor.setMonth(monthCursor.getMonth() + 1);
  }

  if (end.getDate() === daysInEndMonth) {
    totalMonths += 1;
  } else {
    days += end.getDate();
  }

  if (start.getDate() === 1 && days >= daysInStartMonth) {
    days -= daysInStartMonth;
    totalMonths += 1;
  }

  if (days >= 30) {
    const extraMonthsFromDays = Math.floor(days / 30);
    totalMonths += extraMonthsFromDays;
    days = days % 30;
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  return { years, months, days, totalDays };
}

function getTodayInInputFormat() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${day}/${month}/${year}`;
}

function formatDateInput(value: string, previousValue?: string): string {
  // Remove all non-numeric characters
  const numbers = value.replace(/\D/g, "");
  
  // Limit to 8 digits (DDMMYYYY)
  const limited = numbers.slice(0, 8);
  
  // Detect if user is deleting by comparing raw input lengths
  const isDeleting = value.length < (previousValue?.length || 0);
  
  // Add slashes with trailing slash after 2nd and 4th digit, but not when deleting
  if (limited.length > 4) {
    return `${limited.slice(0, 2)}/${limited.slice(2, 4)}/${limited.slice(4)}`;
  } else if (limited.length === 4) {
    return isDeleting ? `${limited.slice(0, 2)}/${limited.slice(2)}` : `${limited.slice(0, 2)}/${limited.slice(2)}/`;
  } else if (limited.length > 2) {
    return `${limited.slice(0, 2)}/${limited.slice(2)}`;
  } else if (limited.length === 2) {
    return isDeleting ? limited : `${limited}/`;
  } else {
    return limited;
  }
}

export default function LengthOfServicePage() {
  const [joiningDateInput, setJoiningDateInput] = useState("");
  const [joiningTime, setJoiningTime] = useState<"before-noon" | "after-noon">("before-noon");
  const [retirementDateInput, setRetirementDateInput] = useState(getTodayInInputFormat());
  const [joiningDateError, setJoiningDateError] = useState("");
  const [retirementDateError, setRetirementDateError] = useState("");
  
  const joiningDatePickerRef = useRef<HTMLInputElement>(null);
  const retirementDatePickerRef = useRef<HTMLInputElement>(null);
  const joiningInputRef = useRef<HTMLInputElement>(null);
  const retirementInputRef = useRef<HTMLInputElement>(null);

  const validateDateInput = (value: string): string => {
    if (!value) return "";
    
    const parts = value.split("/");
    
    if (parts.length !== 3) {
      return "Use format DD/MM/YYYY";
    }
    
    const [dayStr, monthStr, yearStr] = parts;
    
    // Check format: DD must be 2 chars, MM must be 2 chars, YYYY must be 4 chars
    if (dayStr.length !== 2) {
      return "Day (DD) must be 2 characters";
    }
    
    if (monthStr.length !== 2) {
      return "Month (MM) must be 2 characters";
    }
    
    if (yearStr.length !== 4) {
      return "Year (YYYY) must be 4 characters";
    }
    
    const [day, month, year] = [dayStr, monthStr, yearStr].map(Number);
    
    if (day < 1) {
      return "Day must be at least 01";
    }
    
    if (month > 12 || month < 1) {
      return "Month must be between 01 and 12";
    }
    
    // Get the actual number of days in the given month/year
    const daysInMonth = new Date(year, month, 0).getDate();
    
    if (day > daysInMonth) {
      return `Day must be between 01 and ${daysInMonth} for ${formatMonthName(new Date(year, month - 1, 1))}`;
    }
    
    const parsedDate = new Date(year, month - 1, day);
    if (
      parsedDate.getFullYear() !== year ||
      parsedDate.getMonth() !== month - 1 ||
      parsedDate.getDate() !== day
    ) {
      return "Invalid date";
    }
    
    return "";
  };

  const handleDateChange = (value: string, previousValue: string, inputRef: React.RefObject<HTMLInputElement | null>) => {
    const cursorPosition = inputRef.current?.selectionStart || 0;
    const formatted = formatDateInput(value, previousValue);
    
    // Update state
    inputRef.current?.focus();
    
    // Restore cursor position after state update
    setTimeout(() => {
      if (inputRef.current) {
        // Adjust cursor position based on formatting changes
        const diff = formatted.length - value.length;
        const newPosition = Math.min(cursorPosition + diff, formatted.length);
        inputRef.current.setSelectionRange(newPosition, newPosition);
      }
    }, 0);
    
    return formatted;
  };

  const calculation = useMemo(() => {
    // Check format: DD/MM/YYYY (exactly 10 characters)
    const isValidFormat = (dateStr: string) => {
      if (dateStr.length !== 10) return false;
      const parts = dateStr.split("/");
      if (parts.length !== 3) return false;
      const [day, month, year] = parts;
      return day.length === 2 && month.length === 2 && year.length === 4;
    };

    if (!isValidFormat(joiningDateInput) || !isValidFormat(retirementDateInput)) {
      return { error: "Please enter both dates in DD/MM/YYYY format.", result: null as ServiceLength | null, breakdown: null };
    }

    const joiningDate = parseLocalDate(joiningDateInput);
    const retirementDate = parseLocalDate(retirementDateInput);

    if (!joiningDate || !retirementDate) {
      return { error: "Please enter valid dates.", result: null as ServiceLength | null, breakdown: null };
    }

    if (retirementDate < joiningDate) {
      return { error: "Retirement date cannot be earlier than joining date.", result: null as ServiceLength | null, breakdown: null };
    }

    const effectiveJoiningDate = new Date(joiningDate.getFullYear(), joiningDate.getMonth(), joiningDate.getDate());
    if (joiningTime === "after-noon") {
      effectiveJoiningDate.setDate(effectiveJoiningDate.getDate() + 1);
    }

    if (retirementDate < effectiveJoiningDate) {
      return {
        error: "With 'After Noon' joining, retirement/end date must be on or after the next day.",
        result: null as ServiceLength | null,
        breakdown: null,
      };
    }

    const result = getServiceLength(effectiveJoiningDate, retirementDate);
    
    // Generate breakdown
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const daysInStartMonth = new Date(effectiveJoiningDate.getFullYear(), effectiveJoiningDate.getMonth() + 1, 0).getDate();
    const daysInEndMonth = new Date(retirementDate.getFullYear(), retirementDate.getMonth() + 1, 0).getDate();
    const remainingDaysInStartMonth = daysInStartMonth - effectiveJoiningDate.getDate() + 1;
    
    // Calculate actual days in end month for display
    const isEndMonthComplete = retirementDate.getDate() === daysInEndMonth;
    const endMonthDays = isEndMonthComplete ? 0 : retirementDate.getDate();

    let rawLeftoverDays = remainingDaysInStartMonth + (isEndMonthComplete ? 0 : endMonthDays);
    if (effectiveJoiningDate.getDate() === 1 && rawLeftoverDays >= daysInStartMonth) {
      rawLeftoverDays -= daysInStartMonth;
    }
    const convertedMonthFromDays = rawLeftoverDays >= 30;
    
    const breakdown = {
      startMonth: monthNames[effectiveJoiningDate.getMonth()],
      startYear: effectiveJoiningDate.getFullYear(),
      endMonth: monthNames[retirementDate.getMonth()],
      endYear: retirementDate.getFullYear(),
      remainingDaysInStartMonth,
      daysInStartMonth,
      startDay: effectiveJoiningDate.getDate(),
      originalStartDay: joiningDate.getDate(),
      originalStartMonth: monthNames[joiningDate.getMonth()],
      originalStartYear: joiningDate.getFullYear(),
      excludedJoiningDay: joiningTime === "after-noon",
      endMonthDays,
      isEndMonthComplete,
      rawLeftoverDays,
      convertedMonthFromDays,
    };

    return { error: "", result, breakdown };
  }, [joiningDateInput, joiningTime, retirementDateInput]);

  return (
    <article className="max-w-4xl mx-auto px-2 sm:px-0">
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-3">Service Length Calculator</h1>
        <p className="text-lg text-gray-600 dark:text-gray-400">
          Calculate the total service length by entering an employee&apos;s joining date and retirement or end date.
        </p>
      </div>

      <div className="not-prose mb-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
          {/* Date of Joining Input */}
          <div className="relative">
            <div className="relative group">
              <input
                ref={joiningInputRef}
                id="joining-date"
                type="text"
                value={joiningDateInput}
                onChange={(event) => setJoiningDateInput(handleDateChange(event.target.value, joiningDateInput, joiningInputRef))}
                onBlur={() => setJoiningDateError(validateDateInput(joiningDateInput))}
                onFocus={() => setJoiningDateError("")}
                placeholder="DD/MM/YYYY"
                maxLength={10}
                className="w-full px-0 py-4 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(17_24_39)_inset] [&:-webkit-autofill]:bg-transparent"
              />
              <input
                ref={joiningDatePickerRef}
                type="date"
                className="absolute opacity-0 w-0 h-0 pointer-events-none"
                onChange={(event) => {
                  if (event.target.value) {
                    const [year, month, day] = event.target.value.split("-");
                    setJoiningDateInput(`${day}/${month}/${year}`);
                  }
                }}
                style={{ colorScheme: 'light dark' }}
              />
              <button
                type="button"
                onClick={() => joiningDatePickerRef.current?.showPicker?.()}
                className="absolute right-0 bottom-4 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                aria-label="Open calendar"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <label
                htmlFor="joining-date"
                className="absolute left-0 -top-6 text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Date of Joining
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            {joiningDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2 font-medium">⚠️ {joiningDateError}</p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">When the employee joined the organization</p>
            )}
          </div>

          {/* Joining Time Input */}
          <div className="relative">
            <div className="relative group">
              <label
                htmlFor="joining-time"
                className="absolute left-0 -top-6 text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Joining Time
              </label>
              <select
                id="joining-time"
                value={joiningTime}
                onChange={(event) => setJoiningTime(event.target.value as "before-noon" | "after-noon")}
                className="w-full px-3 py-3 pr-8 bg-white dark:bg-gray-900 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-colors duration-300 focus:border-cyan-600 dark:focus:border-cyan-400 appearance-none"
                style={{ colorScheme: "light dark" }}
              >
                <option value="before-noon" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">Before Noon</option>
                <option value="after-noon" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">After Noon</option>
              </select>
              <div className="pointer-events-none absolute right-0 bottom-4 text-gray-500 dark:text-gray-400">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-cyan-600 to-cyan-400 dark:from-cyan-400 dark:to-cyan-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
              If after noon is selected, joining date is excluded from service length
            </p>
          </div>

          {/* Retirement / End Date Input */}
          <div className="relative">
            <div className="relative group">
              <input
                ref={retirementInputRef}
                id="retirement-date"
                type="text"
                value={retirementDateInput}
                onChange={(event) => setRetirementDateInput(handleDateChange(event.target.value, retirementDateInput, retirementInputRef))}
                onBlur={() => setRetirementDateError(validateDateInput(retirementDateInput))}
                onFocus={() => setRetirementDateError("")}
                placeholder="DD/MM/YYYY"
                maxLength={10}
                className="w-full px-0 py-4 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none transition-[border-color,border-width] duration-300 focus:border-indigo-600 dark:focus:border-indigo-400 focus:border-b-4 appearance-none [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(17_24_39)_inset] [&:-webkit-autofill]:bg-transparent"
              />
              <input
                ref={retirementDatePickerRef}
                type="date"
                className="absolute opacity-0 w-0 h-0 pointer-events-none"
                onChange={(event) => {
                  if (event.target.value) {
                    const [year, month, day] = event.target.value.split("-");
                    setRetirementDateInput(`${day}/${month}/${year}`);
                  }
                }}
                style={{ colorScheme: 'light dark' }}
              />
              <button
                type="button"
                onClick={() => retirementDatePickerRef.current?.showPicker?.()}
                className="absolute right-0 bottom-4 text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                aria-label="Open calendar"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <label
                htmlFor="retirement-date"
                className="absolute left-0 -top-6 text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400"
              >
                Retirement / End Date
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            {retirementDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2 font-medium">⚠️ {retirementDateError}</p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">When the employee retired or ended service</p>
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
          <section className="not-prose rounded-xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950 dark:via-indigo-950 dark:to-purple-950 border border-blue-200 dark:border-blue-800 px-6 sm:px-8 py-8 shadow-lg">
            <h2 className="text-2xl font-bold mb-8 text-gray-900 dark:text-gray-50 flex items-center gap-2">
              <span className="text-2xl">📊</span>
              Service Length Details
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-xl bg-white dark:bg-gray-900 p-6 border border-blue-200 dark:border-blue-800 shadow-md hover:shadow-lg transition-shadow duration-300">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-3">
                  Service Duration
                </p>
                <p className="text-3xl font-bold text-blue-600 dark:text-blue-300 font-mono">
                  {calculation.result.years}y {calculation.result.months}m {calculation.result.days}d
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-gray-900 p-6 border border-blue-200 dark:border-blue-800 shadow-md">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-3">
                  Calculation Breakdown
                </p>
                {calculation.breakdown && (
                  <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                    <p>
                      <span className="font-medium">Remaining days in {calculation.breakdown.startMonth} {calculation.breakdown.startYear}:</span>
                      <br />
                      {calculation.breakdown.excludedJoiningDay && (
                        <>
                          Original joining date {calculation.breakdown.originalStartDay} {calculation.breakdown.originalStartMonth} {calculation.breakdown.originalStartYear} excluded (after noon), effective start date is day {calculation.breakdown.startDay}.
                          <br />
                        </>
                      )}
                      {calculation.breakdown.daysInStartMonth} - {calculation.breakdown.startDay} + 1 = <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.remainingDaysInStartMonth} days</span>
                    </p>
                    <p>
                      <span className="font-medium">Full years and months in between:</span>
                      <br />
                      <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.years} {calculation.result.years === 1 ? 'year' : 'years'} {calculation.result.months} {calculation.result.months === 1 ? 'month' : 'months'}</span>
                    </p>
                    <p>
                      <span className="font-medium">Days in {calculation.breakdown.endMonth} {calculation.breakdown.endYear}:</span>
                      <br />
                      {calculation.breakdown.isEndMonthComplete ? (
                        <span className="font-bold text-blue-600 dark:text-blue-300">Full month (counted above)</span>
                      ) : (
                        <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.endMonthDays} {calculation.breakdown.endMonthDays === 1 ? 'day' : 'days'}</span>
                      )}
                    </p>
                    <hr className="border-gray-200 dark:border-gray-700 my-2" />
                    <p>
                      <span className="font-medium">Total leftover days:</span>
                      <br />
                      {calculation.breakdown.convertedMonthFromDays ? (
                        <>
                          {calculation.breakdown.rawLeftoverDays} days = 30 days + {calculation.result.days} {calculation.result.days === 1 ? 'day' : 'days'} (1 month counted above)
                        </>
                      ) : calculation.breakdown.isEndMonthComplete ? (
                        <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.days} {calculation.result.days === 1 ? 'day' : 'days'}</span>
                      ) : (
                        <>
                          {calculation.breakdown.remainingDaysInStartMonth} + {calculation.breakdown.endMonthDays} = <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.days} {calculation.result.days === 1 ? 'day' : 'days'}</span>
                        </>
                      )}
                    </p>
                  </div>
                )}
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
              <li className="text-base">यदि जॉइनिंग समय <span className="font-semibold">दोपहर बाद (After Noon)</span> चुना जाता है, तो जॉइनिंग का दिन सेवा अवधि में शामिल नहीं होगा</li>
              <li className="text-base">परिणाम <span className="font-semibold">Y (साल), M (महीना), D (दिन)</span> के रूप में दिया जाता है</li>
              <li className="text-base">यह कैलकुलेटर सही और तेजी से परिणाम देता है</li>
            </ul>
          </div>
        </div>
      </div>
    </article>
  );
}
