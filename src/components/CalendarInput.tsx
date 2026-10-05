"use client";

import { useEffect, useRef, useState } from "react";
import { formatDateInput } from "@/lib/date-utils";

type CalendarInputProps = {
  id: string;
  label: string;
  type: "date" | "month";
  value: string;
  onChange: (value: string) => void;
};

function displayValue(value: string, type: CalendarInputProps["type"]): string {
  if (!value) return "";
  if (type === "month") {
    const [year, month] = value.split("-");
    return year && month ? `${month}/${year}` : "";
  }
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "";
}

function parseDisplayValue(value: string, type: CalendarInputProps["type"]): string | null {
  const parts = value.trim().split(/[/.\-]/).map((part) => part.trim());
  if (type === "month") {
    if (parts.length !== 2 || !parts.every((part) => /^\d{1,4}$/.test(part))) return null;
    const [first, second] = parts;
    const year = first.length === 4 ? first : second;
    const month = first.length === 4 ? second : first;
    const monthNumber = Number(month);
    if (year.length !== 4 || monthNumber < 1 || monthNumber > 12) return null;
    return `${year}-${String(monthNumber).padStart(2, "0")}`;
  }

  if (parts.length !== 3 || !parts.every((part) => /^\d{1,4}$/.test(part))) return null;
  const [first, second, third] = parts;
  const year = first.length === 4 ? first : third;
  const month = Number(second);
  const day = Number(first.length === 4 ? third : first);
  const yearNumber = Number(year);
  if (year.length !== 4 || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(yearNumber, month - 1, day);
  if (date.getFullYear() !== yearNumber || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatMonthInput(value: string, previousValue: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 6);
  const deleting = value.length < previousValue.length;
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  if (digits.length === 2) return deleting ? digits : `${digits}/`;
  return digits;
}

export default function CalendarInput({ id, label, type, value, onChange }: CalendarInputProps) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const [textValue, setTextValue] = useState(() => displayValue(value, type));

  useEffect(() => {
    if (document.activeElement !== textInputRef.current) setTextValue(displayValue(value, type));
  }, [value, type]);

  const openPicker = () => {
    const picker = pickerRef.current;
    if (!picker) return;
    if (picker.showPicker) picker.showPicker();
    else picker.click();
  };

  return (
    <div className="relative">
      <div className="relative group pt-5">
      <input
        ref={textInputRef}
        id={id}
        type="text"
        value={textValue}
        placeholder={type === "date" ? "DD/MM/YYYY" : "MM/YYYY"}
        aria-label={label}
        onChange={(event) => {
          const cursorPosition = event.target.selectionStart ?? 0;
          const rawValue = event.target.value;
          const nextValue = type === "date"
            ? formatDateInput(rawValue, textValue)
            : formatMonthInput(rawValue, textValue);
          setTextValue(nextValue);
          const parsed = parseDisplayValue(nextValue, type);
          onChange(parsed ?? "");
          window.setTimeout(() => {
            const input = textInputRef.current;
            if (!input) return;
            const position = Math.min(cursorPosition + nextValue.length - rawValue.length, nextValue.length);
            input.setSelectionRange(position, position);
          }, 0);
        }}
        maxLength={type === "date" ? 10 : 7}
        className="w-full px-0 py-2 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-base focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none transition-[border-color,border-width] duration-300 [&:-webkit-autofill]:[-webkit-text-fill-color:rgb(17_24_39)] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:rgb(243_244_246)] [&:-webkit-autofill]:shadow-[0_0_0_1000px_white_inset] dark:[&:-webkit-autofill]:shadow-[0_0_0_1000px_rgb(17_24_39)_inset] [&:-webkit-autofill]:bg-transparent"
      />
      <input
        ref={pickerRef}
        type={type}
        value={value}
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          onChange(event.target.value);
          setTextValue(displayValue(event.target.value, type));
        }}
        className="absolute opacity-0 w-0 h-0 pointer-events-none"
        style={{ colorScheme: "light dark" }}
      />
      <button
        type="button"
        onClick={openPicker}
        className="absolute right-0 bottom-2 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        aria-label={`Open ${label.toLowerCase()} calendar`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </button>
      <div className="absolute bottom-0 left-0 h-0.5 w-0 bg-gradient-to-r from-blue-600 to-blue-400 transition-[width] duration-300 group-focus-within:w-full dark:from-blue-400 dark:to-blue-300" />
      <label htmlFor={id} className="absolute left-0 top-0 text-sm font-semibold uppercase tracking-wider leading-tight text-gray-600 dark:text-gray-400">{label}</label>
      </div>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Use {type === "date" ? "DD/MM/YYYY" : "MM/YYYY"} or pick from the calendar.</p>
    </div>
  );
}
