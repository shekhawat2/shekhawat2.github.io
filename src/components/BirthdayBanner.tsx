"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildRsacsWorkerApiUrl } from "@/lib/rsacs-client";
import { AnimatePresence, motion } from "framer-motion";
import KeyboardArrowLeftRoundedIcon from "@mui/icons-material/KeyboardArrowLeftRounded";
import KeyboardArrowRightRoundedIcon from "@mui/icons-material/KeyboardArrowRightRounded";
import {
  Box,
  Button,
  Divider,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";

type Birthday = { name: string; dob?: string; post?: string; presentPosting?: string; linkno?: string; mobile?: string };

const IST = 5.5 * 60 * 60 * 1000;
const istDateKey = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);
const msToMidnight = (t = Date.now()) => {
  const n = new Date(t + IST);
  return Math.max(0, Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1) - IST - t);
};

async function fetchBirthdays(date: string, signal?: AbortSignal): Promise<Birthday[]> {
  try {
    const r = await fetch(buildRsacsWorkerApiUrl("/api/rsacs/birthdays", new URLSearchParams({ date })), {
      cache: "no-store", signal, headers: { Accept: "application/json" },
    });
    if (!r.ok) return [];
    const d = (await r.json()) as { birthdays?: Birthday[] };
    return Array.isArray(d.birthdays) ? d.birthdays : [];
  } catch { return []; }
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"] as const;
const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

const monthGrid = (y: number, m: number) => {
  const start = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const weeks: (number|null)[][] = [[]];
  for (let i = 0; i < start; i++) weeks[0].push(null);
  for (let d = 1; d <= days; d++) {
    if (weeks[weeks.length-1].length === 7) weeks.push([]);
    weeks[weeks.length-1].push(d);
  }
  while (weeks[weeks.length-1].length < 7) weeks[weeks.length-1].push(null);
  return weeks;
};

export default function BirthdayBanner() {
  const [bdays, setBdays] = useState<Birthday[] | null>(null);
  const [open, setOpen] = useState(false);
  const bannerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const [bx, setBx] = useState({ left: 12, w: 380 });
  // Banner's viewport Y at open time, so the popover grows from there
  const [fromY, setFromY] = useState(0);

  const [cy, setCy] = useState(new Date(Date.now() + IST).getUTCFullYear());
  const [cm, setCm] = useState(new Date(Date.now() + IST).getUTCMonth());
  const [sel, setSel] = useState<string | null>(null);
  const [selB, setSelB] = useState<Birthday[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [shift, setShift] = useState(0);
  // Preloaded calendar state (today) so opening is instant
  const [preCy, setPreCy] = useState(new Date(Date.now() + IST).getUTCFullYear());
  const [preCm, setPreCm] = useState(new Date(Date.now() + IST).getUTCMonth());
  const [preSel, setPreSel] = useState<string | null>(null);
  const [preSelB, setPreSelB] = useState<Birthday[] | null>(null);

  const text = useMemo(
    () => bdays?.length ? bdays.map(b => `${b.name}${b.post ? ` (${b.post})` : ""}`).join("  •  ") : "",
    [bdays]
  );

  // Load today's birthdays + preload calendar state once + midnight refresh
  useEffect(() => {
    let id: ReturnType<typeof setTimeout> | null = null;
    let cancel = false;
    const load = async () => {
      const d = await fetchBirthdays(istDateKey());
      if (cancel) return;
      setBdays(d);
      // Preload calendar with today's data
      const n = new Date(Date.now() + IST);
      setPreCy(n.getUTCFullYear());
      setPreCm(n.getUTCMonth());
      const tk = istDateKey();
      setPreSel(tk);
      const td = await fetchBirthdays(tk);
      if (!cancel) setPreSelB(td);
    };
    load();
    const schedule = () => {
      id = setTimeout(() => { load(); schedule(); }, msToMidnight());
    };
    schedule();
    return () => { cancel = true; if (id) clearTimeout(id); };
  }, []);

  // Marquee animation
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const singleRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const single = singleRef.current;
    if (!scroller || !single) return;
    scroller.style.animation = "none";
    const w = single.offsetWidth, c = scroller.parentElement?.offsetWidth ?? 0;
    if (w <= c) { scroller.style.transform = "translateX(0)"; return; }
    scroller.style.setProperty("--md", `${w}px`);
    scroller.style.animation = `m ${Math.max(3, w / 90)}s linear 4s infinite`;
    return () => { scroller.style.animation = "none"; };
  }, [text]);

  const openPopover = useCallback(() => {
    const r = bannerRef.current?.getBoundingClientRect();
    if (r) {
      setBx({ left: r.left + 12, w: Math.min(380, r.width - 24) });
      // Popover grows out of the banner's vertical center
      setFromY(r.top + r.height / 2);
    }
    setShift(0);
    setOpen(true);
    // Use preloaded data for instant open (no network wait)
    setCy(preCy); setCm(preCm); setSel(preSel); setSelB(preSelB); setLoading(false);
  }, [preCy, preCm, preSel, preSelB]);

  const close = useCallback(() => { setOpen(false); setSel(null); setSelB(null); setLoading(false); }, []);

  const prevMonth = useCallback(() => {
    let ny = cy, nm = cm - 1;
    if (nm < 0) { nm = 11; ny = cy - 1; }
    setCy(ny); setCm(nm);
    // Reload preloaded data for the new month
    const tk = `${ny}-${String(nm + 1).padStart(2, "0")}-01`;
    setPreSel(tk); setLoading(true);
    fetchBirthdays(tk).then(d => { setPreSelB(d); setLoading(false); });
  }, [cy, cm]);

  const nextMonth = useCallback(() => {
    let ny = cy, nm = cm + 1;
    if (nm > 11) { nm = 0; ny = cy + 1; }
    setCy(ny); setCm(nm);
    // Reload preloaded data for the new month
    const tk = `${ny}-${String(nm + 1).padStart(2, "0")}-01`;
    setPreSel(tk); setLoading(true);
    fetchBirthdays(tk).then(d => { setPreSelB(d); setLoading(false); });
  }, [cy, cm]);

  const pickDay = useCallback(async (day: number) => {
    const k = `${cy}-${String(cm + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    setSel(k); setLoading(true);
    const d = await fetchBirthdays(k);
    setSelB(d); setLoading(false);
  }, [cy, cm]);

  const grid = useMemo(() => monthGrid(cy, cm), [cy, cm]);

  // Wheel on calendar → shift popover
  useEffect(() => {
    if (!open) return;
    const el = calRef.current;
    if (!el) return;
    const wh = (e: WheelEvent) => {
      e.preventDefault();
      const maxUp = Math.max(0, (popoverRef.current?.getBoundingClientRect().top ?? 100) - 8);
      setShift(p => Math.max(0, Math.min(p + e.deltaY * 0.5, maxUp)));
    };
    el.addEventListener("wheel", wh, { passive: false });
    return () => el.removeEventListener("wheel", wh);
  }, [open]);

  // Close on outside wheel
  useEffect(() => {
    if (!open) return;
    const wh = (e: WheelEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) close();
    };
    window.addEventListener("wheel", wh, { passive: true });
    return () => window.removeEventListener("wheel", wh);
  }, [open, close]);

  // Close on outside click/tap
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [open, close]);

  if (!bdays?.length) return null;

  return (
    <>
      <div className="w-full py-2" ref={bannerRef}>
        <div className="max-w-7xl mx-auto px-3">
          <button type="button" onClick={openPopover}
            className="w-full text-left cursor-pointer rounded-md border px-3 py-2 bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 transition-colors"
          >
            <div className="relative overflow-hidden" role="status" aria-live="polite" aria-atomic="true">
              <div ref={containerRef} className="w-full overflow-hidden">
                <div ref={scrollerRef} className="inline-flex items-center" style={{ whiteSpace: "nowrap", animationFillMode: "forwards" }}>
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
              <style>{`@keyframes m{from{transform:translateX(0)}to{transform:translateX(calc(-1*var(--md)))}}
                @media(prefers-reduced-motion:reduce){.inline-flex{animation:none!important}}`}</style>
            </div>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={popoverRef}
            initial={{ opacity: 0, y: fromY - 8, scaleY: 0.2, transformOrigin: "top center" }}
            animate={{ opacity: 1, y: 0, scaleY: 1, transformOrigin: "top center" }}
            exit={{ opacity: 0, y: fromY - 8, scaleY: 0.2, transformOrigin: "top center" }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="fixed z-50"
            style={{
              left: bx.left, top: 8 - shift,
              willChange: "transform, opacity",
              transform: "translateZ(0)",
              width: bx.w, maxWidth: "calc(100vw - 24px)",
            }}
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              onClick={close} className="fixed inset-0 z-40"
            />

            <Box sx={{
              position: "relative", zIndex: 50, borderRadius: 3,
              border: "1px solid rgba(217, 119, 6, 0.18)",
              boxShadow: "0 12px 48px -8px rgba(15,23,42,0.25)",
              overflow: "hidden", p: 2,
              background: "linear-gradient(135deg, rgba(255,251,235,1) 0%, rgba(254,243,199,1) 100%)",
            }}>
              <div ref={calRef}>
                {/* Header */}
                <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 0.3 }}>
                  <IconButton onClick={prevMonth} size="small" sx={{ border: "1px solid rgba(217,119,6,0.4)", bgcolor: "white", width: 28, height: 28 }}>
                    <KeyboardArrowLeftRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                  <Typography sx={{ fontWeight: 800, fontSize: "0.9rem", color: "#0f172a" }}>
                    {MONTHS[cm]} {cy}
                  </Typography>
                  <IconButton onClick={nextMonth} size="small" sx={{ border: "1px solid rgba(217,119,6,0.4)", bgcolor: "white", width: 28, height: 28 }}>
                    <KeyboardArrowRightRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Stack>

                <Divider sx={{ mb: 0.3 }} />

                {/* DOW header */}
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                  {DOW.map(d => (
                    <Typography key={d} sx={{ textAlign: "center", fontWeight: 700, color: "#92400e", fontSize: "0.55rem", lineHeight: 1.6 }}>
                      {d}
                    </Typography>
                  ))}
                </Box>

                {/* Days */}
                {grid.map((week, wi) => (
                  <Box key={wi} sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)" }}>
                    {week.map((day, di) => {
                      if (!day) return <Box key={`e-${wi}-${di}`} />;
                      const k = `${cy}-${String(cm+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
                      const sel_ = k === sel;
                      const today = k === istDateKey();
                      return (
                        <Button key={k} onClick={() => pickDay(day)} disableElevation
                          sx={{
                            minWidth: 0, borderRadius: 1, lineHeight: 1.6, fontWeight: sel_ ? 800 : today ? 700 : 500,
                            fontSize: "0.65rem", p: 0, border: today ? "1.5px solid #d97706" : "1.5px solid transparent",
                            bgcolor: sel_ ? "#d97706" : "transparent", color: sel_ ? "#fff" : today ? "#d97706" : "#0f172a",
                            "&:hover": { bgcolor: sel_ ? "#b45309" : "rgba(217,119,6,0.1)" },
                          }}
                        >
                          {day}
                        </Button>
                      );
                    })}
                  </Box>
                ))}
              </div>

              {/* Birthday list */}
              {sel && (
                <Box sx={{ mt: 0.8 }}>
                  <Divider sx={{ mb: 0.3 }} />
                  <Typography sx={{ fontWeight: 700, color: "#78350f", fontSize: "0.7rem", mb: 0.3 }}>
                    🎂 {sel}
                  </Typography>
                  {loading ? (
                    <Typography sx={{ fontSize: "0.7rem", color: "#92400e", fontStyle: "italic" }}>Loading...</Typography>
                  ) : selB?.length ? (
                    <Box sx={{ maxHeight: 260, overflowY: "auto" }}>
                      {selB.map((b, i) => (
                        <Box key={`${b.name}-${i}`} sx={{ py: 0.5, px: 0.8, borderRadius: 1.5, bgcolor: i % 2 === 0 ? "rgba(255,255,255,0.5)" : "transparent" }}>
                          <Typography sx={{ fontWeight: 600, fontSize: "0.78rem", color: "#0f172a" }}>{b.name}</Typography>
                          {b.post && <Typography sx={{ fontSize: "0.65rem", color: "#78350f" }}>{b.post}</Typography>}
                          {b.presentPosting && <Typography sx={{ fontSize: "0.6rem", color: "#78716c" }}>{b.presentPosting}</Typography>}
                        </Box>
                      ))}
                    </Box>
                  ) : (
                    <Typography sx={{ fontSize: "0.7rem", color: "#92400e", fontStyle: "italic" }}>No birthdays on this date.</Typography>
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