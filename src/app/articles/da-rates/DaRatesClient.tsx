"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import KeyboardArrowLeftRoundedIcon from "@mui/icons-material/KeyboardArrowLeftRounded";
import KeyboardArrowRightRoundedIcon from "@mui/icons-material/KeyboardArrowRightRounded";
import {
  Box,
  Button,
  Divider,
  IconButton,
  InputAdornment,
  MenuItem,
  Popover,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { DaRateOrder } from "@/lib/da-rates";

type DaRatesClientProps = {
  sixthOrders: DaRateOrder[];
  seventhOrders: DaRateOrder[];
  defaultMonth: string;
};

type Commission = "sixth" | "seventh";

const MONTH_OPTIONS = [
  { value: "01", label: "Jan" },
  { value: "02", label: "Feb" },
  { value: "03", label: "Mar" },
  { value: "04", label: "Apr" },
  { value: "05", label: "May" },
  { value: "06", label: "Jun" },
  { value: "07", label: "Jul" },
  { value: "08", label: "Aug" },
  { value: "09", label: "Sep" },
  { value: "10", label: "Oct" },
  { value: "11", label: "Nov" },
  { value: "12", label: "Dec" },
] as const;

const MONTH_TITLE = {
  "01": "Jan",
  "02": "Feb",
  "03": "Mar",
  "04": "Apr",
  "05": "May",
  "06": "Jun",
  "07": "Jul",
  "08": "Aug",
  "09": "Sep",
  "10": "Oct",
  "11": "Nov",
  "12": "Dec",
} as const;

function parseMonthInput(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (Number.isNaN(year) || Number.isNaN(month)) return null;
  return new Date(Date.UTC(year, month - 1, 1));
}

function splitMonthInput(value: string): { month: string; year: string } {
  const match = value.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    const now = new Date();
    return {
      year: String(now.getUTCFullYear()),
      month: String(now.getUTCMonth() + 1).padStart(2, "0"),
    };
  }

  return {
    year: match[1],
    month: match[2],
  };
}

function displayDate(value: string): string {
  return value || "Not mentioned";
}

function formatIncrease(value: number | null): string {
  if (value === null) return "Initial entry";
  if (value === 0) return "No rate change";
  return value > 0 ? `+${value}%` : `${value}%`;
}

function groupByYear(orders: DaRateOrder[]): Array<{ year: string; items: DaRateOrder[] }> {
  const groups = new Map<string, DaRateOrder[]>();

  for (const order of orders) {
    const year = String(order.year);
    if (!groups.has(year)) {
      groups.set(year, []);
    }
    groups.get(year)!.push(order);
  }

  return Array.from(groups.entries())
    .sort(([left], [right]) => Number(right) - Number(left))
    .map(([year, items]) => ({
      year,
      items: items.slice().sort((left, right) => (
        right.effectiveFrom.localeCompare(left.effectiveFrom) || right.orderDate.localeCompare(left.orderDate)
      )),
    }));
}

export default function DaRatesClient({ sixthOrders, seventhOrders, defaultMonth }: DaRatesClientProps) {
  const [commission, setCommission] = useState<Commission>("seventh");
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [showYearPicker, setShowYearPicker] = useState(false);
  const initialParts = useMemo(() => splitMonthInput(defaultMonth), [defaultMonth]);

  const selectedParts = useMemo(() => splitMonthInput(selectedMonth), [selectedMonth]);
  const orders = commission === "sixth" ? sixthOrders : seventhOrders;
  const commissionLabel = commission === "sixth" ? "Sixth Pay Commission" : "Seventh Pay Commission";
  const workbookHref = commission === "sixth" ? "/files/data/da-rates/da-rates-sixth.xlsx" : "/files/data/da-rates/da-rates-seventh.xlsx";

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const order of orders) {
      years.add(order.effectiveFrom.slice(0, 4));
    }
    return Array.from(years).sort((left, right) => Number(left) - Number(right));
  }, [orders]);

  const selectedYear = selectedParts.year || initialParts.year;
  const selectedMonthPart = selectedParts.month || initialParts.month;
  const minYear = availableYears.length > 0 ? Number(availableYears[0]) : Number(selectedYear);
  const maxYear = availableYears.length > 0 ? Number(availableYears[availableYears.length - 1]) : Number(selectedYear);
  const open = Boolean(anchorEl);

  const activeOrder = useMemo(() => {
    const selectedDate = parseMonthInput(selectedMonth);
    if (!selectedDate || orders.length === 0) return null;

    let current = orders[0];
    for (const order of orders) {
      const effectiveDate = new Date(`${order.effectiveFrom}T00:00:00Z`);
      if (effectiveDate <= selectedDate) {
        current = order;
      } else {
        break;
      }
    }

    return current;
  }, [orders, selectedMonth]);

  const setMonthAndYear = (nextMonth: string, nextYear: string) => {
    setSelectedMonth(`${nextYear}-${nextMonth}`);
  };

  const changeYear = (delta: number) => {
    const nextYear = Math.min(maxYear, Math.max(minYear, Number(selectedYear) + delta));
    setSelectedMonth(`${String(nextYear)}-${selectedMonthPart}`);
  };

  const handleYearSelect = useCallback((year: string) => {
    setSelectedMonth(`${year}-${selectedMonthPart}`);
    setShowYearPicker(false);
  }, [selectedMonthPart]);

  const handlePopoverClose = useCallback(() => {
    setAnchorEl(null);
    setShowYearPicker(false);
  }, []);

  // Close the popover when the user scrolls
  useEffect(() => {
    if (!open) return;
    const onScroll = () => handlePopoverClose();
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [open, handlePopoverClose]);

  const groupedOrders = useMemo(() => groupByYear(orders), [orders]);

  const currentRate = activeOrder ? `${activeOrder.rate}%` : "--";
  const selectedMonthLabel = `${MONTH_TITLE[selectedMonthPart as keyof typeof MONTH_TITLE]} / ${selectedYear}`;

  return (
    <div className="not-prose space-y-2 sm:space-y-3">
      <section className="overflow-hidden rounded-3xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-cyan-50 shadow-xl dark:border-sky-900/80 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="grid gap-2 p-3 sm:p-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-[0.35em] text-sky-700 dark:text-sky-300">{commissionLabel} DA Rates</p>
            <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-50 sm:text-2xl">
              Current {commissionLabel} DA rate by month
            </h1>
            <p className="max-w-none text-xs leading-5 text-slate-700 dark:text-slate-300 sm:text-sm">
              Pick any month to see the active DA order, the rate in force, the GPF up-to date for arrears, and the cash payable date. The order list below includes view and download links for every DA notification in the workbook.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-700/80 dark:bg-slate-900/60">
            <div className="min-w-[13rem] flex-1">
              <label className="mb-0.5 block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor="da-commission-select">
                Select pay commission
              </label>
              <TextField
                id="da-commission-select"
                select
                value={commission}
                onChange={(event) => setCommission(event.target.value as Commission)}
                fullWidth
                variant="outlined"
                size="small"
                slotProps={{
                  select: {
                    MenuProps: {
                      disableScrollLock: true,
                      sx: {
                        "& .MuiPaper-root": {
                          bgcolor: "#ffffff",
                          borderRadius: "12px",
                          border: "1px solid rgba(148, 163, 184, 0.35)",
                          "& .MuiMenuItem-root": {
                            borderRadius: "8px",
                            mx: 0.5,
                            my: 0.5,
                            color: "#1f2937",
                            fontSize: "0.875rem",
                            "&:hover": { bgcolor: "#e5e7eb" },
                            "&.Mui-selected": {
                              bgcolor: "#dbeafe",
                              color: "#1e40af",
                              "&:hover": { bgcolor: "#bfdbfe" },
                            },
                          },
                        },
                        "@media (prefers-color-scheme: dark)": {
                          "& .MuiPaper-root": {
                            bgcolor: "#1f2937",
                            borderColor: "rgba(255,255,255,0.1)",
                            "& .MuiMenuItem-root": {
                              color: "#ffffff",
                              "&:hover": { bgcolor: "#374151" },
                              "&.Mui-selected": {
                                bgcolor: "#2563eb",
                                color: "#ffffff",
                                "&:hover": { bgcolor: "#1e3a8a" },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: "14px",
                    backgroundColor: "transparent",
                    fontWeight: 500,
                    color: "#1f2937",
                    "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
                    "&:hover fieldset": { borderColor: "#3b82f6" },
                    "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
                  },
                  "& .MuiSelect-select": { color: "#1f2937" },
                  "& .MuiSelect-icon": { color: "#475569" },
                  "@media (prefers-color-scheme: dark)": {
                    "& .MuiOutlinedInput-root": { color: "#f8fafc" },
                    "& .MuiSelect-select": { color: "#f8fafc" },
                    "& .MuiSelect-icon": { color: "#bae6fd" },
                  },
                }}
              >
                <MenuItem value="sixth">Sixth Pay Commission</MenuItem>
                <MenuItem value="seventh">Seventh Pay Commission</MenuItem>
              </TextField>
            </div>
            <div className="min-w-[11rem] flex-1">
              <label className="mb-0.5 block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor="da-month-select">
                Select month
              </label>
              <TextField
                id="da-month-select"
                value={selectedMonthLabel}
                onClick={(event) => setAnchorEl(event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setAnchorEl(event.currentTarget as HTMLElement);
                  }
                }}
                fullWidth
                variant="outlined"
                size="small"
                slotProps={{
                  input: {
                    readOnly: true,
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.5 }}>
                        <CalendarMonthRoundedIcon sx={{ color: "#475569", "@media (prefers-color-scheme: dark)": { color: "#bae6fd" } }} fontSize="small" />
                      </InputAdornment>
                    ),
                  },
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: "14px",
                    backgroundColor: "transparent",
                    fontWeight: 500,
                    color: "#1f2937",
                    paddingLeft: 0.5,
                    "& fieldset": { borderColor: "rgba(148, 163, 184, 0.6)" },
                    "&:hover fieldset": { borderColor: "#3b82f6" },
                    "&.Mui-focused fieldset": { borderColor: "#2563eb", borderWidth: 2 },
                  },
                  "& .MuiInputBase-input": { color: "#1f2937" },
                  "& .MuiInputAdornment-root": { color: "#475569" },
                  "@media (prefers-color-scheme: dark)": {
                    "& .MuiOutlinedInput-root": { color: "#f8fafc" },
                    "& .MuiInputBase-input": { color: "#f8fafc" },
                    "& .MuiInputAdornment-root": { color: "#bae6fd" },
                  },
                }}
              />
            </div>
            <a
              href={workbookHref}
              download
              className="inline-flex h-10 items-center px-1 text-xs font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900 dark:text-sky-300 dark:hover:text-sky-200"
            >
              Download Excel sheet
            </a>
            <p className="basis-full text-[11px] leading-4 text-slate-500 dark:text-slate-400">
              Default month is the current system month. The active order is selected from the effective date range.
            </p>
          </div>
        </div>
      </section>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handlePopoverClose}
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1.5,
              borderRadius: 4,
              border: "1px solid",
              borderColor: "rgba(14, 165, 233, 0.18)",
              bgcolor: "#ffffff",
              boxShadow: "0 24px 80px rgba(15, 23, 42, 0.22)",
              overflow: "hidden",
              width: 340,
              maxWidth: "calc(100vw - 24px)",
              "@media (prefers-color-scheme: dark)": {
                bgcolor: "#111827",
                borderColor: "rgba(148, 163, 184, 0.35)",
              },
            },
          },
        }}
      >
        <Box
          sx={{
            p: 1.5,
            background: "linear-gradient(135deg, #f0f9ff 0%, #ecfeff 100%)",
            color: "#0f172a",
            "@media (prefers-color-scheme: dark)": {
              background: "linear-gradient(135deg, #111827 0%, #172554 100%)",
              color: "#f8fafc",
            },
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <IconButton
              onClick={() => changeYear(-1)}
              disabled={Number(selectedYear) <= minYear}
              size="small"
              sx={{
                border: "1px solid rgba(125, 211, 252, 0.7)",
                bgcolor: "#ffffff",
                color: "#0f172a",
                "@media (prefers-color-scheme: dark)": {
                  bgcolor: "#1f2937",
                  color: "#f8fafc",
                  borderColor: "rgba(148, 163, 184, 0.6)",
                },
              }}
            >
              <KeyboardArrowLeftRoundedIcon fontSize="small" />
            </IconButton>

            <Box
              sx={{ textAlign: "center", cursor: "pointer" }}
              onClick={() => setShowYearPicker((prev) => !prev)}
            >
              <Typography variant="overline" sx={{ display: "block", lineHeight: 1.1, color: "#0284c7", fontWeight: 800, letterSpacing: "0.28em", "@media (prefers-color-scheme: dark)": { color: "#7dd3fc" } }}>
                {showYearPicker ? "Select Year" : "Month / Year"}
              </Typography>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 900,
                  color: "#0f172a",
                  textDecoration: "underline dotted rgba(14, 165, 233, 0.4)",
                  textUnderlineOffset: 4,
                  "@media (prefers-color-scheme: dark)": { color: "#f8fafc" },
                }}
              >
                {showYearPicker ? selectedYear : selectedMonthLabel}
              </Typography>
            </Box>

            <IconButton
              onClick={() => changeYear(1)}
              disabled={Number(selectedYear) >= maxYear}
              size="small"
              sx={{
                border: "1px solid rgba(125, 211, 252, 0.7)",
                bgcolor: "#ffffff",
                color: "#0f172a",
                "@media (prefers-color-scheme: dark)": {
                  bgcolor: "#1f2937",
                  color: "#f8fafc",
                  borderColor: "rgba(148, 163, 184, 0.6)",
                },
              }}
            >
              <KeyboardArrowRightRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>

          <Divider sx={{ my: 1.25, borderColor: "rgba(14, 116, 144, 0.2)", "@media (prefers-color-scheme: dark)": { borderColor: "rgba(148, 163, 184, 0.3)" } }} />

          {showYearPicker ? (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 0.75,
              }}
            >
              {availableYears.map((year) => {
                const active = year === selectedYear;
                return (
                  <Button
                    key={year}
                    onClick={() => handleYearSelect(year)}
                    variant={active ? "contained" : "outlined"}
                    disableElevation
                    sx={{
                      borderRadius: 3,
                      py: 0.75,
                      fontWeight: 800,
                      borderColor: active ? "#0284c7" : "rgba(125, 211, 252, 0.7)",
                      bgcolor: active ? "#0284c7" : "#ffffff",
                      color: active ? "white" : "#0f172a",
                      "@media (prefers-color-scheme: dark)": {
                        borderColor: active ? "#2563eb" : "rgba(148, 163, 184, 0.6)",
                        bgcolor: active ? "#2563eb" : "#1f2937",
                        color: "#f8fafc",
                        "&:hover": {
                          bgcolor: active ? "#1e3a8a" : "#374151",
                          borderColor: "#60a5fa",
                        },
                      },
                      "&:hover": {
                        bgcolor: active ? "#0369a1" : "rgba(224, 242, 254, 0.8)",
                        borderColor: "#38bdf8",
                      },
                    }}
                  >
                    {year}
                  </Button>
                );
              })}
            </Box>
          ) : (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 0.75,
              }}
            >
              {MONTH_OPTIONS.map((month) => {
                const active = month.value === selectedMonthPart;
                return (
                  <Button
                    key={month.value}
                    onClick={() => {
                      setMonthAndYear(month.value, selectedYear);
                      setAnchorEl(null);
                    }}
                    variant={active ? "contained" : "outlined"}
                    disableElevation
                    sx={{
                      borderRadius: 3,
                      py: 0.75,
                      fontWeight: 800,
                      borderColor: active ? "#0284c7" : "rgba(125, 211, 252, 0.7)",
                      bgcolor: active ? "#0284c7" : "#ffffff",
                      color: active ? "white" : "#0f172a",
                      "@media (prefers-color-scheme: dark)": {
                        borderColor: active ? "#2563eb" : "rgba(148, 163, 184, 0.6)",
                        bgcolor: active ? "#2563eb" : "#1f2937",
                        color: "#f8fafc",
                        "&:hover": {
                          bgcolor: active ? "#1e3a8a" : "#374151",
                          borderColor: "#60a5fa",
                        },
                      },
                      "&:hover": {
                        bgcolor: active ? "#0369a1" : "rgba(224, 242, 254, 0.8)",
                        borderColor: "#38bdf8",
                      },
                    }}
                  >
                    {month.label}
                  </Button>
                );
              })}
            </Box>
          )}
        </Box>
      </Popover>

      <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-2 shadow-sm dark:border-sky-900 dark:bg-sky-950/40">
          <p className="text-sm font-semibold text-sky-700 dark:text-sky-300">Current DA Rate</p>
          <p className="mt-0.5 text-xl font-black text-slate-900 dark:text-slate-50">{currentRate}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">For the selected month {selectedMonth}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-2 shadow-sm dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Effective From</p>
          <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-50">{displayDate(activeOrder?.effectiveFrom || "")}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">After this date the active rate changes (Cash Payable from this date for Contributory Pension Scheme)</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-2 shadow-sm dark:border-amber-900 dark:bg-amber-950/40">
          <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">GPF Up To</p>
          <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-50">{displayDate(activeOrder?.gpfUpTo || "")}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">DA Arrear credited to GPF (For NON Contributory Pension Scheme)</p>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-2 shadow-sm dark:border-rose-900 dark:bg-rose-950/40">
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">Cash Payable From</p>
          <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-50">{displayDate(activeOrder?.cashPayableOn || "")}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">DA Rate becomes cash payable on this date (For NON Contributory Pension Scheme)</p>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-2 shadow-sm dark:border-violet-900 dark:bg-violet-950/40 sm:col-span-2 xl:col-span-1">
          <p className="text-sm font-semibold text-violet-700 dark:text-violet-300">Change from previous</p>
          <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-50">{activeOrder ? formatIncrease(activeOrder.increase) : "--"}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Compared with the previous order in the sheet</p>
        </div>
      </section>

      {activeOrder ? (
        <section className="rounded-3xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-800 dark:bg-slate-950/70 sm:p-4">
          <div className="flex flex-col gap-1 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-0">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Selected month result</p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">{activeOrder.rate}% DA in force</h2>
              <p className="max-w-4xl text-sm leading-5 text-slate-600 dark:text-slate-300">{activeOrder.summary}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={activeOrder.sourceHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-3 py-1 text-sm font-semibold text-white transition hover:bg-sky-700"
              >
                View PDF
              </a>
              <a
                href={activeOrder.sourceHref}
                download
                className="inline-flex items-center justify-center rounded-xl border border-sky-600 px-3 py-1 text-sm font-semibold text-sky-700 transition hover:bg-sky-50 dark:border-sky-400 dark:text-sky-300 dark:hover:bg-sky-950/50"
              >
                Download PDF
              </a>
            </div>
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-black text-slate-900 dark:text-slate-50">All {commissionLabel} DA Orders</h2>
          <p className="text-sm leading-5 text-slate-600 dark:text-slate-300">
            Each card below shows the DA increase order summary with view/download links to the original PDF.
          </p>
        </div>

        {groupedOrders.map((group) => (
          <section key={group.year} className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-50/80 shadow-sm dark:border-slate-800 dark:bg-slate-950/50">
            <div className="border-b border-slate-200 bg-gradient-to-r from-sky-100 to-cyan-100 px-3 py-2 dark:border-slate-800 dark:from-sky-950/80 dark:to-cyan-950/60 sm:px-4">
              <h3 className="text-base font-bold text-sky-900 dark:text-sky-200">{group.year}</h3>
            </div>
            <div className="grid gap-2 p-2 sm:p-3 lg:grid-cols-2">
              {group.items.map((order) => (
                <article key={`${order.sourcePdf}-${order.effectiveFrom}`} className="rounded-2xl border border-white bg-white p-2 shadow-sm ring-1 ring-slate-200/60 dark:border-slate-800 dark:bg-slate-950 dark:ring-slate-700/60">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.28em] text-slate-500 dark:text-slate-400">{order.orderDate}</p>
                      <h4 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-50">{order.rate}% effective from {order.effectiveFrom}</h4>
                    </div>
                    <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-200">
                      {formatIncrease(order.increase)}
                    </span>
                  </div>

                  <p className="mt-1 text-sm leading-5 text-slate-600 dark:text-slate-300">{order.summary}</p>

                  <dl className="mt-2 grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
                    <div className="rounded-xl bg-slate-50 p-1.5 dark:bg-slate-900/80">
                      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">Effective To</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">{displayDate(order.effectiveTo)}</dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-1.5 dark:bg-slate-900/80">
                      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">GPF UpTo</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">{displayDate(order.gpfUpTo)}</dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-1.5 dark:bg-slate-900/80">
                      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">Cash Payable</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">{displayDate(order.cashPayableOn)}</dd>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-1.5 dark:bg-slate-900/80">
                      <dt className="text-xs font-semibold text-slate-500 dark:text-slate-400">Source</dt>
                      <dd className="mt-0.5 break-all font-semibold text-slate-900 dark:text-slate-100">{order.sourcePdf}</dd>
                    </div>
                  </dl>

                  <div className="mt-2 flex flex-wrap gap-1">
                    <a
                      href={order.sourceHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-3 py-1 text-sm font-semibold text-white transition hover:bg-sky-700"
                    >
                      View PDF
                    </a>
                    <a
                      href={order.sourceHref}
                      download
                      className="inline-flex items-center justify-center rounded-xl border border-sky-600 px-3 py-1 text-sm font-semibold text-sky-700 transition hover:bg-sky-50 dark:border-sky-400 dark:text-sky-300 dark:hover:bg-sky-950/50"
                    >
                      Download PDF
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </section>
    </div>
  );
}
