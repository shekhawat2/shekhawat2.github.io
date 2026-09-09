"use client";

import { useMemo, useState, useRef } from "react";
import { parseLocalDate, getServiceLength, getTodayInInputFormat, formatDateInput, validateDateInput } from "@/lib/date-utils";

type ServiceLength = {
  years: number;
  months: number;
  days: number;
  totalDays: number;
};

const SERVICE_DAYS_PER_MONTH = 30;
const SERVICE_MONTHS_PER_YEAR = 12;

function serviceLengthToPensionDays(serviceLength: Pick<ServiceLength, "years" | "months" | "days">) {
  return (
    serviceLength.years * SERVICE_MONTHS_PER_YEAR * SERVICE_DAYS_PER_MONTH +
    serviceLength.months * SERVICE_DAYS_PER_MONTH +
    serviceLength.days
  );
}

function pensionDaysToServiceLength(totalDays: number): ServiceLength {
  const years = Math.floor(totalDays / (SERVICE_MONTHS_PER_YEAR * SERVICE_DAYS_PER_MONTH));
  const remainingAfterYears = totalDays % (SERVICE_MONTHS_PER_YEAR * SERVICE_DAYS_PER_MONTH);
  const months = Math.floor(remainingAfterYears / SERVICE_DAYS_PER_MONTH);
  const days = remainingAfterYears % SERVICE_DAYS_PER_MONTH;

  return { years, months, days, totalDays };
}

export default function LengthOfServicePage() {
  const [joiningDateInput, setJoiningDateInput] = useState("");
  const [joiningTime, setJoiningTime] = useState<"before-noon" | "after-noon">("before-noon");
  const [retirementDateInput, setRetirementDateInput] = useState(getTodayInInputFormat());
  const [joiningDateError, setJoiningDateError] = useState("");
  const [retirementDateError, setRetirementDateError] = useState("");
  const [subtractNonQualifying, setSubtractNonQualifying] = useState(false);
  const [nonQualifyingYears, setNonQualifyingYears] = useState("");
  const [nonQualifyingMonths, setNonQualifyingMonths] = useState("");
  const [nonQualifyingDays, setNonQualifyingDays] = useState("");

  const joiningDatePickerRef = useRef<HTMLInputElement>(null);
  const retirementDatePickerRef = useRef<HTMLInputElement>(null);
  const joiningInputRef = useRef<HTMLInputElement>(null);
  const retirementInputRef = useRef<HTMLInputElement>(null);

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

    const grossService = getServiceLength(effectiveJoiningDate, retirementDate);
    const excludedService = {
      years: Number.parseInt(nonQualifyingYears, 10) || 0,
      months: Number.parseInt(nonQualifyingMonths, 10) || 0,
      days: Number.parseInt(nonQualifyingDays, 10) || 0,
    };

    if (excludedService.years < 0 || excludedService.months < 0 || excludedService.days < 0) {
      return { error: "Non-qualifying service cannot contain negative values.", result: null, breakdown: null };
    }

    if (excludedService.months > 11) {
      return { error: "Non-qualifying months must be between 0 and 11.", result: null, breakdown: null };
    }

    const grossPensionDays = serviceLengthToPensionDays(grossService);
    const excludedPensionDays = subtractNonQualifying ? serviceLengthToPensionDays(excludedService) : 0;
    if (excludedPensionDays > grossPensionDays) {
      return {
        error: "Non-qualifying service cannot be longer than the total service.",
        result: null,
        breakdown: null,
      };
    }

    const result = pensionDaysToServiceLength(grossPensionDays - excludedPensionDays);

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
      grossService,
      excludedService: subtractNonQualifying ? excludedService : null,
      excludedPensionDays,
    };

    return { error: "", result, breakdown };
  }, [joiningDateInput, joiningTime, retirementDateInput, subtractNonQualifying, nonQualifyingYears, nonQualifyingMonths, nonQualifyingDays]);

  return (
    <article className="max-w-6xl mx-auto px-3 sm:px-6 xl:px-0">
      <div className="mb-4">
        <h1 className="text-3xl font-bold mb-1">Service Length Calculator</h1>
        <p className="text-base text-gray-600 dark:text-gray-400">
          Calculate the total service length by entering an employee&apos;s joining date and retirement or end date.
        </p>
      </div>

      <div className="not-prose mb-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Date of Joining Input */}
          <div className="relative">
            <div className="relative group pt-5">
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
                className="w-full px-0 py-2 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-[border-color,border-width] duration-300 focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(17_24_39)_inset] [&:-webkit-autofill]:bg-transparent"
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
                className="absolute right-0 bottom-2 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                aria-label="Open calendar"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <label
                htmlFor="joining-date"
                className="absolute left-0 top-0 text-sm font-semibold uppercase tracking-wider leading-tight text-gray-600 dark:text-gray-400"
              >
                Date of Joining
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            {joiningDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {joiningDateError}</p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">When the employee joined the organization</p>
            )}
          </div>

          {/* Joining Time Input */}
          <div className="relative">
            <div className="relative group pt-5">
              <label
                htmlFor="joining-time"
                className="absolute left-0 top-0 text-sm font-semibold uppercase tracking-wider leading-tight text-gray-600 dark:text-gray-400"
              >
                Joining Time
              </label>
              <select
                id="joining-time"
                value={joiningTime}
                onChange={(event) => setJoiningTime(event.target.value as "before-noon" | "after-noon")}
                className="w-full px-3 py-2 pr-8 bg-white dark:bg-gray-900 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-colors duration-300 focus:border-cyan-600 dark:focus:border-cyan-400 appearance-none"
                style={{ colorScheme: "light dark" }}
              >
                <option value="before-noon" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">Before Noon</option>
                <option value="after-noon" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">After Noon</option>
              </select>
              <div className="pointer-events-none absolute right-0 bottom-2 text-gray-500 dark:text-gray-400">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-cyan-600 to-cyan-400 dark:from-cyan-400 dark:to-cyan-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
              If after noon is selected, joining date is excluded from service length
            </p>
          </div>

          {/* Retirement / End Date Input */}
          <div className="relative">
            <div className="relative group pt-5">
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
                className="w-full px-0 py-2 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none transition-[border-color,border-width] duration-300 focus:border-indigo-600 dark:focus:border-indigo-400 focus:border-b-4 appearance-none [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(17_24_39)_inset] [&:-webkit-autofill]:bg-transparent"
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
                className="absolute right-0 bottom-2 text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                aria-label="Open calendar"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <label
                htmlFor="retirement-date"
                className="absolute left-0 top-0 text-sm font-semibold uppercase tracking-wider leading-tight text-gray-600 dark:text-gray-400"
              >
                Retirement / End Date
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            {retirementDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {retirementDateError}</p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">When the employee retired or ended service</p>
            )}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/60">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={subtractNonQualifying}
              onChange={(event) => setSubtractNonQualifying(event.target.checked)}
              className="mt-1 h-5 w-5 accent-cyan-600"
            />
            <span>
              <span className="block font-semibold text-gray-900 dark:text-gray-100">Subtract non-qualifying service</span>
              <span className="mt-0.5 block text-sm text-gray-600 dark:text-gray-400">
                Enter only a period formally excluded under the applicable pension rules, such as non-qualifying leave or dies-non.
              </span>
            </span>
          </label>

          {subtractNonQualifying && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { id: "non-qualifying-years", label: "Years", value: nonQualifyingYears, setValue: setNonQualifyingYears, max: undefined },
                { id: "non-qualifying-months", label: "Months", value: nonQualifyingMonths, setValue: setNonQualifyingMonths, max: 11 },
                { id: "non-qualifying-days", label: "Days", value: nonQualifyingDays, setValue: setNonQualifyingDays, max: undefined },
              ].map((field) => (
                <label key={field.id} htmlFor={field.id} className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                  {field.label}
                  <input
                    id={field.id}
                    type="number"
                    min="0"
                    max={field.max}
                    value={field.value}
                    onChange={(event) => field.setValue(event.target.value)}
                    className="mt-1 w-full appearance-none rounded-lg border-2 border-gray-300 bg-white px-3 py-1.5 text-base font-medium text-gray-900 focus:border-cyan-600 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
                  />
                </label>
              ))}
            </div>
          )}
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
          <section className="not-prose rounded-xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950 dark:via-indigo-950 dark:to-purple-950 border border-blue-200 dark:border-blue-800 px-4 sm:px-5 py-4 shadow-lg">
            <h2 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50 flex items-center gap-2">
              <span className="text-2xl">📊</span>
              Service Length Details
            </h2>
            <div className="grid grid-cols-1 items-start gap-2">
              <div className="h-fit overflow-hidden rounded-xl border border-blue-200 bg-white shadow-md dark:border-blue-800 dark:bg-gray-900">
                <div className="md:grid md:grid-cols-2 md:items-stretch">
                  <div className="border-l-4 border-blue-500 p-4 dark:border-blue-400">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                      Service Duration
                    </p>
                    <p className="text-3xl font-bold text-blue-600 dark:text-blue-300 font-mono">
                      {calculation.result.years}y {calculation.result.months}m {calculation.result.days}d
                    </p>
                  </div>
                {calculation.breakdown && (
                  <div className="border-l-4 border-teal-500 bg-teal-50/50 p-4 text-sm text-gray-600 dark:border-teal-400 dark:bg-teal-950/20 dark:text-gray-400">
                    <p className="mb-1 font-semibold text-gray-700 dark:text-gray-300">Calculation Summary</p>
                    <p>
                      Total service: {calculation.breakdown.grossService.years}y {calculation.breakdown.grossService.months}m {calculation.breakdown.grossService.days}d
                    </p>
                    <p>
                      Less non-qualifying: {calculation.breakdown.excludedService
                        ? `${calculation.breakdown.excludedService.years}y ${calculation.breakdown.excludedService.months}m ${calculation.breakdown.excludedService.days}d`
                        : "None"}
                    </p>
                    <p className="font-semibold text-blue-600 dark:text-blue-300">
                      Qualifying service: {calculation.result.years}y {calculation.result.months}m {calculation.result.days}d
                    </p>
                  </div>
                )}
                </div>
              </div>
              <div className="h-fit rounded-xl border border-indigo-200 border-l-4 border-l-indigo-500 bg-white p-4 shadow-md dark:border-indigo-800 dark:border-l-indigo-400 dark:bg-gray-900">
                <p className="mb-3 border-b border-indigo-100 pb-2 text-xs font-bold uppercase tracking-widest text-indigo-700 dark:border-indigo-800 dark:text-indigo-300">
                  Calculation Breakdown
                </p>
                {calculation.breakdown && (
                  <div className="grid grid-cols-1 gap-2 text-sm text-gray-700 dark:text-gray-300 md:grid-cols-2">
                    <p className="rounded-lg border border-blue-100 border-l-4 border-l-blue-400 bg-blue-50/60 p-3 dark:border-blue-900 dark:border-l-blue-500 dark:bg-blue-950/30">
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
                    <p className="rounded-lg border border-teal-100 border-l-4 border-l-teal-400 bg-teal-50/60 p-3 dark:border-teal-900 dark:border-l-teal-500 dark:bg-teal-950/30">
                      <span className="font-medium">Full years and months in between:</span>
                      <br />
                      <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.grossService.years} {calculation.breakdown.grossService.years === 1 ? 'year' : 'years'} {calculation.breakdown.grossService.months} {calculation.breakdown.grossService.months === 1 ? 'month' : 'months'}</span>
                    </p>
                    <p className="rounded-lg border border-cyan-100 border-l-4 border-l-cyan-400 bg-cyan-50/60 p-3 dark:border-cyan-900 dark:border-l-cyan-500 dark:bg-cyan-950/30">
                      <span className="font-medium">Days in {calculation.breakdown.endMonth} {calculation.breakdown.endYear}:</span>
                      <br />
                      {calculation.breakdown.isEndMonthComplete ? (
                        <span className="font-bold text-blue-600 dark:text-blue-300">Full month (counted above)</span>
                      ) : (
                        <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.endMonthDays} {calculation.breakdown.endMonthDays === 1 ? 'day' : 'days'}</span>
                      )}
                    </p>
                    <p className="rounded-lg border border-amber-100 border-l-4 border-l-amber-400 bg-amber-50/60 p-3 dark:border-amber-900 dark:border-l-amber-500 dark:bg-amber-950/30">
                      <span className="font-medium">Total leftover days:</span>
                      <br />
                      {calculation.breakdown.convertedMonthFromDays ? (
                        <>
                          {calculation.breakdown.rawLeftoverDays} days = 30 days + {calculation.breakdown.grossService.days} {calculation.breakdown.grossService.days === 1 ? 'day' : 'days'} (1 month counted above)
                        </>
                      ) : calculation.breakdown.isEndMonthComplete ? (
                        <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.grossService.days} {calculation.breakdown.grossService.days === 1 ? 'day' : 'days'}</span>
                      ) : (
                        <>
                          {calculation.breakdown.remainingDaysInStartMonth} + {calculation.breakdown.endMonthDays} = <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.breakdown.grossService.days} {calculation.breakdown.grossService.days === 1 ? 'day' : 'days'}</span>
                        </>
                      )}
                    </p>
                    {calculation.breakdown.excludedService && (
                      <p className="rounded-lg border border-emerald-200 border-l-4 border-l-emerald-500 bg-emerald-50 p-3 dark:border-emerald-800 dark:border-l-emerald-400 dark:bg-emerald-950/30 md:col-span-2">
                        <span className="font-medium">Qualifying service after deduction:</span>
                        <br />
                        <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.years} years {calculation.result.months} months {calculation.result.days} days</span>
                        <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">
                          Non-qualifying service is deducted from total service before the final qualifying service is shown. The calculation uses 30 days = 1 month and 12 months = 1 year.
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>
        )
      )}

      {/* Hindi Information Section */}
      <div className="not-prose mt-6 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-4">
        <h3 className="text-xl font-bold mb-3 text-amber-900 dark:text-amber-100 flex items-center gap-2">
          <span className="text-2xl">📚</span>
          सेवा अवधि की गणना कैसे होती है?
        </h3>

        <div className="space-y-3 text-amber-900 dark:text-amber-100">
          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-2">✓ गणना की विधि:</h4>
            <p className="text-base mb-2 leading-relaxed">
              सेवा की अवधि को <span className="font-semibold">साल, महीने और दिन</span> के रूप में मापा जाता है। इसकी गणना इस प्रकार होती है:
            </p>
            <ol className="space-y-2 list-decimal list-inside">
              <li className="text-base">नियुक्ति वाले महीने के शेष दिन गिनें</li>
              <li className="text-base">बीच के सभी पूरे महीने जोड़ें</li>
              <li className="text-base">सेवा निवृत्ति वाले माह के दिन जोड़ें (यदि पूरा महीना न हो तो केवल निर्धारित तारीख तक के दिन)</li>
            </ol>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-2">📌 उदाहरण के साथ समझें:</h4>
            <div className="space-y-2 mb-3 bg-blue-50 dark:bg-blue-900 p-3 rounded">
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
            <h4 className="font-bold text-lg mb-2">💡 याद रखने वाली बातें:</h4>
            <ul className="space-y-1 list-disc list-inside">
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
