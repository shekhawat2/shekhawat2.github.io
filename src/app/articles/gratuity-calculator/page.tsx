"use client";

import { useMemo, useState, useRef } from "react";
import { formatMonthName } from "@/lib/time";

type GratuityResult = {
  retirementGratuity: number;
  deathGratuity: number;
  emoluments: number;
  sixMonthlyPeriods: number;
  beforeCap: number;
  cappedAmount: number;
  isCapped: boolean;
};

type PensionResult = {
  monthlyPension: number;
  familyPension: number;
  pensionFactor: number;
  minimumApplied: boolean;
};

type ServiceLength = {
  years: number;
  months: number;
  days: number;
};

const MAX_GRATUITY = 2500000; // Rs. 25,00,000 (w.e.f. 01-04-2024, Order F.12(4)FD/Rules/2024)
const FULL_PENSION_SERVICE_YEARS = 25; // w.e.f. 01-04-2023
const MIN_MONTHLY_PENSION = 8850; // latest reference in available 7th PC framework

function parseLocalDate(value: string): Date | null {
  if (!value) {
    return null;
  }

  const [day, month, year] = value.split("/").map(Number);
  if (!year || !month || !day) {
    return null;
  }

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
    return { years: 0, months: 0, days: totalDays };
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

  return { years, months, days };
}

function getTodayInInputFormat() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${day}/${month}/${year}`;
}

function formatDateInput(value: string, previousValue?: string): string {
  const numbers = value.replace(/\D/g, "");
  const limited = numbers.slice(0, 8);
  const isDeleting = value.length < (previousValue?.length || 0);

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

function calculateGratuity(
  basicPay: number,
  da: number,
  npa: number,
  specialPay: number,
  serviceLength: ServiceLength,
  isDeathCase: boolean
): GratuityResult {
  // Calculate total emoluments
  const emoluments = basicPay + da + npa + specialPay;

  // Calculate completed six-monthly periods
  const totalMonths = serviceLength.years * 12 + serviceLength.months;
  const sixMonthlyPeriods = Math.floor(totalMonths / 6);

  // Calculate retirement gratuity (1/4 of emoluments for each 6-month period)
  const retirementGratuityBeforeCap = (emoluments / 4) * sixMonthlyPeriods;
  const maxRetirementGratuity = emoluments * 16.5; // Maximum 16.5 times emoluments
  
  let retirementGratuity = Math.min(retirementGratuityBeforeCap, maxRetirementGratuity);
  retirementGratuity = Math.min(retirementGratuity, MAX_GRATUITY); // Apply overall cap

  // Calculate death gratuity based on service length
  let deathGratuityMultiplier = 0;
  const totalServiceYears = serviceLength.years + serviceLength.months / 12;

  if (totalServiceYears < 1) {
    deathGratuityMultiplier = 2;
  } else if (totalServiceYears < 5) {
    deathGratuityMultiplier = 6;
  } else if (totalServiceYears < 11) {
    deathGratuityMultiplier = 12;
  } else if (totalServiceYears < 20) {
    deathGratuityMultiplier = 20;
  } else {
    // 20 years or more: Half month for each 6-month period (max 33 times)
    deathGratuityMultiplier = Math.min(sixMonthlyPeriods * 0.5, 33);
  }

  let deathGratuity = emoluments * deathGratuityMultiplier;
  deathGratuity = Math.min(deathGratuity, MAX_GRATUITY); // Apply overall cap

  const beforeCap = isDeathCase ? (emoluments * deathGratuityMultiplier) : retirementGratuityBeforeCap;
  const cappedAmount = isDeathCase ? deathGratuity : retirementGratuity;
  const isCapped = beforeCap > MAX_GRATUITY;

  return {
    retirementGratuity,
    deathGratuity,
    emoluments,
    sixMonthlyPeriods,
    beforeCap,
    cappedAmount,
    isCapped
  };
}

function calculatePensionEstimate(emoluments: number, serviceLength: ServiceLength): PensionResult {
  const totalServiceYears =
    serviceLength.years + serviceLength.months / 12 + serviceLength.days / 365;
  const pensionFactor = Math.min(totalServiceYears / FULL_PENSION_SERVICE_YEARS, 1);

  const fullPension = emoluments * 0.5;
  const pensionBeforeMinimum = fullPension * pensionFactor;
  const monthlyPension = Math.max(pensionBeforeMinimum, MIN_MONTHLY_PENSION);

  return {
    monthlyPension,
    familyPension: emoluments * 0.3,
    pensionFactor,
    minimumApplied: monthlyPension > pensionBeforeMinimum
  };
}

export default function GratuityCalculatorPage() {
  const [inputMode, setInputMode] = useState<"dates" | "service">("dates");
  const [joiningDateInput, setJoiningDateInput] = useState("");
  const [joiningTime, setJoiningTime] = useState<"before-noon" | "after-noon">("before-noon");
  const [retirementDateInput, setRetirementDateInput] = useState(getTodayInInputFormat());
  const [serviceYears, setServiceYears] = useState("");
  const [serviceMonths, setServiceMonths] = useState("");
  const [serviceDays, setServiceDays] = useState("");
  const [basicPay, setBasicPay] = useState("");
  const [daPercentage, setDaPercentage] = useState("");
  const [npa, setNpa] = useState("");
  const [specialPay, setSpecialPay] = useState("");
  const [gratuityType, setGratuityType] = useState<"retirement" | "death">("retirement");
  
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
    
    inputRef.current?.focus();
    
    setTimeout(() => {
      if (inputRef.current) {
        const diff = formatted.length - value.length;
        const newPosition = Math.min(cursorPosition + diff, formatted.length);
        inputRef.current.setSelectionRange(newPosition, newPosition);
      }
    }, 0);
    
    return formatted;
  };

  const formatCurrency = (num: number): string => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(num);
  };

  const calculation = useMemo(() => {
    const basicPayNum = parseFloat(basicPay) || 0;
    const daPercentageNum = parseFloat(daPercentage) || 0;
    const daNum = (basicPayNum * daPercentageNum) / 100;
    const npaNum = parseFloat(npa) || 0;
    const specialPayNum = parseFloat(specialPay) || 0;

    if (basicPayNum <= 0) {
      return { error: "Please enter a valid basic pay amount.", result: null };
    }

    let serviceLength: ServiceLength;

    if (inputMode === "service") {
      const y = parseInt(serviceYears) || 0;
      const m = parseInt(serviceMonths) || 0;
      const d = parseInt(serviceDays) || 0;
      if (y === 0 && m === 0 && d === 0) {
        return { error: "Please enter the service length.", result: null };
      }
      if (m > 11) {
        return { error: "Months must be between 0 and 11.", result: null };
      }
      if (d > 30) {
        return { error: "Days must be between 0 and 30.", result: null };
      }
      serviceLength = { years: y, months: m, days: d };
    } else {
      const isValidFormat = (dateStr: string) => {
        if (dateStr.length !== 10) return false;
        const parts = dateStr.split("/");
        if (parts.length !== 3) return false;
        const [day, month, year] = parts;
        return day.length === 2 && month.length === 2 && year.length === 4;
      };

      if (!isValidFormat(joiningDateInput) || !isValidFormat(retirementDateInput)) {
        return { error: "Please enter both dates in DD/MM/YYYY format.", result: null };
      }

      const joiningDate = parseLocalDate(joiningDateInput);
      const retirementDate = parseLocalDate(retirementDateInput);

      if (!joiningDate || !retirementDate) {
        return { error: "Please enter valid dates.", result: null };
      }

      if (retirementDate < joiningDate) {
        return { error: "Retirement date cannot be earlier than joining date.", result: null };
      }

      const effectiveJoiningDate = new Date(joiningDate.getFullYear(), joiningDate.getMonth(), joiningDate.getDate());
      if (joiningTime === "after-noon") {
        effectiveJoiningDate.setDate(effectiveJoiningDate.getDate() + 1);
      }

      if (retirementDate < effectiveJoiningDate) {
        return {
          error: "With 'After Noon' joining, retirement/death date must be on or after the next day.",
          result: null,
        };
      }

      serviceLength = getServiceLength(effectiveJoiningDate, retirementDate);
    }

    const result = calculateGratuity(basicPayNum, daNum, npaNum, specialPayNum, serviceLength, gratuityType === "death");
    const pensionEstimate = calculatePensionEstimate(result.emoluments, serviceLength);
    return { error: "", result, serviceLength, pensionEstimate };
  }, [inputMode, joiningDateInput, joiningTime, retirementDateInput, serviceYears, serviceMonths, serviceDays, basicPay, daPercentage, npa, specialPay, gratuityType]);

  return (
    <article className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-3">Gratuity and Pension Calculator</h1>
        <p className="text-lg text-gray-600 dark:text-gray-400">
          Calculate retirement/death gratuity and estimated monthly pension or family pension as per Rajasthan Civil Services (Pension) Rules, 1996 (latest available amendments).
        </p>
      </div>

      {/* Gratuity Type Selection */}
      <div className="not-prose pt-12 mb-8">
        <label className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-3 block">
          Gratuity Type
        </label>
        <div className="flex gap-4">
          <button
            onClick={() => setGratuityType("retirement")}
            className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-300 ${
              gratuityType === "retirement"
                ? "bg-blue-600 text-white shadow-lg scale-105"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            Retirement Gratuity
          </button>
          <button
            onClick={() => setGratuityType("death")}
            className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-300 ${
              gratuityType === "death"
                ? "bg-purple-600 text-white shadow-lg scale-105"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            Death Gratuity
          </button>
        </div>
      </div>

      {/* Input Mode Toggle */}
      <div className="not-prose mb-8">
        <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-1 bg-gray-100 dark:bg-gray-800">
          <button
            onClick={() => setInputMode("dates")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
              inputMode === "dates"
                ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }`}
          >
            Enter Dates
          </button>
          <button
            onClick={() => setInputMode("service")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
              inputMode === "service"
                ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            }`}
          >
            Enter Service Length
          </button>
        </div>
      </div>

      {/* Date Inputs */}
      {inputMode === "dates" && (
      <div className="not-prose pt-8 mb-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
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
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">Date of appointment in service</p>
            )}
          </div>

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
                {gratuityType === "retirement" ? "Retirement Date" : "Date of Death"}
              </label>
              <div className="absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300 w-0 group-focus-within:w-full transition-[width] duration-300"></div>
            </div>
            {retirementDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2 font-medium">⚠️ {retirementDateError}</p>
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
                {gratuityType === "retirement" ? "Date of retirement from service" : "Date of death while in service"}
              </p>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Service Length Inputs */}
      {inputMode === "service" && (
      <div className="not-prose mb-8">
        <div className="grid grid-cols-3 gap-4">
          <div className="relative">
            <label htmlFor="service-years" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Years
            </label>
            <input
              id="service-years"
              type="number"
              value={serviceYears}
              onChange={(e) => setServiceYears(e.target.value)}
              placeholder="0"
              min="0"
              max="50"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>
          <div className="relative">
            <label htmlFor="service-months" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Months <span className="text-xs font-normal">(0–11)</span>
            </label>
            <input
              id="service-months"
              type="number"
              value={serviceMonths}
              onChange={(e) => setServiceMonths(e.target.value)}
              placeholder="0"
              min="0"
              max="11"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>
          <div className="relative">
            <label htmlFor="service-days" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Days <span className="text-xs font-normal">(0–30)</span>
            </label>
            <input
              id="service-days"
              type="number"
              value={serviceDays}
              onChange={(e) => setServiceDays(e.target.value)}
              placeholder="0"
              min="0"
              max="30"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500 mt-3">Total qualifying service length</p>
      </div>
      )}

      {/* Emoluments Inputs */}
      <div className="not-prose mb-8">
        <h3 className="text-xl font-bold mb-4 text-gray-900 dark:text-gray-50">Emoluments Details</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="relative">
            <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Basic Pay (Level) <span className="text-red-500">*</span>
            </label>
            <input
              id="basic-pay"
              type="number"
              value={basicPay}
              onChange={(e) => setBasicPay(e.target.value)}
              placeholder="0"
              min="0"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>

          <div className="relative">
            <label htmlFor="da" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Dearness Allowance (DA %)
            </label>
            <div className="relative">
              <input
                id="da"
                type="number"
                value={daPercentage}
                onChange={(e) => setDaPercentage(e.target.value)}
                placeholder="0"
                min="0"
                max="100"
                step="0.01"
                className="w-full px-4 py-3 pr-12 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">%</span>
            </div>
          </div>

          <div className="relative">
            <label htmlFor="npa" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              NPA / NCA
            </label>
            <input
              id="npa"
              type="number"
              value={npa}
              onChange={(e) => setNpa(e.target.value)}
              placeholder="0"
              min="0"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>

          <div className="relative">
            <label htmlFor="special-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-2 block">
              Special Pay
            </label>
            <input
              id="special-pay"
              type="number"
              value={specialPay}
              onChange={(e) => setSpecialPay(e.target.value)}
              placeholder="0"
              min="0"
              step="1"
              className="w-full px-4 py-3 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-lg focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500 mt-3">
          Emoluments = Basic Pay + DA (calculated as % of Basic Pay) + NPA/NCA + Special Pay
        </p>
      </div>

      {calculation.error ? (
        <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-5 shadow-md">
          <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
            <span className="text-xl">⚠️</span>
            {calculation.error}
          </p>
        </div>
      ) : (
        calculation.result && calculation.serviceLength && (
          <section className="not-prose space-y-6">
            {/* Main Result Card */}
            <div className="rounded-xl bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50 dark:from-green-950 dark:via-emerald-950 dark:to-teal-950 border border-green-200 dark:border-green-800 px-6 sm:px-8 py-8 shadow-lg">
              <h2 className="text-2xl font-bold mb-6 text-gray-900 dark:text-gray-50 flex items-center gap-2">
                <span className="text-2xl">💰</span>
                {gratuityType === "retirement" ? "Retirement Gratuity" : "Death Gratuity"}
              </h2>
              
              <div className="rounded-xl bg-white dark:bg-gray-900 p-6 border border-green-200 dark:border-green-800 shadow-md mb-6">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-3">
                  Gratuity Amount
                </p>
                <p className="text-4xl font-bold text-green-600 dark:text-green-300 font-mono">
                  {gratuityType === "retirement" 
                    ? formatCurrency(calculation.result.retirementGratuity)
                    : formatCurrency(calculation.result.deathGratuity)}
                </p>
                {calculation.result.isCapped && (
                  <p className="text-sm text-orange-600 dark:text-orange-400 mt-3 font-medium">
                    ⓘ Capped at maximum limit of {formatCurrency(MAX_GRATUITY)}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-green-200 dark:border-green-800">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                    Total Emoluments
                  </p>
                  <p className="text-2xl font-bold text-blue-600 dark:text-blue-300">
                    {formatCurrency(calculation.result.emoluments)}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    Basic + DA + NPA + Special Pay
                  </p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-green-200 dark:border-green-800">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                    Qualifying Service
                  </p>
                  <p className="text-2xl font-bold text-purple-600 dark:text-purple-300">
                    {calculation.serviceLength.years}y {calculation.serviceLength.months}m {calculation.serviceLength.days}d
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {calculation.result.sixMonthlyPeriods} completed six-monthly periods
                  </p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-green-200 dark:border-green-800">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                    {gratuityType === "retirement" ? "Estimated Monthly Pension" : "Estimated Family Pension"}
                  </p>
                  <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-300">
                    {formatCurrency(
                      gratuityType === "retirement"
                        ? calculation.pensionEstimate.monthlyPension
                        : calculation.pensionEstimate.familyPension
                    )}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {gratuityType === "retirement"
                      ? `${Math.round(calculation.pensionEstimate.pensionFactor * 100)}% of full pension (full after ${FULL_PENSION_SERVICE_YEARS} years)`
                      : "Base family pension at 30% of emoluments"}
                  </p>
                  {gratuityType === "retirement" && calculation.pensionEstimate.minimumApplied && (
                    <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                      Minimum pension floor applied: {formatCurrency(MIN_MONTHLY_PENSION)}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Calculation Breakdown */}
            <div className="rounded-xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950 dark:via-indigo-950 dark:to-purple-950 border border-blue-200 dark:border-blue-800 px-6 sm:px-8 py-8 shadow-lg">
              <h3 className="text-xl font-bold mb-4 text-gray-900 dark:text-gray-50 flex items-center gap-2">
                <span className="text-xl">📊</span>
                Calculation Breakdown
              </h3>
              
              <div className="space-y-3 text-sm text-gray-700 dark:text-gray-300">
                {gratuityType === "retirement" ? (
                  <>
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Formula:</p>
                      <p className="font-mono text-xs bg-gray-100 dark:bg-gray-800 p-2 rounded">
                        Gratuity = (Emoluments ÷ 4) × Completed six-monthly periods
                      </p>
                    </div>
                    
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Calculation:</p>
                      <p>Emoluments: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(calculation.result.emoluments)}</span></p>
                      <p>Completed six-monthly periods: <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.sixMonthlyPeriods}</span></p>
                      <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                        ({formatCurrency(calculation.result.emoluments)} ÷ 4) × {calculation.result.sixMonthlyPeriods} = <span className="font-bold text-green-600 dark:text-green-300">{formatCurrency(calculation.result.beforeCap)}</span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Maximum Limits:</p>
                      <p>• Maximum: 16.5 × Emoluments = <span className="font-bold">{formatCurrency(calculation.result.emoluments * 16.5)}</span></p>
                      <p>• Overall cap: <span className="font-bold">{formatCurrency(MAX_GRATUITY)}</span></p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Formula (based on service length):</p>
                      {calculation.serviceLength.years < 1 && (
                        <p>Less than 1 year: <span className="font-bold">2 × Emoluments</span></p>
                      )}
                      {calculation.serviceLength.years >= 1 && calculation.serviceLength.years < 5 && (
                        <p>1-5 years: <span className="font-bold">6 × Emoluments</span></p>
                      )}
                      {calculation.serviceLength.years >= 5 && calculation.serviceLength.years < 11 && (
                        <p>5-11 years: <span className="font-bold">12 × Emoluments</span></p>
                      )}
                      {calculation.serviceLength.years >= 11 && calculation.serviceLength.years < 20 && (
                        <p>11-20 years: <span className="font-bold">20 × Emoluments</span></p>
                      )}
                      {calculation.serviceLength.years >= 20 && (
                        <p>20+ years: <span className="font-bold">0.5 × Emoluments × Six-monthly periods (max 33)</span></p>
                      )}
                    </div>
                    
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Calculation:</p>
                      <p>Emoluments: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(calculation.result.emoluments)}</span></p>
                      <p>Service: <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.serviceLength.years}y {calculation.serviceLength.months}m</span></p>
                      <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                        Calculated amount: <span className="font-bold text-green-600 dark:text-green-300">{formatCurrency(calculation.result.beforeCap)}</span>
                      </p>
                    </div>

                    <div className="rounded-lg bg-white dark:bg-gray-900 p-4 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">Maximum Limit:</p>
                      <p>Overall cap: <span className="font-bold">{formatCurrency(MAX_GRATUITY)}</span></p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>
        )
      )}

      {/* Information Section */}
      <div className="not-prose mt-12 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-6 sm:p-8">
        <h3 className="text-2xl font-bold mb-6 text-amber-900 dark:text-amber-100 flex items-center gap-2">
          <span className="text-2xl">📚</span>
          ग्रेच्युटी की गणना कैसे होती है?
        </h3>
        
        <div className="space-y-4 text-amber-900 dark:text-amber-100">
          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">✓ सेवानिवृत्ति ग्रेच्युटी (Retirement Gratuity):</h4>
            <ul className="space-y-2 list-disc list-inside">
              <li className="text-base">5 साल की qualifying service पूर्ण करने पर मिलती है</li>
              <li className="text-base">सूत्र: <span className="font-mono bg-amber-100 dark:bg-amber-800 px-2 py-1 rounded">Emoluments ÷ 4 × छह माह की अवधि</span></li>
              <li className="text-base">अधिकतम: 16.5 × Emoluments</li>
              <li className="text-base">समग्र सीमा: ₹25,00,000 <span className="text-xs text-amber-600 dark:text-amber-400">(w.e.f. 01-04-2024)</span></li>
            </ul>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">✓ मृत्यु ग्रेच्युटी (Death Gratuity):</h4>
            <ul className="space-y-2 text-sm">
              <li>• 1 साल से कम: <span className="font-bold">2 × Emoluments</span></li>
              <li>• 1 से 5 साल:  <span className="font-bold">6 × Emoluments</span></li>
              <li>• 5 से 11 साल: <span className="font-bold">12 × Emoluments</span></li>
              <li>• 11 से 20 साल: <span className="font-bold">20 × Emoluments</span></li>
              <li>• 20 साल या अधिक: <span className="font-bold">0.5 × Emoluments × छह माह की अवधि (अधिकतम 33)</span></li>
              <li className="pt-2 border-t border-amber-200 dark:border-amber-700 font-bold">• समग्र सीमा: ₹25,00,000 <span className="text-xs font-normal text-amber-600 dark:text-amber-400">(w.e.f. 01-04-2024)</span></li>
            </ul>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">💡 Emoluments में क्या शामिल है?</h4>
            <ul className="space-y-2 list-disc list-inside">
              <li className="text-base">Pay in Level (Pay Matrix के अनुसार वेतन)</li>
              <li className="text-base">Dearness Allowance (DA)</li>
              <li className="text-base">NPA / NCA (यदि लागू हो)</li>
              <li className="text-base">Special Pay (यदि कोई हो)</li>
            </ul>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-4 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-lg mb-3">📖 नियम संदर्भ:</h4>
            <p className="text-sm mb-2">
              यह कैलकुलेटर <span className="font-bold">Rajasthan Civil Services (Pension) Rules, 1996</span> के अनुसार बनाया गया है। Gratuity के नियम मुख्यतः इन आदेशों पर आधारित हैं:
            </p>
            <ul className="text-sm space-y-1.5 list-none">
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20250401_14394.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Corrigendum F.12(4)FD/Rules/2024</a>
                {" "}(दिनांक 03-04-2025) — Order No. F.12(4)FD/Rules/2024 दिनांक 01-04-2024 की Notification में Order संख्या का शुद्धिपत्र
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20240401_14032.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(4)FD/Rules/2024</a>
                {" "}(दिनांक 01-04-2024) — सीमा बढ़ाकर ₹25,00,000 की गई
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20220311_12722.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(6)FD(Rules)/2017</a>
                {" "}(दिनांक 11-03-2022) — जनवरी 2020–जून 2021 के बीच सेवानिवृत्त कर्मचारियों के लिए Gratuity/अवकाश नकदीकरण हेतु अनुमानित DA दरें
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(6)FD(Rules)/2017</a>
                {" "}(दिनांक 30-10-2017) — Gratuity की सीमा ₹20,00,000 निर्धारित
              </li>
            </ul>
          </div>
        </div>
      </div>
    </article>
  );
}
