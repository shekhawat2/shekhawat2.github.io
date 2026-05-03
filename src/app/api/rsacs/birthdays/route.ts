import { NextResponse } from "next/server";
import { readMergedRsacsData } from "@/lib/rsacs-data";
import { readPublishedAcceptedEditsList, applyAcceptedEditsToRows } from "@/lib/accepted-edits-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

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

function normalizeHeader(header: unknown): string {
  return String(header ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findHeader(headers: string[], predicates: string[]): string | null {
  for (const header of headers) {
    const norm = normalizeHeader(header);
    for (const p of predicates) {
      if (norm.includes(p)) return header;
    }
  }

  return null;
}

function parseDob(value: string | null | undefined): { d: number; mo: number; y: number } | null {
  if (!value) return null;
  const s = String(value).trim();

  // dd/mm/yyyy or d/m/yyyy or dd.mm.yyyy
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 1900;
    return { d, mo, y };
  }

  // yyyy-mm-dd
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return { d, mo, y };
  }

  const sd = Date.parse(s);
  if (!Number.isNaN(sd)) {
    const date = new Date(sd);
    return { d: date.getUTCDate(), mo: date.getUTCMonth() + 1, y: date.getUTCFullYear() };
  }

  return null;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const dateParam = url.searchParams.get("date"); // optional YYYY-MM-DD

    let targetDate: Date;
    if (dateParam) {
      const m = dateParam.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (m) {
        targetDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      } else {
        targetDate = new Date();
      }
    } else {
      targetDate = new Date();
    }

    const targetMonth = targetDate.getMonth() + 1;
    const targetDay = targetDate.getDate();

    const [merged, acceptedEdits] = await Promise.all([readMergedRsacsData(), readPublishedAcceptedEditsList()]);
    const acceptedEditsSignature =
      acceptedEdits.length === 0
        ? "none"
        : acceptedEdits.map((edit) => `${edit.id}:${edit.acceptedAt}`).join("|");
    const cacheKey = `${dateParam || targetDate.toISOString().slice(0, 10)}|${acceptedEditsSignature}`;
    const now = Date.now();
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return NextResponse.json(cached.payload, {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=900, stale-while-revalidate=86400",
        },
      });
    }

    const rows = acceptedEdits.length === 0 ? merged.rows : applyAcceptedEditsToRows(merged.rows, acceptedEdits);
    const headers = merged.headers;

    const dobHeader = findHeader(headers, ["dob", "dateofbirth", "birthdate", "birth"]);
    if (!dobHeader) {
      return NextResponse.json({ date: targetDate.toISOString().slice(0, 10), count: 0, birthdays: [] });
    }

    const nameHeader = findHeader(headers, ["name", "fullname", "employee"]) ?? headers[0];
    const postHeader = findHeader(headers, ["post", "designation", "postname"]);
    const presentPostingHeader = findHeader(headers, ["presentposting", "present", "posting", "present_posting"]);
    const linkHeader = findHeader(headers, ["linkno", "link", "link_number", "link_no"]);
    const mobileHeader = findHeader(headers, ["mobile", "phone", "contact", "mobile_no"]);

    const birthdays: Record<string, string>[] = [];

    for (const row of rows) {
      const raw = String(row[dobHeader] ?? "").trim();
      const parsed = parseDob(raw);
      if (!parsed) continue;
      if (parsed.d === targetDay && parsed.mo === targetMonth) {
        birthdays.push({
          name: String(row[nameHeader] ?? "").trim(),
          dob: raw,
          post: postHeader ? String(row[postHeader] ?? "").trim() : "",
          presentPosting: presentPostingHeader ? String(row[presentPostingHeader] ?? "").trim() : "",
          linkno: linkHeader ? String(row[linkHeader] ?? "").trim() : "",
          mobile: mobileHeader ? String(row[mobileHeader] ?? "").trim() : "",
        });
      }
    }

    const payload: BirthdayResponse = {
      date: targetDate.toISOString().slice(0, 10),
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
  } catch (err) {
    return NextResponse.json(
      { date: new Date().toISOString().slice(0, 10), count: 0, birthdays: [], error: String(err) },
      { status: 500 }
    );
  }
}
