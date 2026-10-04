"use client";

import { useRef } from "react";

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

export default function CalendarInput({ id, label, type, value, onChange }: CalendarInputProps) {
  const pickerRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const picker = pickerRef.current;
    if (!picker) return;
    if (picker.showPicker) picker.showPicker();
    else picker.click();
  };

  return (
    <div className="relative group">
      <input
        id={id}
        type="text"
        value={displayValue(value, type)}
        readOnly
        placeholder={type === "date" ? "DD/MM/YYYY" : "MM/YYYY"}
        aria-label={label}
        onClick={openPicker}
        className="w-full px-0 py-1.5 pr-10 bg-transparent border-b-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 font-medium text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 focus:border-b-4 appearance-none transition-[border-color,border-width] duration-300 cursor-pointer"
      />
      <input
        ref={pickerRef}
        type={type}
        value={value}
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => onChange(event.target.value)}
        className="absolute opacity-0 w-0 h-0 pointer-events-none"
        style={{ colorScheme: "light dark" }}
      />
      <button
        type="button"
        onClick={openPicker}
        className="absolute right-0 bottom-1.5 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        aria-label={`Open ${label.toLowerCase()} calendar`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </button>
    </div>
  );
}
