import "server-only";

import { cache } from "react";
import { readPublishedRsacsSnapshot } from "@/lib/accepted-edits-store";

export type Birthday = {
  name: string;
  dob?: string;
  post?: string;
  presentPosting?: string;
  linkno?: string;
  mobile?: string;
};

function getIstDateKey(now = Date.now()): string {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function getBirthdayBucketForDate(date: Date): string {
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findHeader(headers: string[], candidates: string[]): string | null {
  return headers.find((header) => candidates.includes(normalizeHeader(header))) ?? null;
}

async function fetchBirthdaysFromWorker(dateKey: string): Promise<Birthday[]> {
  const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");

  if (!workerBaseUrl) {
    return [];
  }

  const response = await fetch(`${workerBaseUrl}/api/rsacs/birthdays?date=${encodeURIComponent(dateKey)}`, {
    cache: "force-cache",
    next: {
      tags: ["birthdays"],
    },
  });

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as { birthdays?: Birthday[] };
  return Array.isArray(data.birthdays) ? data.birthdays : [];
}

export const getTodayBirthdays = cache(async (): Promise<Birthday[]> => {
  const dateKey = getIstDateKey();
  const workerBirthdays = await fetchBirthdaysFromWorker(dateKey);

  if (workerBirthdays.length > 0) {
    return workerBirthdays;
  }

  const snapshot = await readPublishedRsacsSnapshot();
  const headers = snapshot.headers;
  const [year, month, day] = dateKey.split("-").map((part) => Number(part));
  const targetDate = new Date(year, month - 1, day);
  const bucket = getBirthdayBucketForDate(targetDate);
  const rowIndices = snapshot.birthdayIndex?.[bucket] ?? [];

  if (rowIndices.length === 0) {
    return [];
  }

  const dobHeader = findHeader(headers, ["dob", "dateofbirth", "birthdate", "birth"]);
  const nameHeader = findHeader(headers, ["name", "fullname", "employee"]) ?? headers[0];
  const postHeader = findHeader(headers, ["post", "designation", "postname"]);
  const presentPostingHeader = findHeader(headers, ["presentposting", "present", "posting", "presentposting"]);
  const linkHeader = findHeader(headers, ["linkno", "link", "linknumber", "linkno"]);
  const mobileHeader = findHeader(headers, ["mobile", "phone", "contact", "mobileno"]);

  return rowIndices.map((index) => {
    const row = snapshot.rows[index];
    return {
      name: String(row[nameHeader] ?? "").trim(),
      dob: dobHeader ? String(row[dobHeader] ?? "").trim() : "",
      post: postHeader ? String(row[postHeader] ?? "").trim() : "",
      presentPosting: presentPostingHeader ? String(row[presentPostingHeader] ?? "").trim() : "",
      linkno: linkHeader ? String(row[linkHeader] ?? "").trim() : "",
      mobile: mobileHeader ? String(row[mobileHeader] ?? "").trim() : "",
    };
  });
});