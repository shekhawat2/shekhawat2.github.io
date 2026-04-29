"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

type AuthUser = {
  name: string;
  mobile: string;
  dob?: string;
};

type AuthContextType = {
  user: AuthUser | null;
  login: (mobile: string, dob: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
};

const STORAGE_KEY = "sasAuth";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeDigits(value: string | undefined | null) {
  return String(value ?? "").replace(/[^0-9]/g, "").trim();
}

async function fetchRowsByQuery(q: string, limit = 100) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  const res = await fetch(`/api/rsacs/rows?${params.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to query RSACS rows");
  return (await res.json()) as { headers: string[]; rows: Record<string, string>[] };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        setUser(JSON.parse(raw));
      }
    } catch {
      // ignore
    }
  }, []);

  const login = useCallback(async (mobile: string, dob: string) => {
    try {
      const mobileDigits = normalizeDigits(mobile);
      if (!mobileDigits) return { success: false, message: "Enter mobile number" };
      if (!dob) return { success: false, message: "Enter DOB" };

      const payload = await fetchRowsByQuery(mobileDigits, 100);
      const headers = payload.headers ?? [];
      const rows = payload.rows ?? [];

      const normalized = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
      const mobileHeader = headers.find((h) => ["mobile", "mobileno", "mobilenumber", "phone", "contact"].includes(normalized(h))) ?? headers.find((h) => normalized(h).includes("mobile"));
      const dobHeader = headers.find((h) => ["dob", "dateofbirth", "birthdate", "birth"].includes(normalized(h))) ?? headers.find((h) => normalized(h).includes("dob") || normalized(h).includes("birth"));
      const nameHeader = headers.find((h) => ["name", "fullname"].includes(normalized(h))) ?? headers[0];

      if (!mobileHeader || !dobHeader) {
        return { success: false, message: "Unable to validate credentials (missing headers)" };
      }

      const inputDobDigits = normalizeDigits(dob);

      for (const row of rows) {
        const rowMobile = normalizeDigits(row[mobileHeader]);
        if (rowMobile !== mobileDigits) continue;

        const rowDob = normalizeDigits(row[dobHeader]);
        if (!rowDob) continue;

        if (rowDob === inputDobDigits) {
          const userObj: AuthUser = { name: String(row[nameHeader] ?? ""), mobile: rowMobile, dob: row[dobHeader] ?? "" };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(userObj));
          } catch {
            // ignore
          }
          setUser(userObj);
          return { success: true };
        }
      }

      return { success: false, message: "No matching record for mobile + DOB" };
    } catch (err) {
      return { success: false, message: (err instanceof Error && err.message) || String(err) };
    }
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export default AuthProvider;
