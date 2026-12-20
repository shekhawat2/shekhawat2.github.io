"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

type FeedbackType = "suggestion" | "issue" | "appreciation" | "other";

export default function FeedbackPage() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [type, setType] = useState<FeedbackType>("suggestion");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isAdminChecking, setIsAdminChecking] = useState(true);
  const [isAdminConfigured, setIsAdminConfigured] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkAdminStatus() {
      try {
        const res = await fetch("/api/admin/status", { cache: "no-store" });
        if (!res.ok) {
          return;
        }

        const data = (await res.json()) as {
          configured?: boolean;
          authenticated?: boolean;
        };

        if (!active) return;
        setIsAdminConfigured(Boolean(data.configured));
        setIsAdminAuthenticated(Boolean(data.authenticated));
      } finally {
        if (active) {
          setIsAdminChecking(false);
        }
      }
    }

    checkAdminStatus();

    return () => {
      active = false;
    };
  }, []);

  function handleAdminAccess() {
    if (isAdminAuthenticated) {
      router.push("/admin/feedback");
      return;
    }

    router.push("/admin/login");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setError("");
    setSubmitted(false);
    setSubmitting(true);

    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          email,
          type,
          message,
          website: "",
        }),
      });

      if (!res.ok) {
        let apiError = "Unable to submit feedback right now.";
        try {
          const data = (await res.json()) as { error?: string };
          apiError = data.error ?? apiError;
        } catch {
          // Keep fallback message if response is not JSON.
        }
        setError(apiError);
        return;
      }

      setName("");
      setEmail("");
      setType("suggestion");
      setMessage("");
      setSubmitted(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-grow p-2">
      <h1 className="mb-8 text-center bg-gradient-to-r from-amber-600 via-orange-500 to-rose-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-amber-300 dark:via-orange-200 dark:to-rose-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
        Feedback & Suggestions
      </h1>

      <div className="mb-4 flex w-full justify-end">
        <button
          type="button"
          onClick={handleAdminAccess}
          disabled={isAdminChecking || !isAdminConfigured}
          className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-70 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
        >
          {isAdminChecking
            ? "Checking admin..."
            : isAdminConfigured
              ? isAdminAuthenticated
                ? "Open Admin Inbox"
                : "Admin Login"
              : "Admin Not Configured"}
        </button>
      </div>

      <section className="w-full rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-6 shadow-lg shadow-amber-100 dark:border-amber-900/70 dark:from-amber-950 dark:via-slate-950 dark:to-orange-950 dark:shadow-black/30">
        <p className="mb-5 text-sm text-slate-600 dark:text-slate-400">
          Share your suggestions, report issues, or request new features. Your feedback is submitted directly on this website.
        </p>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Email (optional)</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FeedbackType)}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="suggestion">Suggestion</option>
              <option value="issue">Issue / Bug</option>
              <option value="appreciation">Appreciation</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">Message</span>
            <textarea
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              placeholder="Write your feedback or suggestion..."
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-900/70 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400"
            >
              {submitting && <span className="action-spinner" aria-hidden="true" />}
              {submitting ? "Submitting..." : "Submit Feedback"}
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              We read every genuine response.
            </span>
          </div>

          <AnimatePresence initial={false}>
            {error && <m.p
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
            >{error}</m.p>}
            {submitted && <m.p
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300"
            >Thank you. Your feedback has been submitted successfully.</m.p>}
          </AnimatePresence>
        </form>
      </section>
    </div>
  );
}
