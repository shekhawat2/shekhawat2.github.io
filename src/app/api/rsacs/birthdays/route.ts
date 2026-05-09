import { NextResponse } from "next/server";
import { readAcceptedRsacsSnapshot } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
// Enable ISR: revalidate every 6 hours for birthday data
export const revalidate = 21600;

type BirthdayRow = Record<string, string>;

type BirthdayResponse = {
  date: string;
  count: number;
  birthdays: BirthdayRow[];
  error?: string;
};

type CachedBirthdayResponse = {
  expiresAt: number;
  payload: BirthdayResponse;
};

const responseCache = new Map<string, CachedBirthdayResponse>();
const RESPONSE_CACHE_TTL_MS = process.env.NODE_ENV === "development" ? 5 * 60 * 1000 : 15 * 60 * 1000;

function getBirthdayBucketForDate(date: Date): string {
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export async function GET(req: Request) {
  try {
    const workerBaseUrl = (process.env.NEXT_PUBLIC_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");

    if (workerBaseUrl) {
      const url = new URL(req.url);
      const workerResponse = await fetch(`${workerBaseUrl}/api/rsacs/birthdays${url.search}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });

      if (workerResponse.ok) {
        const payload = await workerResponse.json();
        return NextResponse.json(payload, {
          headers: {
            "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
          },
        });
      }
    }

    const url = new URL(req.url);
    const dateParam = url.searchParams.get("date");

    let targetDate: Date;
    if (dateParam) {
      const match = dateParam.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      targetDate = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date();
    } else {
      targetDate = new Date();
    }

    const dateKey = targetDate.toISOString().slice(0, 10);
    const snapshot = await readAcceptedRsacsSnapshot();
    const cacheKey = `${dateKey}|${snapshot.baseVersion}|${snapshot.version}`;
    const now = Date.now();
    const cached = responseCache.get(cacheKey);

    if (cached && cached.expiresAt > now) {
      return NextResponse.json(cached.payload, {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
        },
      });
    }

    const bucket = getBirthdayBucketForDate(targetDate);
    const rowIndices = snapshot.birthdayIndex[bucket] ?? [];

    const dobHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "dob" || normalized === "dateofbirth" || normalized === "birthdate" || normalized === "birth";
    });

    if (!dobHeader) {
      return NextResponse.json({ date: dateKey, count: 0, birthdays: [] });
    }

    const nameHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "name" || normalized === "fullname" || normalized === "employee";
    }) ?? snapshot.headers[0];
    const postHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "post" || normalized === "designation" || normalized === "postname";
    });
    const presentPostingHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "presentposting" || normalized === "present" || normalized === "posting" || normalized === "present_posting";
    });
    const linkHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "linkno" || normalized === "link" || normalized === "linknumber" || normalized === "link_no";
    });
    const mobileHeader = snapshot.headers.find((header) => {
      const normalized = header.toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "mobile" || normalized === "phone" || normalized === "contact" || normalized === "mobile_no";
    });

    const birthdays = rowIndices.map((index) => {
      const row = snapshot.rows[index];
      return {
        name: String(row[nameHeader] ?? "").trim(),
        dob: String(row[dobHeader] ?? "").trim(),
        post: postHeader ? String(row[postHeader] ?? "").trim() : "",
        presentPosting: presentPostingHeader ? String(row[presentPostingHeader] ?? "").trim() : "",
        linkno: linkHeader ? String(row[linkHeader] ?? "").trim() : "",
        mobile: mobileHeader ? String(row[mobileHeader] ?? "").trim() : "",
      };
    });

    const payload: BirthdayResponse = {
      date: dateKey,
      count: birthdays.length,
      birthdays,
    };

    responseCache.set(cacheKey, {
      expiresAt: now + RESPONSE_CACHE_TTL_MS,
      payload,
    });

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { date: new Date().toISOString().slice(0, 10), count: 0, birthdays: [], error: String(error) },
      { status: 500 }
    );
  }
}