"use client";

import { useMemo, useState, useRef } from "react";
import { parseLocalDate, getServiceLength, getTodayInInputFormat, formatDateInput, validateDateInput } from "@/lib/date-utils";
import { formatCurrency } from "@/lib/format";
import commutationData from "@/lib/commutation-values.json";

export type DaRateSelectOption = {
  value: string;
  label: string;
  detail: string;
};

type GratuityAndPensionCalculatorClientProps = {
  daRateOptions: DaRateSelectOption[];
  defaultDaRate: string;
};

const EMPTY_DA_RATE_OPTIONS: DaRateSelectOption[] = [];

type GratuityResult = {
  retirementGratuity: number;
  deathGratuity: number;
  emoluments: number;
  sixMonthlyPeriods: number;
  totalMonths: number;
  remainingMonths: number;
  beforeCap: number;
  cappedAmount: number;
  isCapped: boolean;
  appliedCap: number;
};

type PensionResult = {
  monthlyPension: number;
  familyPension: number;
  pensionFactor: number;
  minimumApplied: boolean;
  ineligible: boolean;
};

type ServiceLength = {
  years: number;
  months: number;
  days: number;
};

type CommutationInfo =
  | { status: "off" }
  | { status: "error"; message: string }
  | {
      status: "ok";
      ageNextBirthday: number;
      factor: number;
      commutedMonthly: number;
      lumpSum: number;
      reducedMonthly: number;
    };

const MAX_GRATUITY = 2500000; // Rs. 25,00,000 (w.e.f. 01-04-2024, Order F.12(4)FD/Rules/2024)
const MAX_GRATUITY_BEFORE_01042024 = 2000000; // Rs. 20,00,000 — applicable cap for retirement/death before 01-04-2024 (Order F.12(6)FD(Rules)/2017)
const GRATUITY_CAP_2024_EFFECTIVE_DATE = new Date(2024, 3, 1); // 01-04-2024 — date from which the enhanced cap applies
const MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY = 66; // Max 16.5 × Emoluments = (Emoluments ÷ 4) × 66 six-monthly periods
const FULL_PENSION_SERVICE_YEARS = 25; // w.e.f. 01-04-2023 — Notification F.12(3)FD/Rules/2023 dt. 25-07-2023 substituted "twenty eight years" with "twenty five years" in Rule 54(2)(a) & (b), RCS(Pension) Rules, 1996
const MIN_MONTHLY_PENSION = 8850; // latest reference in available 7th PC framework
const MIN_PENSION_SERVICE_YEARS = 10; // Minimum qualifying service for pension

// --- Commutation of pension ---
// Up to 1/3rd of monthly pension may be commuted (taken as a one-time lump sum).
// In exchange, the pension is reduced by that commuted portion for the first 14 years only,
// after which the full pension resumes. Family pension is never affected.
const COMMUTATION_DIVISOR = 3; // max 1/3rd of monthly pension
const COMMUTATION_RECOVERY_YEARS = 14; // reduction applies for 14 years only
// LIC (94-96) Ultimate tables @ 8.00% interest — values for a pension of Re. 1 per annum
const COMMUTATION_VALUES: Map<number, number> = new Map(
  commutationData.values.map((entry) => [entry.age_next_birthday, entry.commutation_value]),
);
const MIN_COMMUTATION_AGE = Math.min(...COMMUTATION_VALUES.keys());
const MAX_COMMUTATION_AGE = Math.max(...COMMUTATION_VALUES.keys());

/**
 * Count completed six-monthly periods of service.
 * When the remaining months (after dividing total months by 6) are more than 3,
 * they count as a full 6-month period (round up). When less than 3, they are
 * not counted (round down). Days are included as a fractional month so that
 * even a single day pushing the remainder past 3 months triggers a round-up.
 */
function countSixMonthlyPeriods(serviceLength: ServiceLength): number {
  const totalMonths = serviceLength.years * 12 + serviceLength.months + serviceLength.days / 30;
  const remainder = totalMonths % 6;
  return Math.floor(totalMonths / 6) + (remainder > 3 ? 1 : 0);
}

function getDeathGratuityMultiplier(serviceLength: ServiceLength): number {
  const totalServiceYears = serviceLength.years + serviceLength.months / 12;
  if (totalServiceYears < 1) return 2;
  if (totalServiceYears < 5) return 6;
  if (totalServiceYears < 11) return 12;
  if (totalServiceYears < 20) return 20;
  return Math.min(countSixMonthlyPeriods(serviceLength) * 0.5, 33);
}

/**
 * Age on next birthday as on the reference (commutation/retirement) date —
 * the convention used by the LIC (94-96) commutation table.
 */
function getAgeNextBirthday(dob: Date, referenceDate: Date): number {
  let attainedAge = referenceDate.getFullYear() - dob.getFullYear();
  const hadBirthday =
    referenceDate.getMonth() > dob.getMonth() ||
    (referenceDate.getMonth() === dob.getMonth() && referenceDate.getDate() >= dob.getDate());
  if (!hadBirthday) attainedAge -= 1;
  return attainedAge + 1;
}

function getCommutationFactor(ageNextBirthday: number): number | undefined {
  const clamped = Math.min(Math.max(ageNextBirthday, MIN_COMMUTATION_AGE), MAX_COMMUTATION_AGE);
  return COMMUTATION_VALUES.get(clamped);
}

/**
 * Overall gratuity ceiling applicable for the given retirement/death date:
 * ₹25,00,000 on or after 01-04-2024, ₹20,00,000 before that date.
 */
function getGratuityCap(retirementDate: Date): number {
  return retirementDate >= GRATUITY_CAP_2024_EFFECTIVE_DATE ? MAX_GRATUITY : MAX_GRATUITY_BEFORE_01042024;
}

/** Strict DD/MM/YYYY shape check (2/2/4 digits) — the date's validity itself is checked by parseLocalDate. */
function isValidDateInputFormat(dateStr: string): boolean {
  if (dateStr.length !== 10) return false;
  const parts = dateStr.split("/");
  if (parts.length !== 3) return false;
  const [day, month, year] = parts;
  return day.length === 2 && month.length === 2 && year.length === 4;
}

/** Link to an amended/updated order PDF (pension-rules files) used in the calculation breakdown references. */
function OrderLink({ href, children, amber }: { href: string; children: React.ReactNode; amber?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        amber
          ? "font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100"
          : "underline text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
      }
    >
      {children}
    </a>
  );
}

function calculateGratuity(
  basicPay: number,
  da: number,
  npa: number,
  specialPay: number,
  serviceLength: ServiceLength,
  isDeathCase: boolean,
  maxGratuity: number
): GratuityResult {
  // Calculate total emoluments
  const emoluments = basicPay + da + npa + specialPay;

  // Calculate completed six-monthly periods (remaining months > 3 round up to a full period, days included)
  const totalMonths = serviceLength.years * 12 + serviceLength.months + serviceLength.days / 30;
  const sixMonthlyPeriods = countSixMonthlyPeriods(serviceLength);
  const remainingMonths = totalMonths % 6;

  // Calculate retirement gratuity (1/4 of emoluments for each 6-month period)
  const retirementGratuityBeforeCap = (emoluments / 4) * sixMonthlyPeriods;
  const maxRetirementGratuity = emoluments * 16.5; // Maximum 16.5 times emoluments

  let retirementGratuity = Math.min(retirementGratuityBeforeCap, maxRetirementGratuity);
  retirementGratuity = Math.min(retirementGratuity, maxGratuity); // Apply overall cap (chosen by retirement/death date)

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
  deathGratuity = Math.min(deathGratuity, maxGratuity); // Apply overall cap (chosen by retirement/death date)

  const beforeCap = isDeathCase ? (emoluments * deathGratuityMultiplier) : retirementGratuityBeforeCap;
  const cappedAmount = isDeathCase ? deathGratuity : retirementGratuity;
  const isCapped = beforeCap > maxGratuity;

  return {
    retirementGratuity,
    deathGratuity,
    emoluments,
    sixMonthlyPeriods,
    totalMonths,
    remainingMonths,
    beforeCap,
    cappedAmount,
    isCapped,
    appliedCap: maxGratuity
  };
}

function calculatePensionEstimate(emoluments: number, serviceLength: ServiceLength): PensionResult {
  // Use six-monthly periods (with the same rounding rule as gratuity) to determine qualifying service
  const sixMonthlyPeriods = countSixMonthlyPeriods(serviceLength);
  const totalServiceYears = sixMonthlyPeriods * 0.5;

  // No pension is granted for service less than the minimum qualifying service
  if (totalServiceYears < MIN_PENSION_SERVICE_YEARS) {
    return {
      monthlyPension: 0,
      familyPension: 0,
      pensionFactor: 0,
      minimumApplied: false,
      ineligible: true
    };
  }

  const pensionFactor = Math.min(totalServiceYears / FULL_PENSION_SERVICE_YEARS, 1);

  const fullPension = emoluments * 0.5;
  const pensionBeforeMinimum = fullPension * pensionFactor;
  const monthlyPension = Math.max(pensionBeforeMinimum, MIN_MONTHLY_PENSION);

  return {
    monthlyPension,
    familyPension: emoluments * 0.3,
    pensionFactor,
    minimumApplied: monthlyPension > pensionBeforeMinimum,
    ineligible: false
  };
}

export default function GratuityAndPensionCalculatorClient({ daRateOptions = EMPTY_DA_RATE_OPTIONS, defaultDaRate = "" }: GratuityAndPensionCalculatorClientProps) {
  const [inputMode, setInputMode] = useState<"dates" | "service">("dates");
  const [joiningDateInput, setJoiningDateInput] = useState("");
  const [joiningTime, setJoiningTime] = useState<"before-noon" | "after-noon">("before-noon");
  const [retirementDateInput, setRetirementDateInput] = useState(getTodayInInputFormat());
  const [serviceYears, setServiceYears] = useState("");
  const [serviceMonths, setServiceMonths] = useState("");
  const [serviceDays, setServiceDays] = useState("");
  const [basicPay, setBasicPay] = useState("");
  const [daPercentage, setDaPercentage] = useState(defaultDaRate);
  const [daMode, setDaMode] = useState<"preset" | "custom">("preset");
  const [npa, setNpa] = useState("");
  const [specialPay, setSpecialPay] = useState("");
  const [gratuityType, setGratuityType] = useState<"retirement" | "death">("retirement");
  const [commuteEnabled, setCommuteEnabled] = useState(false);
  const [dobInput, setDobInput] = useState("");
  const [dobError, setDobError] = useState("");

  const [joiningDateError, setJoiningDateError] = useState("");
  const [retirementDateError, setRetirementDateError] = useState("");

  const joiningDatePickerRef = useRef<HTMLInputElement>(null);
  const retirementDatePickerRef = useRef<HTMLInputElement>(null);
  const joiningInputRef = useRef<HTMLInputElement>(null);
  const retirementInputRef = useRef<HTMLInputElement>(null);
  const dobInputRef = useRef<HTMLInputElement>(null);
  const dobDatePickerRef = useRef<HTMLInputElement>(null);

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

  const basicPayNum = parseFloat(basicPay) || 0;
  const daPercentageNum = parseFloat(daPercentage) || 0;
  const daNum = (basicPayNum * daPercentageNum) / 100;
  const npaNum = parseFloat(npa) || 0;
  const specialPayNum = parseFloat(specialPay) || 0;

  const calculation = useMemo(() => {
    if (basicPayNum <= 0) {
      return { error: "Please enter a valid basic pay amount.", result: null };
    }

    let serviceLength: ServiceLength;
    let retirementDate: Date;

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

      // Retirement/death date is required in service-length mode as well — it
      // selects the applicable gratuity cap (₹25,00,000 on/after 01-04-2024,
      // ₹20,00,000 before) and is used for commutation of pension.
      if (!isValidDateInputFormat(retirementDateInput)) {
        return { error: "Please enter the retirement/death date in DD/MM/YYYY format.", result: null };
      }
      const serviceRetirementDate = parseLocalDate(retirementDateInput);
      if (!serviceRetirementDate) {
        return { error: "Please enter a valid retirement/death date.", result: null };
      }
      retirementDate = serviceRetirementDate;
    } else {
      if (!isValidDateInputFormat(joiningDateInput) || !isValidDateInputFormat(retirementDateInput)) {
        return { error: "Please enter both dates in DD/MM/YYYY format.", result: null };
      }

      const joiningDate = parseLocalDate(joiningDateInput);
      const parsedRetirementDate = parseLocalDate(retirementDateInput);

      if (!joiningDate || !parsedRetirementDate) {
        return { error: "Please enter valid dates.", result: null };
      }

      if (parsedRetirementDate < joiningDate) {
        return { error: "Retirement date cannot be earlier than joining date.", result: null };
      }

      const effectiveJoiningDate = new Date(joiningDate.getFullYear(), joiningDate.getMonth(), joiningDate.getDate());
      if (joiningTime === "after-noon") {
        effectiveJoiningDate.setDate(effectiveJoiningDate.getDate() + 1);
      }

      if (parsedRetirementDate < effectiveJoiningDate) {
        return {
          error: "With 'After Noon' joining, retirement/death date must be on or after the next day.",
          result: null,
        };
      }

      serviceLength = getServiceLength(effectiveJoiningDate, parsedRetirementDate);
      retirementDate = parsedRetirementDate;
    }

    // Overall gratuity cap depends on the retirement/death date
    // (₹25,00,000 on/after 01-04-2024, ₹20,00,000 before that).
    const applicableCap = getGratuityCap(retirementDate);

    const result = calculateGratuity(basicPayNum, daNum, npaNum, specialPayNum, serviceLength, gratuityType === "death", applicableCap);
    // DA is excluded from the pension base (it is added separately on top of the pension).
    const pensionEmoluments = basicPayNum + npaNum + specialPayNum;
    const pensionEstimate = calculatePensionEstimate(pensionEmoluments, serviceLength);
    return { error: "", result, serviceLength, pensionEstimate, applicableCap };
  }, [inputMode, joiningDateInput, joiningTime, retirementDateInput, serviceYears, serviceMonths, serviceDays, basicPayNum, daNum, npaNum, specialPayNum, gratuityType]);

  // Commutation of pension — for the retirement case in both input modes
  // (needs the date of birth and the retirement/death date).
  // Lump sum = round(monthly pension ÷ 3) × 12 × commutation factor (age next birthday).
  const commutationInfo = useMemo<CommutationInfo>(() => {
    if (!commuteEnabled || gratuityType !== "retirement") {
      return { status: "off" };
    }
    if (calculation.error || !calculation.result || !calculation.serviceLength) {
      return { status: "off" };
    }
    if (calculation.pensionEstimate.ineligible) {
      return { status: "off" };
    }
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dobInput)) {
      return { status: "error", message: "Enter Date of Birth (DD/MM/YYYY) to compute the commutation value." };
    }
    const dob = parseLocalDate(dobInput);
    const retirementDate = parseLocalDate(retirementDateInput);
    if (!dob || !retirementDate) {
      return { status: "error", message: "Enter a valid Date of Birth (DD/MM/YYYY)." };
    }
    if (dob >= retirementDate) {
      return { status: "error", message: "Date of Birth must be earlier than the retirement date." };
    }
    const ageNextBirthday = getAgeNextBirthday(dob, retirementDate);
    const factor = getCommutationFactor(ageNextBirthday);
    if (factor === undefined) {
      return { status: "error", message: "Commutation factor not available for this age." };
    }
    const monthlyPension = calculation.pensionEstimate.monthlyPension;
    const commutedMonthly = Math.round(monthlyPension / COMMUTATION_DIVISOR); // rounded off to the rupee
    const lumpSum = Math.round(commutedMonthly * 12 * factor);
    const reducedMonthly = monthlyPension - commutedMonthly;
    return { status: "ok", ageNextBirthday, factor, commutedMonthly, lumpSum, reducedMonthly };
  }, [commuteEnabled, gratuityType, calculation, dobInput, retirementDateInput]);

  return (
    <article className="max-w-6xl mx-auto px-3 sm:px-6 xl:px-0">
      <div className="mb-4">
        <h1 className="text-3xl font-bold mb-1">Gratuity and Pension Calculator</h1>
        <p className="text-base text-gray-600 dark:text-gray-400">
          Calculate retirement/death gratuity and estimated monthly pension or family pension as per Rajasthan Civil Services (Pension) Rules, 1996 (latest available amendments).
        </p>
      </div>

      {/* Gratuity Type Selection */}
      <div className="not-prose pt-5 mb-4">
        <label className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
          Benefit Type
        </label>
        <div className="flex gap-3">
          <button
            onClick={() => setGratuityType("retirement")}
            className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-300 ${
              gratuityType === "retirement"
                ? "bg-blue-600 text-white shadow-lg scale-105"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            Retirement Gratuity & Pension
          </button>
          <button
            onClick={() => setGratuityType("death")}
            className={`flex-1 px-6 py-3 rounded-lg font-medium transition duration-300 ${
              gratuityType === "death"
                ? "bg-purple-600 text-white shadow-lg scale-105"
                : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            }`}
          >
            Death Gratuity & Family Pension
          </button>
        </div>
      </div>

      {/* Input Mode Toggle */}
      <div className="not-prose mb-4">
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
      <div className="not-prose pt-4 mb-4">
        {/* Extra vertical gap on mobile: the field labels float above the inputs (absolute), so stacked fields need more clearance to avoid overlapping the helper text above */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-10 sm:gap-4">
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
      <div className="not-prose mb-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="relative">
            <label htmlFor="service-years" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>
          <div className="relative">
            <label htmlFor="service-months" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>
          <div className="relative">
            <label htmlFor="service-days" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors"
            />
          </div>

          <div className="relative">
            <label htmlFor="service-retirement-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
              {gratuityType === "retirement" ? "Retirement Date" : "Date of Death"} <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <input
                ref={retirementInputRef}
                id="service-retirement-date"
                type="text"
                value={retirementDateInput}
                onChange={(event) => setRetirementDateInput(handleDateChange(event.target.value, retirementDateInput, retirementInputRef))}
                onBlur={() => setRetirementDateError(validateDateInput(retirementDateInput))}
                onFocus={() => setRetirementDateError("")}
                placeholder="DD/MM/YYYY"
                maxLength={10}
                className="w-full px-3 py-2 pr-10 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-indigo-600 dark:focus:border-indigo-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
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
                style={{ colorScheme: "light dark" }}
              />
              <button
                type="button"
                onClick={() => retirementDatePickerRef.current?.showPicker?.()}
                className="absolute inset-y-0 right-2 flex items-center text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                aria-label="Open calendar"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
            {retirementDateError ? (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1 font-medium">⚠️ {retirementDateError}</p>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500 mt-2">
          Total qualifying service length · {gratuityType === "retirement" ? "Retirement" : "Death"} date selects the applicable gratuity cap (₹25,00,000 on/after 01-04-2024, ₹20,00,000 before) and is used for commutation of pension
        </p>
      </div>
      )}

      {/* Emoluments Inputs */}
      <div className="not-prose mb-4">
        <h3 className="text-lg font-bold mb-2 text-gray-900 dark:text-gray-50">Emoluments Details</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="relative">
            <label htmlFor="basic-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>

          <div className="relative">
            <label htmlFor="da" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
              Dearness Relief (DR %)
            </label>
            <select
              id="da"
              value={daMode === "preset" && daRateOptions.some((o) => o.value === daPercentage) ? daPercentage : "custom"}
              onChange={(e) => {
                const value = e.target.value;
                if (value === "custom") {
                  setDaMode("custom");
                } else {
                  setDaPercentage(value);
                  setDaMode("preset");
                }
              }}
              className="w-full px-3 py-2 pr-8 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors appearance-none"
              style={{ colorScheme: "light dark" }}
            >
              {daRateOptions.map((option) => (
                <option key={option.value} value={option.value} className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
                  {option.label} — {option.detail}
                </option>
              ))}
              <option value="custom" className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
                Custom / Enter manually
              </option>
            </select>
            {daMode === "custom" && (
              <div className="relative mt-3">
                <input
                  id="da-custom"
                  type="number"
                  value={daPercentage}
                  onChange={(e) => setDaPercentage(e.target.value)}
                  placeholder="0"
                  min="0"
                  max="100"
                  step="0.01"
                  className="w-full px-3 py-2 pr-12 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 font-medium">%</span>
              </div>
            )}
          </div>

          <div className="relative">
            <label htmlFor="npa" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>

          <div className="relative">
            <label htmlFor="special-pay" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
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
              className="w-full px-3 py-2 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
            />
          </div>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500 mt-3">
          Emoluments = Basic Pay + DR (calculated as % of Basic Pay) + NPA/NCA + Special Pay
        </p>
      </div>

      {/* Commutation of Pension (retirement case, both input modes) */}
      {gratuityType === "retirement" && (
        <div className="not-prose mb-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 px-4 py-2.5 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
            <div>
              <label htmlFor="commute" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
                Commutation of Pension
              </label>
              <select
                id="commute"
                value={commuteEnabled ? "one-third" : "none"}
                onChange={(e) => setCommuteEnabled(e.target.value === "one-third")}
                className="w-full px-3 py-1.5 pr-8 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors appearance-none"
                style={{ colorScheme: "light dark" }}
              >
                <option value="none">No Commutation</option>
                <option value="one-third">Commute 1/3rd (maximum allowed)</option>
              </select>
            </div>

            <div>
              <label htmlFor="dob-date" className="text-sm font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1 block">
                Date of Birth
              </label>
              <div className="relative">
                <input
                  ref={dobInputRef}
                  id="dob-date"
                  type="text"
                  value={dobInput}
                  onChange={(event) => setDobInput(handleDateChange(event.target.value, dobInput, dobInputRef))}
                  onBlur={() => setDobError(dobInput ? (validateDateInput(dobInput) || "") : "")}
                  onFocus={() => setDobError("")}
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  className="w-full px-3 py-1.5 pr-10 bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 transition-colors [&:-webkit-autofill]:!bg-white [&:-webkit-autofill]:dark:!bg-gray-800 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_white] dark:[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(31,41,55)]"
                />
                <input
                  ref={dobDatePickerRef}
                  type="date"
                  className="absolute opacity-0 w-0 h-0 pointer-events-none"
                  onChange={(event) => {
                    if (event.target.value) {
                      const [year, month, day] = event.target.value.split("-");
                      setDobInput(`${day}/${month}/${year}`);
                    }
                  }}
                  style={{ colorScheme: 'light dark' }}
                />
                <button
                  type="button"
                  onClick={() => dobDatePickerRef.current?.showPicker?.()}
                  className="absolute inset-y-0 right-2 flex items-center text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                  aria-label="Open calendar"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          {dobError ? (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1.5 font-medium">⚠️ {dobError}</p>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-500 mt-1.5">
              Lump sum against 1/3rd of monthly pension · pension reduced by that share for the first 14 years only · not applicable to family pension.
            </p>
          )}
        </div>
      )}

      {calculation.error ? (
        <div className="not-prose rounded-xl bg-red-50 dark:bg-red-950 border-l-4 border-red-500 p-5 shadow-md">
          <p className="text-red-900 dark:text-red-100 font-medium text-base flex items-center gap-3">
            <span className="text-xl">⚠️</span>
            {calculation.error}
          </p>
        </div>
      ) : (
        calculation.result && calculation.serviceLength && (
          <section className="not-prose space-y-3">
            {/* Main Result Card */}
            <div className="rounded-xl bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50 dark:from-green-950 dark:via-emerald-950 dark:to-teal-950 border border-green-200 dark:border-green-800 px-4 sm:px-5 py-4 shadow-lg">
              <h2 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-50 flex items-center gap-2">
                <span className="text-xl">💰</span>
                {gratuityType === "retirement" ? "Retirement Gratuity & Pension" : "Death Gratuity & Family Pension"}
              </h2>

              {/* Primary results: Gratuity & Monthly Pension side by side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                <div className="rounded-xl bg-white dark:bg-gray-900 p-4 border border-green-200 dark:border-green-800 shadow-md">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                    Gratuity Amount
                  </p>
                  <p className="text-3xl font-bold text-green-600 dark:text-green-300 font-mono">
                    {gratuityType === "retirement"
                      ? formatCurrency(calculation.result.retirementGratuity)
                      : formatCurrency(calculation.result.deathGratuity)}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {gratuityType === "retirement" ? "One-time retirement gratuity" : "One-time death gratuity"}
                  </p>
                  <div className="mt-1 rounded-lg bg-green-50 dark:bg-emerald-900/40 border border-green-200 dark:border-emerald-800 px-3 py-1.5">
                    {gratuityType === "retirement" ? (
                      <>
                        <p className="text-sm font-mono text-green-800 dark:text-emerald-300">
                          ({formatCurrency(calculation.result.emoluments)} ÷ 4) × {Math.min(calculation.result.sixMonthlyPeriods, MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY)} ={" "}
                          <span className="font-bold">{formatCurrency(Math.min(calculation.result.beforeCap, calculation.result.emoluments * 16.5))}</span>
                          <span className="text-gray-500 dark:text-gray-400 mx-1">|</span>
                          <span className="text-xs">max {formatCurrency(calculation.result.emoluments * 16.5)} · cap {formatCurrency(calculation.result.appliedCap)}</span>
                        </p>
                        <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                          ¼ of emoluments for each completed 6-monthly period (remainder over 3 months rounds up) · maximum 16.5× emoluments (66 periods) · overall cap {formatCurrency(calculation.result.appliedCap)}.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-mono text-green-800 dark:text-emerald-300">
                          {formatCurrency(calculation.result.emoluments)} × {getDeathGratuityMultiplier(calculation.serviceLength)} ={" "}
                          <span className="font-bold">{formatCurrency(calculation.result.beforeCap)}</span>
                          <span className="text-gray-500 dark:text-gray-400 mx-1">|</span>
                          <span className="text-xs">cap {formatCurrency(calculation.result.appliedCap)}</span>
                        </p>
                        <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                          Multiplier by length of service: 2× (&lt;1 yr) · 6× (&lt;5 yrs) · 12× (&lt;11 yrs) · 20× (&lt;20 yrs) · ½ month per 6-monthly period, max 33× (≥20 yrs) · overall cap {formatCurrency(calculation.result.appliedCap)}.
                        </p>
                      </>
                    )}
                  </div>
                  {calculation.result.isCapped && (
                    <p className="text-sm text-orange-600 dark:text-orange-400 mt-1 font-medium">
                      ⓘ Capped at maximum limit of {formatCurrency(calculation.result.appliedCap)}
                      {calculation.result.appliedCap === MAX_GRATUITY_BEFORE_01042024 ? " (pre-01-04-2024 ceiling)" : ""}
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-white dark:bg-gray-900 p-4 border border-green-200 dark:border-green-800 shadow-md">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                    {gratuityType === "retirement" ? "Estimated Monthly Pension" : "Estimated Family Pension"}
                  </p>
                  {calculation.pensionEstimate.ineligible ? (
                    <>
                      <p className="text-3xl font-bold text-gray-400 dark:text-gray-500">
                        Not Eligible
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        Minimum {MIN_PENSION_SERVICE_YEARS} years of qualifying service required for pension
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-300 font-mono">
                        {formatCurrency(
                          gratuityType === "retirement"
                            ? commutationInfo.status === "ok"
                              ? commutationInfo.reducedMonthly
                              : calculation.pensionEstimate.monthlyPension
                            : calculation.pensionEstimate.familyPension
                        )}
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                        {gratuityType === "retirement"
                          ? commutationInfo.status === "ok"
                            ? `${Math.round(calculation.pensionEstimate.pensionFactor * 100)}% of full pension · reduced by the commuted 1/3rd for first ${COMMUTATION_RECOVERY_YEARS} years`
                            : `${Math.round(calculation.pensionEstimate.pensionFactor * 100)}% of full pension (full after ${FULL_PENSION_SERVICE_YEARS} years)`
                          : "Base family pension at 30% of emoluments"}
                      </p>
                      <div className="mt-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5">
                        <p className="text-sm font-mono text-emerald-800 dark:text-emerald-300">
                          {formatCurrency(
                            gratuityType === "retirement"
                              ? commutationInfo.status === "ok"
                                ? commutationInfo.reducedMonthly
                                : calculation.pensionEstimate.monthlyPension
                              : calculation.pensionEstimate.familyPension
                          )}{" "}
                          <span className="text-gray-500 dark:text-gray-400">(base{gratuityType === "retirement" && commutationInfo.status === "ok" ? ", reduced" : ""})</span>
                          <span className="mx-1">+</span> DR ({(parseFloat(daPercentage) || 0)}%){" "}
                          {formatCurrency(
                            ((gratuityType === "retirement"
                              ? calculation.pensionEstimate.monthlyPension
                              : calculation.pensionEstimate.familyPension) * (parseFloat(daPercentage) || 0)) / 100
                          )}{" "}
                          <span className="mx-1">=</span>
                          <span className="font-bold">
                            {formatCurrency(
                              (gratuityType === "retirement"
                                ? commutationInfo.status === "ok"
                                  ? commutationInfo.reducedMonthly
                                  : calculation.pensionEstimate.monthlyPension
                                : calculation.pensionEstimate.familyPension) +
                                ((gratuityType === "retirement"
                                  ? calculation.pensionEstimate.monthlyPension
                                  : calculation.pensionEstimate.familyPension) * (parseFloat(daPercentage) || 0)) / 100
                            )}
                          </span>
                        </p>
                        <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                          DR (Dearness Relief) is not part of the pension base. It is computed on the original pension and added on top, even when the pension is reduced by commutation.
                        </p>
                      </div>
                      {gratuityType === "retirement" && commutationInfo.status === "ok" && (
                        <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                          ℹ️ Full pension of {formatCurrency(calculation.pensionEstimate.monthlyPension)} (+ DR) resumes after {COMMUTATION_RECOVERY_YEARS} years.
                        </p>
                      )}
                      {gratuityType === "retirement" && calculation.pensionEstimate.minimumApplied && (
                        <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                          Minimum pension floor applied: {formatCurrency(MIN_MONTHLY_PENSION)}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Supporting details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-green-200 dark:border-green-800">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-1">
                    Total Emoluments
                  </p>
                  <p className="text-xl font-bold text-blue-600 dark:text-blue-300">
                    {formatCurrency(calculation.result.emoluments)}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    Basic + DR + NPA + Special Pay
                  </p>
                </div>

                <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-green-200 dark:border-green-800">
                  <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-1">
                    Qualifying Service
                  </p>
                  <p className="text-xl font-bold text-purple-600 dark:text-purple-300">
                    {calculation.serviceLength.years}y {calculation.serviceLength.months}m {calculation.serviceLength.days}d
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {calculation.result.sixMonthlyPeriods} completed six-monthly periods
                  </p>
                </div>
              </div>
            </div>

            {/* Commutation of Pension — separate result box */}
            {gratuityType === "retirement" && commutationInfo.status !== "off" && (
              <div className="rounded-xl bg-gradient-to-br from-purple-50 via-fuchsia-50 to-indigo-50 dark:from-purple-950 dark:via-fuchsia-950 dark:to-indigo-950 border border-purple-200 dark:border-purple-800 px-4 sm:px-5 py-4 shadow-lg">
                <h3 className="text-lg font-bold mb-2 text-gray-900 dark:text-gray-50 flex items-center gap-2">
                  <span className="text-lg">🔁</span>
                  Commutation of Pension
                </h3>
                {commutationInfo.status === "error" ? (
                  <p className="text-sm text-orange-600 dark:text-orange-400 font-medium">⚠️ {commutationInfo.message}</p>
                ) : (
                  <div className="rounded-xl bg-white dark:bg-gray-900 p-4 border border-purple-200 dark:border-purple-800 shadow-md">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 mb-2">
                      Lump Sum Payable
                    </p>
                    <p className="text-3xl font-bold text-purple-600 dark:text-purple-300 font-mono">
                      {formatCurrency(commutationInfo.lumpSum)}
                    </p>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                      Paid once against 1/3rd of monthly pension · recovered over {COMMUTATION_RECOVERY_YEARS} years
                    </p>
                    <div className="mt-2 rounded-lg bg-purple-50 dark:bg-purple-900/40 border border-purple-200 dark:border-purple-800 px-3 py-1.5">
                      <p className="text-sm font-mono text-purple-800 dark:text-purple-300">
                        ({formatCurrency(calculation.pensionEstimate.monthlyPension)} ÷ 3 ≈ {formatCurrency(commutationInfo.commutedMonthly)}) × 12 × {commutationInfo.factor.toFixed(3)}
                        <span className="text-gray-500 dark:text-gray-400 mx-1">|</span>
                        <span className="text-xs">age {commutationInfo.ageNextBirthday} next b&apos;day</span>
                      </p>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                        Monthly pension reduced to {formatCurrency(commutationInfo.reducedMonthly)} (base) + DR for the first {COMMUTATION_RECOVERY_YEARS} years; full pension resumes afterwards. Family pension unaffected.
                      </p>
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-400 mt-2">
                      📖 As per the Rajasthan Civil Services (Commutation of Pension) Rules, 1996 (max 1/3rd of pension) — amended by{" "}
                      <OrderLink href="/files/rules/pension-rules/20171001_F-RULES-7099-30102017.pdf">Order F.12(7)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Calculation Breakdown */}
            <div className="rounded-xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950 dark:via-indigo-950 dark:to-purple-950 border border-blue-200 dark:border-blue-800 px-4 sm:px-5 py-4 shadow-lg">
              <h3 className="text-lg font-bold mb-2 text-gray-900 dark:text-gray-50 flex items-center gap-2">
                <span className="text-lg">📊</span>
                Calculation Breakdown
              </h3>

              <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                {/* Emoluments breakdown */}
                <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800">
                  <p className="font-medium mb-2">📋 Emoluments Breakdown</p>
                  <div className="space-y-1">
                    <p>Basic Pay: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(basicPayNum)}</span></p>
                    <p>DR ({(parseFloat(daPercentage) || 0)}% of Basic Pay): <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(daNum)}</span></p>
                    <p>NPA / NCA: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(npaNum)}</span></p>
                    <p>Special Pay: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(specialPayNum)}</span></p>
                  </div>
                  <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                    Total Emoluments = {formatCurrency(basicPayNum)} + {formatCurrency(daNum)} + {formatCurrency(npaNum)} + {formatCurrency(specialPayNum)} ={" "}
                    <span className="font-bold text-green-600 dark:text-green-300">{formatCurrency(calculation.result.emoluments)}</span>
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                    📖 Emoluments per Rule 45, RCS (Pension) Rules, 1996 — revised per 7th CPC by{" "}
                    <OrderLink href="/files/rules/pension-rules/20171001_F-RULES-7098-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
                  </p>
                </div>

                {/* Service breakdown */}
                <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800">
                  <p className="font-medium mb-2">🗓️ Qualifying Service</p>
                  <p>Total service: <span className="font-bold text-purple-600 dark:text-purple-300">{calculation.serviceLength.years}y {calculation.serviceLength.months}m {calculation.serviceLength.days}d</span></p>
                  <p>Completed six-monthly periods: <span className="font-bold text-purple-600 dark:text-purple-300">{calculation.result.sixMonthlyPeriods}</span></p>
                  {calculation.result.remainingMonths > 0 && (
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {calculation.result.remainingMonths.toFixed(1)} remaining months → {calculation.result.remainingMonths > 3 ? "rounded up to a full 6-month period" : "not counted"}
                    </p>
                  )}
                </div>

                {gratuityType === "retirement" ? (
                  <>
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">💰 Retirement Gratuity Calculation</p>
                      <p>Formula: <span className="font-mono">Gratuity = (Emoluments ÷ 4) × Completed six-monthly periods</span></p>
                      <p>Completed six-monthly periods: <span className="font-bold text-blue-600 dark:text-blue-300">{calculation.result.sixMonthlyPeriods}</span></p>
                      {calculation.result.sixMonthlyPeriods > MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY && (
                        <p className="text-xs text-orange-600 dark:text-orange-400">
                          Limited to {MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY} six-monthly periods (maximum gratuity = 16.5 × Emoluments)
                        </p>
                      )}
                      <p>Maximum: <span className="font-bold">16.5 × Emoluments</span> = {formatCurrency(calculation.result.emoluments * 16.5)} <span className="text-xs text-gray-500 dark:text-gray-400">(= {MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY} six-monthly periods × ¼ Emoluments)</span></p>
                      <p>
                        Overall cap: <span className="font-bold">{formatCurrency(calculation.result.appliedCap)}</span>
                        {calculation.result.appliedCap === MAX_GRATUITY_BEFORE_01042024 && (
                          <span className="text-xs text-gray-500 dark:text-gray-400"> (pre-01-04-2024 ceiling)</span>
                        )}
                      </p>
                      <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                        ({formatCurrency(calculation.result.emoluments)} ÷ 4) × {Math.min(calculation.result.sixMonthlyPeriods, MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY)} =
                        <span className="font-bold text-green-600 dark:text-green-300"> {formatCurrency(Math.min(calculation.result.beforeCap, calculation.result.emoluments * 16.5))}</span>
                      </p>
                      {calculation.result.sixMonthlyPeriods > MAX_SIX_MONTHLY_PERIODS_FOR_GRATUITY && (
                        <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                          Effective gratuity = {formatCurrency(calculation.result.emoluments * 16.5)} (capped at 16.5 × Emoluments)
                        </p>
                      )}
                      {calculation.result.isCapped && (
                        <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                          Capped to maximum limit → Gratuity = {formatCurrency(calculation.result.cappedAmount)}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                        📖 Rule 54(1), RCS (Pension) Rules, 1996 · Ceiling ₹25,00,000 w.e.f. 01-04-2024 by{" "}
                        <OrderLink href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink>{" "}
                        (Corrigendum <OrderLink href="/files/rules/pension-rules/20250401_14394.pdf">dt. 03-04-2025</OrderLink>) · Ceiling ₹20,00,000 earlier by{" "}
                        <OrderLink href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800">
                      <p className="font-medium mb-2">💰 Death Gratuity Calculation</p>
                      <p>Formula (based on service length):</p>
                      {calculation.serviceLength.years < 1 && <p>Less than 1 year: <span className="font-bold">2 × Emoluments</span></p>}
                      {calculation.serviceLength.years >= 1 && calculation.serviceLength.years < 5 && <p>1-5 years: <span className="font-bold">6 × Emoluments</span></p>}
                      {calculation.serviceLength.years >= 5 && calculation.serviceLength.years < 11 && <p>5-11 years: <span className="font-bold">12 × Emoluments</span></p>}
                      {calculation.serviceLength.years >= 11 && calculation.serviceLength.years < 20 && <p>11-20 years: <span className="font-bold">20 × Emoluments</span></p>}
                      {calculation.serviceLength.years >= 20 && <p>20+ years: <span className="font-bold">0.5 × Emoluments × Six-monthly periods (max 33)</span></p>}
                      <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                        {formatCurrency(calculation.result.emoluments)} × {getDeathGratuityMultiplier(calculation.serviceLength)} =
                        <span className="font-bold text-green-600 dark:text-green-300"> {formatCurrency(calculation.result.beforeCap)}</span>
                      </p>
                      {calculation.result.isCapped && (
                        <p className="text-xs text-orange-600 dark:text-orange-400 mt-1">
                          Capped to maximum limit → Death Gratuity = {formatCurrency(calculation.result.cappedAmount)}
                        </p>
                      )}
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                        📖 Rule 55(1), RCS (Pension) Rules, 1996 (multiplier slabs) · Ceiling ₹25,00,000 w.e.f. 01-04-2024 by{" "}
                        <OrderLink href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink>{" "}
                        (Corrigendum <OrderLink href="/files/rules/pension-rules/20250401_14394.pdf">dt. 03-04-2025</OrderLink>) · Ceiling ₹20,00,000 earlier by{" "}
                        <OrderLink href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
                      </p>
                    </div>
                  </>
                )}

                {/* Pension breakdown */}
                <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800">
                  <p className="font-medium mb-2">{gratuityType === "retirement" ? "🧾 Monthly Pension Breakdown" : "🧾 Family Pension Breakdown"}</p>
                  {calculation.pensionEstimate.ineligible ? (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      Not eligible — minimum {MIN_PENSION_SERVICE_YEARS} years of qualifying service required.
                    </p>
                  ) : (
                    <>
                      <p>Emoluments (excluding DR): <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(basicPayNum + npaNum + specialPayNum)}</span></p>
                      {gratuityType === "retirement" ? (
                        <>
                          <p>Full pension (50%): <span className="font-bold">{formatCurrency((basicPayNum + npaNum + specialPayNum) * 0.5)}</span></p>
                          <p>Pension factor: <span className="font-bold">{Math.round(calculation.pensionEstimate.pensionFactor * 100)}%</span> (qualifying service ÷ 25)</p>
                          <p>Base monthly pension: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(calculation.pensionEstimate.monthlyPension)}</span></p>
                          {commutationInfo.status === "ok" && (
                            <p>Reduced pension after commutation: <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(commutationInfo.reducedMonthly)}</span></p>
                          )}
                          {calculation.pensionEstimate.minimumApplied && (
                            <p className="text-xs text-orange-600 dark:text-orange-400">Minimum pension floor applied: {formatCurrency(MIN_MONTHLY_PENSION)}</p>
                          )}
                        </>
                      ) : (
                        <p>Base family pension (30% of Emoluments): <span className="font-bold text-blue-600 dark:text-blue-300">{formatCurrency(calculation.pensionEstimate.familyPension)}</span></p>
                      )}
                      <p className="pt-1 border-t border-gray-200 dark:border-gray-700 mt-2">
                        + DR ({(parseFloat(daPercentage) || 0)}%):{" "}
                        <span className="font-bold text-blue-600 dark:text-blue-300">
                          {formatCurrency(
                            (gratuityType === "retirement"
                              ? calculation.pensionEstimate.monthlyPension
                              : calculation.pensionEstimate.familyPension) * (parseFloat(daPercentage) || 0) / 100
                          )}
                        </span>
                      </p>
                      <p className="pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                        Total {gratuityType === "retirement" ? "monthly pension" : "family pension"} (with DR) =
                        <span className="font-bold text-green-600 dark:text-green-300"> {formatCurrency(
                          (gratuityType === "retirement"
                            ? commutationInfo.status === "ok"
                              ? commutationInfo.reducedMonthly
                              : calculation.pensionEstimate.monthlyPension
                            : calculation.pensionEstimate.familyPension) +
                            ((gratuityType === "retirement"
                              ? calculation.pensionEstimate.monthlyPension
                              : calculation.pensionEstimate.familyPension) * (parseFloat(daPercentage) || 0) / 100)
                        )}</span>
                      </p>
                      {gratuityType === "retirement" ? (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                          📖 Rule 54(2), RCS (Pension) Rules, 1996: full pension after 25 years w.e.f. 01-04-2023 by{" "}
                          <OrderLink href="/files/rules/pension-rules/20230401_12731.pdf">Notification F.12(3)FD/Rules/2023 dt. 25-07-2023</OrderLink>{" "}
                          (earlier 28 years w.e.f. 01-07-2013 by{" "}
                          <OrderLink href="/files/rules/pension-rules/20130406_F12(3)08-I-06.04.2013.pdf">Order F.12(3)FD(Rules)/08 dt. 06-04-2013</OrderLink>) · Minimum pension ₹8,850 w.e.f. 01-10-2017 by{" "}
                          <OrderLink href="/files/rules/pension-rules/20171001_F-RULES-7098-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink>
                        </p>
                      ) : (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                          📖 Family pension (30% of emoluments) per Rule 62, RCS (Pension) Rules, 1996 — duration for deaths on/after 01-04-2024 amended by{" "}
                          <OrderLink href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink>
                        </p>
                      )}
                      {gratuityType === "retirement" && commutationInfo.status === "ok" && (
                        <div className="rounded-lg bg-white dark:bg-gray-900 p-3 border border-blue-200 dark:border-blue-800 mt-2">
                          <p className="font-medium mb-2">🔁 Commutation of Pension</p>
                          <div className="space-y-1">
                            <p>Commutable portion (max 1/3rd): <span className="font-bold">{formatCurrency(calculation.pensionEstimate.monthlyPension)} ÷ 3 ≈ {formatCurrency(commutationInfo.commutedMonthly)}</span> per month (rounded off to the rupee)</p>
                            <p>Age on next birthday (as on retirement date): <span className="font-bold">{commutationInfo.ageNextBirthday} years</span></p>
                            <p>Commutation factor (LIC 94-96 Ultimate @ 8%): <span className="font-bold">{commutationInfo.factor.toFixed(3)}</span></p>
                            <p>Lump sum payable: <span className="font-bold text-green-600 dark:text-green-300">{formatCurrency(commutationInfo.commutedMonthly)} × 12 × {commutationInfo.factor.toFixed(3)} = {formatCurrency(commutationInfo.lumpSum)}</span></p>
                            <p>Pension reduced to <span className="font-bold">{formatCurrency(commutationInfo.reducedMonthly)}</span> (+ DR) for the first {COMMUTATION_RECOVERY_YEARS} years only; full pension restored thereafter. Family pension is not affected.</p>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                            📖 As per the Rajasthan Civil Services (Commutation of Pension) Rules, 1996 (max 1/3rd of pension) — amended by{" "}
                            <OrderLink href="/files/rules/pension-rules/20171001_F-RULES-7099-30102017.pdf">Order F.12(7)FD(Rules)/2017 dt. 30-10-2017</OrderLink>{" "}
                            (commutation on minimum pension ₹8,850, w.e.f. 01-10-2017)
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        )
      )}

      {/* Information Section */}
      <div className="not-prose mt-6 rounded-xl bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-4 sm:p-5">
        <h3 className="text-lg font-bold mb-3 text-amber-900 dark:text-amber-100 flex items-center gap-2">
          <span className="text-lg">📚</span>
          ग्रेच्युटी एवं पेंशन की गणना कैसे होती है? (How are Gratuity and Pension calculated?)
        </h3>

        <div className="space-y-2 text-amber-900 dark:text-amber-100">
          <div className="rounded-lg bg-white dark:bg-amber-900 p-3 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-base mb-2">✓ सेवानिवृत्ति ग्रेच्युटी (Retirement Gratuity):</h4>
            <ul className="space-y-1 list-disc list-inside">
              <li className="text-sm">5 साल की qualifying service पूर्ण करने पर मिलती है</li>
              <li className="text-sm">सूत्र: <span className="font-mono bg-amber-100 dark:bg-amber-800 px-2 py-1 rounded">Emoluments ÷ 4 × छह माह की अवधि</span></li>
              <li className="text-sm">six-monthly periods की गणना: शेष माह 3 से अधिक हों तो 6 मान की गिनती होती है, 3 से कम हों तो नहीं गिनती (Remaining months more than 3 count as a full 6-month period; less than 3 are not counted)</li>
              <li className="text-sm">अधिकतम: 16.5 × Emoluments</li>
              <li className="text-sm">समग्र सीमा: ₹25,00,000 <span className="text-xs text-amber-600 dark:text-amber-400">(w.e.f. 01-04-2024)</span>; इससे पहले की सेवानिवृत्ति/मृत्यु दिनांक पर ₹20,00,000 <span className="text-xs text-amber-600 dark:text-amber-400">(Cap: ₹25,00,000 on/after 01-04-2024, ₹20,00,000 before that — chosen by retirement/death date)</span></li>
            </ul>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-2 pt-2 border-t border-amber-200 dark:border-amber-700">
              📖 संबंधित आदेश: Ceiling ₹25,00,000 w.e.f. 01-04-2024 — <OrderLink amber href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink> (शुद्धिपत्र <OrderLink amber href="/files/rules/pension-rules/20250401_14394.pdf">dt. 03-04-2025</OrderLink>) · Ceiling ₹20,00,000 — <OrderLink amber href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
            </p>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-3 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-base mb-2">✓ मृत्यु ग्रेच्युटी (Death Gratuity):</h4>
            <ul className="space-y-1 text-sm">
              <li>• 1 साल से कम: <span className="font-bold">2 × Emoluments</span></li>
              <li>• 1 से 5 साल:  <span className="font-bold">6 × Emoluments</span></li>
              <li>• 5 से 11 साल: <span className="font-bold">12 × Emoluments</span></li>
              <li>• 11 से 20 साल: <span className="font-bold">20 × Emoluments</span></li>
              <li>• 20 साल या अधिक: <span className="font-bold">0.5 × Emoluments × छह माह की अवधि (अधिकतम 33)</span></li>
              <li className="pt-1 border-t border-amber-200 dark:border-amber-700 font-bold">• समग्र सीमा: ₹25,00,000 <span className="text-xs font-normal text-amber-600 dark:text-amber-400">(w.e.f. 01-04-2024)</span>; इससे पहले ₹20,00,000 <span className="text-xs font-normal text-amber-600 dark:text-amber-400">(₹20,00,000 before 01-04-2024)</span></li>
            </ul>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-2 pt-2 border-t border-amber-200 dark:border-amber-700">
              📖 संबंधित आदेश: Ceiling ₹25,00,000 w.e.f. 01-04-2024 — <OrderLink amber href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink> (शुद्धिपत्र <OrderLink amber href="/files/rules/pension-rules/20250401_14394.pdf">dt. 03-04-2025</OrderLink>) · Ceiling ₹20,00,000 — <OrderLink amber href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
            </p>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-3 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-base mb-2">✓ पेंशन (Pension):</h4>
            <ul className="space-y-1 list-disc list-inside">
              <li className="text-sm">न्यूनतम 10 वर्ष की qualifying service चाहिए — 10 वर्ष से कम सेवा पर कोई मासिक पेंशन या परिवारिक पेंशन नहीं मिलती (Minimum 10 years qualifying service required; no monthly or family pension for service less than 10 years)</li>
              <li className="text-sm">सेवा की गिनती six-monthly periods (6 माह की अवधि) में होती है — शेष माह 3 से अधिक हों तो 6 मान की गिनती होती है, 3 से कम हों तो नहीं गिनती (Service is counted in six-monthly periods: remaining months more than 3 count as a full 6-month period, less than 3 are not counted)</li>
              <li className="text-sm">सूत्र: <span className="font-mono bg-amber-100 dark:bg-amber-800 px-2 py-1 rounded">Monthly Pension = 50% of Emoluments (excluding DR) × (Qualifying Service ÷ 25)</span></li>
              <li className="text-sm">DR (Dearness Relief) को पेंशन के आधार से हटाया जाता है — DR पेंशन के ऊपर अलग से जोड़ा जाता है (DR is excluded from the pension base; DR is added separately on top of the pension)</li>
              <li className="text-sm">कम्युटेशन (Commutation): पेंशन का अधिकतम 1/3 भाग एकमुश्त (lump sum) निकाला जा सकता है — इसके बदले पेंशन पहली 14 वर्षों तक उस अंश से कम मिलती है, फिर पूर्ण पेंशन बहाल हो जाती है। फैमिली पेंशन पर कम्युटेशन का कोई असर नहीं होता (Commutation: up to 1/3rd of pension may be taken as lump sum; the pension is reduced by that share for the first 14 years only — family pension is not affected)</li>
              <li className="text-sm">Full pension after {FULL_PENSION_SERVICE_YEARS} years of qualifying service</li>
              <li className="text-sm">परिवारिक पेंशन (Family Pension): Emoluments का 30%</li>
              <li className="text-sm">न्यूनतम मासिक पेंशन: {formatCurrency(MIN_MONTHLY_PENSION)}</li>
            </ul>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-2 pt-2 border-t border-amber-200 dark:border-amber-700">
              📖 संबंधित आदेश: पूर्ण पेंशन हेतु 25 वर्ष (पहले 28 वर्ष) w.e.f. 01-04-2023 — <OrderLink amber href="/files/rules/pension-rules/20230401_12731.pdf">Notification F.12(3)FD/Rules/2023 dt. 25-07-2023</OrderLink> · 28 वर्ष w.e.f. 01-07-2013 — <OrderLink amber href="/files/rules/pension-rules/20130406_F12(3)08-I-06.04.2013.pdf">Order F.12(3)FD(Rules)/08 dt. 06-04-2013</OrderLink> · न्यूनतम पेंशन ₹8,850 w.e.f. 01-10-2017 — <OrderLink amber href="/files/rules/pension-rules/20171001_F-RULES-7098-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> · कम्यूटेशन नियम संशोधन — <OrderLink amber href="/files/rules/pension-rules/20171001_F-RULES-7099-30102017.pdf">Order F.12(7)FD(Rules)/2017 dt. 30-10-2017</OrderLink> · फैमिली पेंशन अवधि (मृत्यु on/after 01-04-2024) — <OrderLink amber href="/files/rules/pension-rules/20240401_14032.pdf">Notification F.12(4)FD/Rules/2024 dt. 01-04-2024</OrderLink>
            </p>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-3 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-base mb-2">💡 Emoluments में क्या शामिल है?</h4>
            <ul className="space-y-1 list-disc list-inside">
              <li className="text-sm">Pay in Level (Pay Matrix के अनुसार वेतन)</li>
              <li className="text-sm">Dearness Relief (DR)</li>
              <li className="text-sm">NPA / NCA (यदि लागू हो)</li>
              <li className="text-sm">Special Pay (यदि कोई हो)</li>
            </ul>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              • DR को <span className="font-bold">Gratuity</span> में शामिल किया जाता है<br/>
              • DR को <span className="font-bold">Pension</span> से हटाया जाता है — DR पेंशन के ऊपर अलग से जोड़ा जाता है<br/>
              (DR is included for gratuity calculation; DR is excluded from pension calculation and added separately on top of the pension)
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-2 pt-2 border-t border-amber-200 dark:border-amber-700">
              📖 Rule 45 (Emoluments) 7वें वेतन आयोग के अनुसार संशोधित — <OrderLink amber href="/files/rules/pension-rules/20171001_F-RULES-7098-30102017.pdf">Order F.12(6)FD(Rules)/2017 dt. 30-10-2017</OrderLink> (w.e.f. 01-10-2017)
            </p>
          </div>

          <div className="rounded-lg bg-white dark:bg-amber-900 p-3 border border-amber-200 dark:border-amber-700">
            <h4 className="font-bold text-base mb-2">📖 नियम संदर्भ:</h4>
            <p className="text-sm mb-2">
              यह कैलकुलेटर <span className="font-bold">Rajasthan Civil Services (Pension) Rules, 1996</span> के अनुसार बनाया गया है। Gratuity एवं Pension के नियम मुख्यतः इन आदेशों/संशोधनों पर आधारित हैं:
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
                {" "}(दिनांक 11-03-2022) — जनवरी 2020–जून 2021 के बीच सेवानिवृत्त कर्मचारियों के लिए Gratuity/अवकाश नकदीकरण हेतु अनुमानित DR दरें
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20171030_F-RULES-7065-30102017.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(6)FD(Rules)/2017</a>
                {" "}(दिनांक 30-10-2017) — Gratuity की सीमा ₹20,00,000 निर्धारित
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20230401_12731.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Notification No. F.12(3)FD/Rules/2023</a>
                {" "}(दिनांक 25-07-2023) — Full pension हेतु qualifying service 28 से घटाकर 25 वर्ष (Rule 54 में संशोधन), w.e.f. 01-04-2023
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20130406_F12(3)08-I-06.04.2013.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(3)FD(Rules)/08</a>
                {" "}(दिनांक 06-04-2013) — Full pension हेतु qualifying service 28 वर्ष निर्धारित, w.e.f. 01-07-2013
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20171001_F-RULES-7098-30102017.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(6)FD(Rules)/2017</a>
                {" "}(दिनांक 30-10-2017) — 7वां वेतन आयोग: न्यूनतम पेंशन ₹8,850 एवं Rule 45 (Emoluments) में संशोधन, w.e.f. 01-10-2017
              </li>
              <li>
                •{" "}
                <a href="/files/rules/pension-rules/20171001_F-RULES-7099-30102017.pdf" target="_blank" rel="noopener noreferrer" className="font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100">Order No. F.12(7)FD(Rules)/2017</a>
                {" "}(दिनांक 30-10-2017) — Commutation of Pension Rules, 1996 में संशोधन (न्यूनतम पेंशन ₹8,850 पर commutation), w.e.f. 01-10-2017
              </li>
            </ul>
          </div>
        </div>
      </div>
    </article>
  );
}
