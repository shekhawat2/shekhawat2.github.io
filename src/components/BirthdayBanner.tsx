"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildRsacsWorkerApiUrl } from "@/lib/rsacs-client";
import KeyboardArrowLeftRoundedIcon from "@mui/icons-material/KeyboardArrowLeftRounded";
import KeyboardArrowRightRoundedIcon from "@mui/icons-material/KeyboardArrowRightRounded";
import { AnimatePresence, motion } from "framer-motion";
import {
  Box,
  Button,
  Divider,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";

type Birthday = {
  name: string;
  dob?: string;
  post?: string;
  presentPosting?: string;
  linkno?: string;
  mobile?: string;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstDateKey(now = Date.now()): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function getMsUntilNextIstMidnight(now = Date.now()): number {
  const istNow = new Date(now + IST_OFFSET_MS);
  const nextMidnightUtcMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + 1,
    0,
    0,
    0,
    0
  ) - IST_OFFSET_MS;
  return Math.max(0, nextMidnightUtcMs - now);
}

async function fetchWorkerBirthdays(dateKey: string, signal?: AbortSignal): Promise<Birthday[]> {
  const response = await fetch(
    buildRsacsWorkerApiUrl("/api/rsacs/birthdays", new URLSearchParams({ date: dateKey })),
    {
      cache: "no-store",
      signal,
      headers: { Accept: "application/json" },
    }
  );

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as { birthdays?: Birthday[] };
  return Array.isArray(data.birthdays) ? data.birthdays : [];
}

const MONTH_TITLE = {
  "01": "Jan", "02": "Feb", "03": "Mar", "04": "Apr",
  "05": "May", "06": "Jun", "07": "Jul", "08": "Aug",
  "09": "Sep", "10": "Oct", "11": "Nov", "12": "Dec",
} as const;

const DAYS_OF_WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getMonthDayGrid(year: number, monthIndex: number): (number | null)[][] {
  const firstDayOfWeek = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const totalDays = daysInMonth(year, monthIndex + 1);
  const weeks: (number | null)[][] = [];
  let currentWeek: (number | null)[] = [];

  for (let d = 0; d < firstDayOfWeek; d++) {
    currentWeek.push(null);
  }

  for (let day = 1; day <= totalDays; day++) {
    currentWeek.push(day);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push(null);
    }
    weeks.push(currentWeek);
  }

  return weeks;
}

export default function BirthdayBanner() {
  const [birthdays, setBirthdays] = useState<Birthday[] | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const singleRef = useRef<HTMLDivElement | null>(null);

  // Calendar popup state
  const [open, setOpen] = useState(false);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [bannerRect, setBannerRect] = useState<DOMRect | null>(null);
  const now = new Date(Date.now() + IST_OFFSET_MS);
  const [calendarYear, setCalendarYear] = useState(now.getUTCFullYear());
  const [calendarMonth, setCalendarMonth] = useState(now.getUTCMonth()); // 0-based
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedBirthdays, setSelectedBirthdays] = useState<Birthday[] | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);

  const text = useMemo(
    () => (birthdays && birthdays.length > 0 ? birthdays.map((b) => `${b.name}${b.post ? ` (${b.post})` : ""}`).join("  •  ") : ""),
    [birthdays]
  );

  // Pause for a few seconds before scrolling starts
  const initialDelaySeconds = 4;

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const loadBirthdays = async () => {
      const dateKey = getIstDateKey();
      const nextBirthdays = await fetchWorkerBirthdays(dateKey);
      if (!cancelled) {
        setBirthdays(nextBirthdays);
      }
    };

    void loadBirthdays();

    const scheduleMidnightRefresh = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      timeoutId = setTimeout(() => {
        void loadBirthdays();
        scheduleMidnightRefresh();
      }, getMsUntilNextIstMidnight());
    };

    scheduleMidnightRefresh();

    return () => {
      cancelled = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

  // Compute and apply a seamless marquee animation using the measured width
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const single = singleRef.current;
    const container = containerRef.current;
    if (!scroller || !single || !container) return;

    // Reset animation
    scroller.style.animation = "none";

    const singleWidth = single.offsetWidth;
    const containerWidth = container.offsetWidth;

    if (singleWidth <= containerWidth) {
      // Content fits: no animation
      scroller.style.setProperty("--marquee-distance", "0px");
      scroller.style.animation = "none";
      scroller.style.transform = "translateX(0)";
      return;
    }

    // Fixed speed — move at exactly 90 pixels per second regardless of text length
    const duration = Math.max(3, Math.ceil(singleWidth / 90));

    scroller.style.setProperty("--marquee-distance", `${singleWidth}px`);
    scroller.style.animation = `marquee ${duration}s linear ${initialDelaySeconds}s infinite`;

    return () => {
      scroller.style.animation = "none";
    };
  }, [text]);

  const handleBannerClick = useCallback(() => {
    setBannerRect(bannerRef.current?.getBoundingClientRect() ?? null);
    setOpen(true);
    // Reset to today's month/year and preload today's birthdays
    const istNow = new Date(Date.now() + IST_OFFSET_MS);
    setCalendarYear(istNow.getUTCFullYear());
    setCalendarMonth(istNow.getUTCMonth());
    const todayKey = getIstDateKey();
    setSelectedDateKey(todayKey);
    setCalendarLoading(true);
    fetchWorkerBirthdays(todayKey).then((results) => {
      setSelectedBirthdays(results);
      setCalendarLoading(false);
    });
  }, []);

  const handlePopoverClose = useCallback(() => {
    setOpen(false);
    setSelectedDateKey(null);
    setSelectedBirthdays(null);
    setCalendarLoading(false);
  }, []);

  const handlePrevMonth = useCallback(() => {
    if (calendarMonth === 0) {
      setCalendarYear((y) => y - 1);
      setCalendarMonth(11);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  }, [calendarMonth]);

  const handleNextMonth = useCallback(() => {
    if (calendarMonth === 11) {
      setCalendarYear((y) => y + 1);
      setCalendarMonth(0);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  }, [calendarMonth]);

  const handleDaySelect = useCallback(async (day: number) => {
    const monthStr = String(calendarMonth + 1).padStart(2, "0");
    const dayStr = String(day).padStart(2, "0");
    const dateKey = `${calendarYear}-${monthStr}-${dayStr}`;
    setSelectedDateKey(dateKey);
    setCalendarLoading(true);
    const results = await fetchWorkerBirthdays(dateKey);
    setSelectedBirthdays(results);
    setCalendarLoading(false);
  }, [calendarYear, calendarMonth]);

  const monthLabel = `${MONTH_TITLE[String(calendarMonth + 1).padStart(2, "0") as keyof typeof MONTH_TITLE]} ${calendarYear}`;
  const dayGrid = useMemo(() => getMonthDayGrid(calendarYear, calendarMonth), [calendarYear, calendarMonth]);


  // If no birthdays, render nothing
  if (birthdays === null || birthdays.length === 0) return null;

  return (
    <>
      <div className="w-full py-2" ref={bannerRef}>
        <div className="max-w-7xl mx-auto px-3">
          <button
            type="button"
            onClick={handleBannerClick}
            className="w-full text-left cursor-pointer rounded-md border px-3 py-2 bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 transition-colors"
          >
            <div
              className="relative overflow-hidden"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <div ref={containerRef} className="w-full" style={{ overflow: "hidden" }}>
                <div
                  ref={scrollerRef}
                  className="inline-flex items-center"
                  style={{ display: "inline-flex", whiteSpace: "nowrap", animationFillMode: "forwards" }}
                >
                  <div ref={singleRef} className="text-sm" style={{ paddingRight: "2rem", display: "inline-block" }}>
                    <strong className="font-semibold mr-2 text-amber-900 dark:text-amber-200">Birthdays Today:</strong>
                    <span className="font-medium text-amber-900 dark:text-amber-200">{text}</span>
                  </div>
                  <div className="text-sm" style={{ paddingRight: "2rem", display: "inline-block" }}>
                    <strong className="font-semibold mr-2 text-amber-900 dark:text-amber-200">Birthdays Today:</strong>
                    <span className="font-medium text-amber-900 dark:text-amber-200">{text}</span>
                  </div>
                </div>
              </div>

              <style>{`
                @keyframes marquee {
                  from { transform: translateX(0); }
                  to { transform: translateX(calc(-1 * var(--marquee-distance))); }
                }
                @media (prefers-reduced-motion: reduce) {
                  .inline-flex { animation: none !important; }
                }
              `}</style>
            </div>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && bannerRect && (
          <motion.div
            ref={popoverRef}
            initial={{ opacity: 0, scaleY: 0.7, y: -30, transformOrigin: "top" }}
            animate={{ opacity: 1, scaleY: 1, y: 0, transformOrigin: "top" }}
            exit={{ opacity: 0, scaleY: 0.7, y: -30, transformOrigin: "top" }}
            transition={{ type: "spring", damping: 24, stiffness: 300, mass: 0.5 }}
            className="fixed z-50"
            style={{
              left: bannerRect.left + 12,
              top: bannerRect.bottom + 8,
              width: Math.min(380, bannerRect.width - 24),
              maxWidth: "calc(100vw - 24px)",
            }}
          >
            {/* Backdrop click to close */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={handlePopoverClose}
              className="fixed inset-0 z-40"
            />

            <Box
              sx={{
                position: "relative",
                zIndex: 50,
                borderRadius: 4,
                border: "1px solid",
                borderColor: "rgba(217, 119, 6, 0.18)",
                boxShadow: "0 24px 80px rgba(15, 23, 42, 0.22)",
                overflow: "hidden",
                p: 2.5,
                background: "linear-gradient(135deg, rgba(255,251,235,1) 0%, rgba(254,243,199,1) 100%)",
              }}
            >
              {/* Calendar Header */}
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
                <IconButton
                  onClick={handlePrevMonth}
                  size="small"
                  sx={{ border: "1px solid rgba(217, 119, 6, 0.5)", bgcolor: "white" }}
                >
                  <KeyboardArrowLeftRoundedIcon fontSize="small" />
                </IconButton>

                <Typography
                  variant="h6"
                  sx={{
                    fontWeight: 900,
                    color: "#0f172a",
                    textDecoration: "underline dotted rgba(217, 119, 6, 0.4)",
                    textUnderlineOffset: 4,
                  }}
                >
                  {monthLabel}
                </Typography>

                <IconButton
                  onClick={handleNextMonth}
                  size="small"
                  sx={{ border: "1px solid rgba(217, 119, 6, 0.5)", bgcolor: "white" }}
                >
                  <KeyboardArrowRightRoundedIcon fontSize="small" />
                </IconButton>
              </Stack>

              <Divider sx={{ mb: 1.5 }} />

              {/* Day-of-week header */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: 0.5,
                  mb: 0.5,
                }}
              >
                {DAYS_OF_WEEK.map((dow) => (
                  <Typography
                    key={dow}
                    variant="caption"
                    sx={{
                      textAlign: "center",
                      fontWeight: 700,
                      color: "#92400e",
                      fontSize: "0.7rem",
                      py: 0.5,
                    }}
                  >
                    {dow}
                  </Typography>
                ))}
              </Box>

              {/* Day grid */}
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: 0.5,
                }}
              >
                {dayGrid.flat().map((day, idx) => {
                  if (day === null) {
                    return <Box key={`empty-${idx}`} sx={{ aspectRatio: "1" }} />;
                  }
                  const dateKey = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const isSelected = dateKey === selectedDateKey;
                  const isToday = dateKey === getIstDateKey();

                  return (
                    <Button
                      key={dateKey}
                      onClick={() => handleDaySelect(day)}
                      disableElevation
                      sx={{
                        minWidth: 0,
                        borderRadius: 2,
                        aspectRatio: "1",
                        fontWeight: isSelected ? 800 : 600,
                        fontSize: "0.8rem",
                        p: 0,
                        border: isToday ? "2px solid #d97706" : "2px solid transparent",
                        bgcolor: isSelected ? "#d97706" : "transparent",
                        color: isSelected ? "white" : isToday ? "#d97706" : "#0f172a",
                        "&:hover": {
                          bgcolor: isSelected ? "#b45309" : "rgba(217, 119, 6, 0.1)",
                        },
                      }}
                    >
                      {day}
                    </Button>
                  );
                })}
              </Box>

              {/* Selected date birthdays */}
              {selectedDateKey && (
                <Box sx={{ mt: 2 }}>
                  <Divider sx={{ mb: 1.5 }} />
                  <Typography
                    variant="subtitle2"
                    sx={{
                      fontWeight: 800,
                      color: "#78350f",
                      mb: 1,
                    }}
                  >
                    Birthdays on {selectedDateKey}
                  </Typography>

                  {calendarLoading ? (
                    <Typography variant="body2" sx={{ color: "#92400e", fontStyle: "italic" }}>
                      Loading...
                    </Typography>
                  ) : selectedBirthdays && selectedBirthdays.length > 0 ? (
                    <Box sx={{ maxHeight: 200, overflowY: "auto" }}>
                      {selectedBirthdays.map((b, i) => (
                        <Box
                          key={`${b.name}-${i}`}
                          sx={{
                            py: 0.8,
                            px: 1,
                            borderRadius: 2,
                            bgcolor: i % 2 === 0 ? "rgba(255,255,255,0.6)" : "transparent",
                          }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 700, color: "#0f172a" }}>
                            {b.name}
                          </Typography>
                          {b.post && (
                            <Typography variant="caption" sx={{ color: "#78350f" }}>
                              {b.post}
                            </Typography>
                          )}
                          {b.presentPosting && (
                            <Typography variant="caption" sx={{ color: "#78716c", display: "block" }}>
                              {b.presentPosting}
                            </Typography>
                          )}
                        </Box>
                      ))}
                    </Box>
                  ) : (
                    <Typography variant="body2" sx={{ color: "#92400e", fontStyle: "italic" }}>
                      No birthdays found on this date.
                    </Typography>
                  )}
                </Box>
              )}
            </Box>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}