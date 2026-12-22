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
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">FEEDBACK · SUGGESTIONS</span>
        <h1>Feedback <em>& suggestions.</em></h1>
        <p>Share your suggestions, report issues, or request new features. Your feedback is submitted directly on this website.</p>
      </header>

      <div className="mb-4 flex w-full justify-end">
        <button
          type="button"
          onClick={handleAdminAccess}
          disabled={isAdminChecking || !isAdminConfigured}
          className="rounded-md border px-3 py-1.5 text-xs font-semibold transition hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-70"
          style={{
            borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 40%, var(--line))',
            color: 'var(--route-accent, var(--accent))',
          }}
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

      <section className={`w-full rounded-2xl border`}>
        <form className="space-y-4 p-6" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2"
                style={{
                  borderColor: 'var(--line)',
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--foreground)',
                }}
              />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Email (optional)</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2"
                style={{
                  borderColor: 'var(--line)',
                  backgroundColor: 'var(--surface-raised)',
                  color: 'var(--foreground)',
                }}
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FeedbackType)}
              className="w-full rounded-lg border px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2"
            >
              <option value="suggestion">Suggestion</option>
              <option value="issue">Issue / Bug</option>
              <option value="appreciation">Appreciation</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-300">Message</span>
            <textarea
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              placeholder="Write your feedback or suggestion..."
              className="w-full rounded-lg border px-3 py-2 text-slate-900 shadow-sm focus:outline-none focus:ring-2"
            />
          </label>

          <div className="flex items-center justify-between gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md px-4 py-2 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-70 disabled:cursor-not-allowed"
              style={{ backgroundColor: 'var(--route-accent, var(--accent))' }}
            >
              {submitting && <span className="action-spinner" aria-hidden="true" />}
              {submitting ? "Submitting..." : "Submit Feedback"}
            </button>
            <span className="text-xs text-slate-600 dark:text-slate-400">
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
              className="rounded-lg border px-3 py-2 text-sm"
              style={{
                borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 30%, var(--line))',
                backgroundColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 8%, var(--surface))',
                color: 'var(--foreground)',
              }}
            >{error}</m.p>}
            {submitted && <m.p
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              role="status"
              className="rounded-lg border px-3 py-2 text-sm"
              style={{
                borderColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 30%, var(--line))',
                backgroundColor: 'color-mix(in srgb, var(--route-accent, var(--accent)) 8%, var(--surface))',
                color: 'var(--foreground)',
              }}
            >Thank you. Your feedback has been submitted successfully.</m.p>}
          </AnimatePresence>
        </form>
      </section>
    </div>
  );
}
