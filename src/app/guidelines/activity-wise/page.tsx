"use client";

import React, { useMemo, useState } from "react";

type Activity = {
  sn: number;
  budgetHead: string;
  component: string;
  sub: string;
  activity: string;
  pdf: string | null;
  hindi?: string;
};

const activities: Activity[] = [
  { sn: 1, budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Financial Support for Resource Persons (Existing) (C2713)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { sn: 2, budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Office Expenses/Contigencies for School (Existing) (C2717)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { sn: 3, budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Raw Material grant for new school per course (Existing ) (C2714)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { sn: 4, budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Cost of providing Hands Training Students (Existing) (C2715) - Industrial Tour", pdf: "Vocational School Guideline 2026-27.pdf" },
  { sn: 5, budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Cost of providing Hands Training Students (Existing) (C2715) - OJT", pdf: "Vocational School Guideline 2026-27.pdf" },
  { sn: 6, budgetHead: "2202021130101", component: "Composite School Grant", sub: "Annual Grant (Up to Highest Class X or XII)", activity: "Composite School Grant - Elementary (75%)", pdf: "Composite School Grant Guideline 2026-27_1782375114696.pdf" },
  { sn: 7, budgetHead: "2202021130101", component: "Composite School Grant", sub: "Annual Grant (Up to Highest Class X or XII)", activity: "Composite School Grant - Secondary (75%)", pdf: "Composite School Grant Guideline 2026-27_1782375114696.pdf" },
  { sn: 8, budgetHead: "2202021130101", component: "Media and Community Mobilization", sub: "Community Mobilization (Secondary)", activity: "SDMC Training", pdf: "SMC Guideline 2026-27 SMSA.pdf" },
  { sn: 9, budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Stipend Allowance 9-12", pdf: "Stipend For Girls Allowance Guideline 2026-27.pdf" },
  { sn: 10, budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Transport Allowance 9-12", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { sn: 11, budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Escort Allowance 9-12", pdf: "Escort Allowance Guideline 2026-27.pdf" },
  { sn: 12, budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "Community Connect", pdf: "Community Connecting Program SAMAGRA MGGS Guideline _1783616314661.pdf" },
  { sn: 13, budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "Cleaning Resources", pdf: null },
  { sn: 14, budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "BAL MELA", pdf: "ECCE Day Bal MELA GUAIDELINE SAMAGRA 2026-27 (3) (2)_1787651229366.pdf" },
  { sn: 15, budgetHead: "2202021130101", component: "Special Project for Equity", sub: "Project - Girls Empowerment (Secondary)", activity: "MHHM CORNER SECONDARY", pdf: "Adolescent SIGNED GUIDELINE 2026-27.pdf", hindi: "एमएचएचएम कॉर्नर माध्यमिक" },
  { sn: 16, budgetHead: "2202021130101", component: "Special Project for Equity", sub: "Project - Girls Empowerment (Secondary)", activity: "KISHORI MELA SECONDARY", pdf: "Adolescent SIGNED GUIDELINE 2026-27.pdf", hindi: "किशोरी मेला माध्यमिक" },
  { sn: 17, budgetHead: "2202011130101", component: "RTE Entitlements", sub: "Community Mobilization", activity: "SMC Training", pdf: "SMC Guideline 2026-27 SMSA.pdf" },
  { sn: 18, budgetHead: "2202011130101", component: "Kasturba Gandhi Balika Vidyalaya (KGBV)", sub: "Special Projects for Equity (Elementary)", activity: "KISHORI MELA ELEMENTARY", pdf: "Adolescent SIGNED GUIDELINE 2026-27.pdf", hindi: "किशोरी मेला प्राथमिक" },
  { sn: 19, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "RESOURCE ROOM", pdf: "Assistive Devices  Equipments and TLM  2026-27 SMSA_1785514850642.pdf" },
  { sn: 20, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "PARENTS COUNSELLING", pdf: "Parental Counseling Guideline 2026-27 SMSA_1786348920975.pdf" },
  { sn: 21, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "READER ALLOWANCE 1-8", pdf: "Reader Allowance Guideline  2026-27.pdf" },
  { sn: 22, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "STIPEND ALLOWANCE 1--8", pdf: "Stipend For Girls Allowance Guideline 2026-27.pdf" },
  { sn: 23, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "TRANSPORT ALLOWANCE 1-8", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { sn: 24, budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "ESCORT ALLOWANCE 1-8", pdf: "Escort Allowance Guideline 2026-27.pdf" },
  { sn: 25, budgetHead: "2202021130102", component: "Access & Retention", sub: "Transport and Escort Facilities (SEC)", activity: "TRANSPORT VOUCHER 9-10", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { sn: 26, budgetHead: "2202021130101", component: "Quality Components (Secondary and Sr. Secondary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Secondary)", activity: "PRABAL PROGRAM", pdf: "6920 - 21वीं सदी के कौशल दिशा- निर्देश सत्र 2026- 27.pdf", hindi: "प्रबल कार्यक्रम" },
  { sn: 27, budgetHead: "2202021130101", component: "Quality Components (Secondary and Sr. Secondary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Secondary)", activity: "EK BHARAT SHRESTH BHARAT SECONDARY", pdf: "Ek Bharat Shresth Bharat Guideline 2026-27.pdf" },
  { sn: 28, budgetHead: "2202011130101", component: "Quality Components (Elementary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Elementary)", activity: "EK BHARAT SHRESTH BHARAT ELEMENTARY", pdf: "Ek Bharat Shresth Bharat Guideline 2026-27.pdf" },
];

export default function ActivityWiseGuidelinesPage() {
  const [q, setQ] = useState("");
  const [budgetHead, setBudgetHead] = useState("");
  const [sub, setSub] = useState("");
  const [activity, setActivity] = useState("");

  const budgetHeads = useMemo(() => Array.from(new Set(activities.map((a) => a.budgetHead))), [activities]);
  const subs = useMemo(() => Array.from(new Set(activities.map((a) => a.sub))), [activities]);
  const activityNames = useMemo(() => Array.from(new Set(activities.map((a) => a.activity))), [activities]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const result = activities.filter((a) => {
      if (budgetHead && a.budgetHead !== budgetHead) return false;
      if (sub && a.sub !== sub) return false;
      if (activity && a.activity !== activity) return false;
      if (!term) return true;
      return [a.sn, a.budgetHead, a.component, a.sub, a.activity, a.hindi]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
    // group entries sharing the same guideline link into one card
    const groups = new Map<string, Activity[]>();
    for (const a of result) {
      const key = a.pdf ?? "__none__";
      const g = groups.get(key) ?? [];
      g.push(a);
      groups.set(key, g);
    }
    return Array.from(groups.values());
  }, [q, budgetHead, sub, activity]);

  // Single table headings - will be rendered in a separate card above the first data card
  const thead = (
    <thead>
      <tr>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>S.No.</th>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>Budget head</th>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>Component</th>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>Sub component</th>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>Activity</th>
        <th style={{ padding: "2px 6px", fontSize: 11, textAlign: "left" }}>View</th>
      </tr>
    </thead>
  );

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">SAMAGRA SHIKSHA · REFERENCE</span>
        <h1>2026-27 <em>activity-wise guidelines.</em></h1>
        <p>Browse 2026-27 sanction guidelines by activity, with search (English &amp; Hindi).</p>
      </header>

      <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "nowrap" }}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search"
          style={{ flex: 1, minWidth: 0, padding: "4px 8px", borderRadius: 6, border: "1px solid #ccc", fontSize: 12 }}
        />
        <select value={budgetHead} onChange={(e) => setBudgetHead(e.target.value)} style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #ccc", fontSize: 12 }}>
          <option value="">Budget head (all)</option>
          {budgetHeads.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select value={sub} onChange={(e) => setSub(e.target.value)} style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #ccc", fontSize: 12 }}>
          <option value="">Sub component (all)</option>
          {subs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={activity} onChange={(e) => setActivity(e.target.value)} style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #ccc", fontSize: 12 }}>
          <option value="">Activity (all)</option>
          {activityNames.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      {/* Separate card for column headings above the first data card */}
      {filtered.length > 0 && (
        <div style={{
          borderRadius: 10,
          padding: 12,
          background: "var(--glass-surface)",
          marginBottom: 10,
          minWidth: 300,
        }}>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
            <colgroup>
              <col style={{ width: 30 }} />
              <col style={{ width: 120 }} />
              <col style={{ width: 220 }} />
              <col style={{ width: 200 }} />
              <col />
              <col style={{ width: 80 }} />
            </colgroup>
            {thead}
            <tbody>
              {/* Empty tbody - headings only, no data rows here */}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.map((group, gi) => (
          <div key={gi} style={{
            borderRadius: 10,
            padding: 12,
            background: "var(--glass-surface)",
            minWidth: 300,
          }}>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
              <colgroup>
                <col style={{ width: 30 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 220 }} />
                <col style={{ width: 200 }} />
                <col />
                <col style={{ width: 80 }} />
              </colgroup>
              {gi > 0 ? thead : null}
              <tbody>
                {group.map((a, i) => (
                  <tr key={a.sn} style={{}}>
                    <td style={{ padding: "2px 6px", fontSize: 12 }}>{a.sn}</td>
                    <td style={{ padding: "2px 6px", fontSize: 12 }}>{a.budgetHead}</td>
                    <td style={{ padding: "2px 6px", fontSize: 12 }}>{a.component}</td>
                    <td style={{ padding: "2px 6px", fontSize: 12 }}>{a.sub}</td>
                    <td style={{ padding: "2px 6px", fontSize: 12 }}>{a.activity}{a.hindi ? <div style={{ fontSize: 11, color: "#666" }}>{a.hindi}</div> : null}</td>
                    {i === 0 ? (
                      <td rowSpan={group.length} style={{ padding: "2px 6px", textAlign: "center", verticalAlign: "middle", fontSize: 12 }}>
                        {group[0].pdf ? (
                          <a href={`/files/SNA/SNA202627/Guidelines/${group[0].pdf}`} target="_blank" rel="noreferrer">View</a>
                        ) : (
                          <span style={{ color: "#888" }}>—</span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p style={{ marginTop: 8, fontSize: 12, color: "#666" }}>{filtered.reduce((n, g) => n + g.length, 0)} of {activities.length} items</p>
    </div>
  );
}