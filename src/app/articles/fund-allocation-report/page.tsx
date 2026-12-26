"use client";

import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

type Row = Record<string, string | number>;

const MONEY = (n: number) => (n || 0).toLocaleString("en-IN");

const glassCard: CSSProperties = {
  borderRadius: 22,
  border: "1px solid color-mix(in srgb, var(--route-accent, var(--accent)) 24%, var(--line))",
  background: "var(--glass-surface)",
  backdropFilter: "blur(16px)",
  boxShadow: "0 18px 44px var(--metal-shadow), inset 0 1px 0 var(--metal-highlight)",
  padding: "clamp(16px, 2.5vw, 24px)",
};

type Group = { budgetHead: string; limit: number; block: number; avail: number; n: number; subs: { name: string; limit: number; block: number; avail: number; n: number }[] };

export default function FundAllocationPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState("");
  const [hover, setHover] = useState<string | null>(null);

  const onFile = async (f: File) => {
    const buf = await f.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json<Row>(ws, { defval: "" });
    setRows(data);
    setHeaders(Object.keys(data[0] || {}));
    setFileName(f.name);
  };

  const totals = useMemo(() => {
    const t = (k: string) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    return {
      limit: t("Total Limit"),
      exp: t("Actual Expenditure"),
      block: t("Block Amount"),
      avail: t("Available Limit"),
    };
  }, [rows]);

  const groups = useMemo<Group[]>(() => {
    const m = new Map<string, Group>();
    rows.forEach((r) => {
      const bh = String(r["Budget head"] || "Unknown");
      const sub = String(r["Component Name"] || "Unknown");
      let g = m.get(bh);
      if (!g) { g = { budgetHead: bh, limit: 0, block: 0, avail: 0, n: 0, subs: [] }; m.set(bh, g); }
      g.limit += Number(r["Total Limit"]) || 0;
      g.block += Number(r["Block Amount"]) || 0;
      g.avail += Number(r["Available Limit"]) || 0;
      g.n += 1;
      let s = g.subs.find((x) => x.name === sub);
      if (!s) { s = { name: sub, limit: 0, block: 0, avail: 0, n: 0 }; g.subs.push(s); }
      s.limit += Number(r["Total Limit"]) || 0;
      s.block += Number(r["Block Amount"]) || 0;
      s.avail += Number(r["Available Limit"]) || 0;
      s.n += 1;
    });
    return [...m.values()].sort((a, b) => b.limit - a.limit);
  }, [rows]);

  const budgetHeads = useMemo(() => groups.map((g) => g.budgetHead), [groups]);

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text("Fund Allocation Report", 14, 16);
    doc.setFontSize(10);
    doc.text(`Source: ${fileName}`, 14, 24);
    doc.text(`Budget heads: ${budgetHeads.join(", ")}`, 14, 30);
    doc.text(`Total Limit: ${MONEY(totals.limit)} | Expenditure: ${MONEY(totals.exp)} | Blocked: ${MONEY(totals.block)} | Available: ${MONEY(totals.avail)}`, 14, 36);
    let y = 42;
    groups.forEach((g) => {
      doc.setFontSize(11);
      doc.text(`Budget head: ${g.budgetHead}  (Total Limit ₹${MONEY(g.limit)})`, 14, y);
      y += 6;
      autoTable(doc, {
        startY: y,
        head: [["Sr", "Agency", "Sub-component", "Total Limit", "Blocked", "Available"]],
        body: rows
          .filter((r) => String(r["Budget head"]) === g.budgetHead)
          .map((r, i) => [
            r["sr no"] ?? i + 1,
            String(r["Agency name"] || "").slice(0, 30),
            String(r["Component Name"] || "").slice(0, 34),
            MONEY(Number(r["Total Limit"]) || 0),
            MONEY(Number(r["Block Amount"]) || 0),
            MONEY(Number(r["Available Limit"]) || 0),
          ]),
        styles: { fontSize: 7 },
        margin: { left: 14 },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    });
    doc.save("fund-allocation-report.pdf");
  };

  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();
    groups.forEach((g) => {
      const ws = XLSX.utils.json_to_sheet(g.subs.map((s) => ({
        "Budget head": g.budgetHead,
        "Sub-component": s.name,
        Schools: s.n,
        "Total Limit": s.limit,
        Blocked: s.block,
        Available: s.avail,
      })));
      XLSX.utils.book_append_sheet(wb, ws, String(g.budgetHead).slice(0, 31));
    });
    XLSX.writeFile(wb, "fund-allocation-summary.xlsx");
  };

  const btnStyle: CSSProperties = {
    padding: "10px 20px",
    borderRadius: 999,
    border: "1px solid color-mix(in srgb, var(--route-accent, var(--accent)) 30%, var(--line))",
    background: "var(--glass-surface)",
    backdropFilter: "blur(12px)",
    cursor: "pointer",
    fontWeight: 600,
    transition: "transform .15s ease, box-shadow .15s ease",
    whiteSpace: "nowrap",
  };

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">KTP · FUND ALLOCATION</span>
        <h1>Fund allocation <em>dashboard.</em></h1>
        <p>Upload the fund allocation report (Excel) to generate a summary dashboard, PDF and Excel export.</p>
      </header>

      <section style={glassCard}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600 }}>Upload fund allocation report (Excel):</span>
          <label style={btnStyle}>
            Choose file
            <input type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {fileName && <span style={{ opacity: 0.8 }}>Loaded: {fileName} — {rows.length} rows · Budget heads: {budgetHeads.join(", ")}</span>}
        </div>
      </section>

      {rows.length > 0 && (
        <>
          <section style={glassCard}>
            <div className="resource-year-heading"><span className="resource-year-label">TOTALS</span><h2>Summary</h2></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 12 }}>
              {[["Total Limit", totals.limit], ["Expenditure", totals.exp], ["Blocked", totals.block], ["Available", totals.avail]].map(([l, v]) => (
                <div key={String(l)} style={{ ...glassCard, padding: 14, textAlign: "center" }}>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>{l}</div>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>₹{MONEY(Number(v))}</div>
                </div>
              ))}
            </div>
          </section>

          {groups.map((g) => (
            <section key={g.budgetHead} style={glassCard}>
              <div className="resource-year-heading">
                <span className="resource-year-label">BUDGET HEAD</span>
                <h2>{g.budgetHead}</h2>
                <span className="resource-count">{g.n} schools · ₹{MONEY(g.limit)}</span>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "0 6px" }}>
                  <thead><tr>
                    <th align="left" style={{ padding: 8 }}>Sub-component</th>
                    <th style={{ padding: 8 }}>Schools</th>
                    <th style={{ padding: 8 }}>Total Limit</th>
                    <th style={{ padding: 8 }}>Blocked</th>
                    <th style={{ padding: 8 }}>Available</th>
                  </tr></thead>
                  <tbody>
                    {g.subs.sort((a, b) => b.limit - a.limit).map((s) => {
                      const key = g.budgetHead + "|" + s.name;
                      return (
                        <tr key={key}
                          onMouseEnter={() => setHover(key)}
                          onMouseLeave={() => setHover(null)}
                          style={{
                            background: hover === key ? "color-mix(in srgb, var(--route-accent, var(--accent)) 12%, var(--glass-surface))" : "var(--glass-surface)",
                            backdropFilter: "blur(12px)",
                            transition: "background .15s ease, transform .15s ease",
                            transform: hover === key ? "translateY(-1px)" : "none",
                          }}>
                          <td style={{ padding: 10, borderRadius: "12px 0 0 12px" }}>{s.name}</td>
                          <td align="center" style={{ padding: 10 }}>{s.n}</td>
                          <td align="right" style={{ padding: 10 }}>₹{MONEY(s.limit)}</td>
                          <td align="right" style={{ padding: 10 }}>₹{MONEY(s.block)}</td>
                          <td align="right" style={{ padding: 10, borderRadius: "0 12px 12px 0" }}>₹{MONEY(s.avail)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}

          <section style={glassCard}>
            <div className="resource-year-heading"><span className="resource-year-label">EXPORT</span><h2>Download</h2></div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button style={btnStyle} onClick={exportPdf}>Export PDF (with Sr no &amp; budget heads)</button>
              <button style={btnStyle} onClick={exportXlsx}>Export Excel summary</button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}