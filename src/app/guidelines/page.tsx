import { readdir } from "node:fs/promises";
import path from "node:path";
import DocumentList from "@/components/DocumentList";

const guidelineYears = [
  { year: "2026-27", folder: "SNA202627", tone: "current" },
  { year: "2025-26", folder: "SNA202526", tone: "previous" },
  { year: "2024-25", folder: "SNA202425", tone: "archive" },
] as const;

export default async function GuidelinesPage() {
  const groups = await Promise.all(guidelineYears.map(async ({ year, folder, tone }) => {
    const relativePath = path.join("SNA", folder, "Guidelines");
    const directory = path.join(process.cwd(), "public/files", relativePath);
    const names = await readdir(directory);
    const items = names
      .filter((name) => name.toLowerCase().endsWith(".pdf"))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({
        name: name.replace(/\.pdf$/i, ""),
        href: `/files/${relativePath.replaceAll(path.sep, "/")}/${name}`,
      }));
    return { year, tone, items };
  }));

  return (
    <div className="resource-page">
      <header className="resource-page-heading">
        <span className="eyebrow">SAMAGRA SHIKSHA · REFERENCE</span>
        <h1>Samagra Shiksha SNA <em>guidelines.</em></h1>
        <p>Browse guidance by year, with direct viewing and download links for current and archived documents.</p>
      </header>

      <div className="resource-year-grid">
        {groups.map(({ year, tone, items }) => (
          <section className={`resource-year resource-year-${tone}`} key={year}>
            <div className="resource-year-heading">
              <span className="resource-year-label">GUIDELINES</span>
              <h2>{year}</h2>
              <span className="resource-count">{String(items.length).padStart(2, "0")} files</span>
            </div>
            <DocumentList items={items} />
          </section>
        ))}
      </div>

      <section className="resource-year resource-year-current" style={{ marginTop: 32 }}>
        <div className="resource-year-heading">
          <span className="resource-year-label">ACTIVITY-WISE</span>
          <h2>2026-27 guidelines by activity</h2>
          <span className="resource-count">{String(activities.length).padStart(2, "0")} items</span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "0 6px" }}>
            <thead>
              <tr>
                <th align="left" style={{ padding: 8 }}>Budget head</th>
                <th align="left" style={{ padding: 8 }}>Component</th>
                <th align="left" style={{ padding: 8 }}>Sub component</th>
                <th align="left" style={{ padding: 8 }}>Activity</th>
                <th align="left" style={{ padding: 8 }}>Guideline</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((a, i) => (
                <tr key={i} style={{ background: "var(--glass-surface)" }}>
                  <td style={{ padding: 10, borderRadius: "12px 0 0 12px" }}>{a.budgetHead}</td>
                  <td style={{ padding: 10 }}>{a.component}</td>
                  <td style={{ padding: 10 }}>{a.sub}</td>
                  <td style={{ padding: 10 }}>{a.activity}</td>
                  <td style={{ padding: 10, borderRadius: "0 12px 12px 0" }}>
                    {a.pdf ? (
                      <a href={`/files/SNA/SNA202627/Guidelines/${a.pdf}`} target="_blank" rel="noreferrer">View</a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

const activities = [
  { budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Financial Support for Resource Persons (Existing) (C2713)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Office Expenses/Contigencies for School (Existing) (C2717)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Raw Material grant for new school per course (Existing ) (C2714)", pdf: "Vocational School Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Cost of providing Hands Training Students (Existing) (C2715) - Industrial Tour", pdf: "Vocational School Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Introduction of Vocational Education at Secondary & Higher Secondary", sub: "Recurring support VE - Existing", activity: "Cost of providing Hands Training Students (Existing) (C2715) - OJT", pdf: "Vocational School Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Composite School Grant", sub: "Annual Grant (Up to Highest Class X or XII)", activity: "Composite School Grant - Elementary (75%)", pdf: "Composite School Grant Guideline 2026-27_1782375114696.pdf" },
  { budgetHead: "2202021130101", component: "Composite School Grant", sub: "Annual Grant (Up to Highest Class X or XII)", activity: "Composite School Grant - Secondary (75%)", pdf: "Composite School Grant Guideline 2026-27_1782375114696.pdf" },
  { budgetHead: "2202021130101", component: "Media and Community Mobilization", sub: "Community Mobilization (Secondary)", activity: "SDMC Training", pdf: "SMC Guideline 2026-27 SMSA.pdf" },
  { budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Stipend Allowance 9-12", pdf: "Stipend For Girls Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Transport Allowance 9-12", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Provision for Children with Special Needs (CWSN) - Recurring", sub: "Inclusive Education (Student Oriented Components) (upto Highest Class X or XII)", activity: "Escort Allowance 9-12", pdf: "Escort Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "Community Connect", pdf: "Community Connecting Program SAMAGRA MGGS Guideline _1783616314661.pdf" },
  { budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "Cleaning Resources", pdf: null },
  { budgetHead: "2202011130101", component: "Support at pre-school level", sub: "Pre-Primary (Recurring)", activity: "BAL MELA", pdf: "ECCE Day Bal MELA GUAIDELINE SAMAGRA 2026-27 (3) (2)_1787651229366.pdf" },
  { budgetHead: "2202021130101", component: "Special Project for Equity", sub: "Project - Girls Empowerment (Secondary)", activity: "MHHM CORNER SECONDARY", pdf: null },
  { budgetHead: "2202021130101", component: "Special Project for Equity", sub: "Project - Girls Empowerment (Secondary)", activity: "KISHORI MELA SECONDARY", pdf: null },
  { budgetHead: "2202011130101", component: "RTE Entitlements", sub: "Community Mobilization", activity: "SMC Training", pdf: "SMC Guideline 2026-27 SMSA.pdf" },
  { budgetHead: "2202011130101", component: "Kasturba Gandhi Balika Vidyalaya (KGBV)", sub: "Special Projects for Equity (Elementary)", activity: "KISHORI MELA ELEMENTARY", pdf: null },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "RESOURCE ROOM", pdf: "Assistive Devices  Equipments and TLM  2026-27 SMSA_1785514850642.pdf" },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "PARENTS COUNSELLING", pdf: "Parental Counseling Guideline 2026-27 SMSA_1786348920975.pdf" },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "READER ALLOWANCE 1-8", pdf: "Reader Allowance Guideline  2026-27.pdf" },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "STIPEND ALLOWANCE 1--8", pdf: "Stipend For Girls Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "TRANSPORT ALLOWANCE 1-8", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202011130101", component: "Inclusive Education ELEMENTARY", sub: "Provision for Children with Special Needs (CWSN) ELE", activity: "ESCORT ALLOWANCE 1-8", pdf: "Escort Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202021130102", component: "Access & Retention", sub: "Transport and Escort Facilities (SEC)", activity: "TRANSPORT VOUCHER 9-10", pdf: "Transport Allowance Guideline 2026-27.pdf" },
  { budgetHead: "2202021130101", component: "Quality Components (Secondary and Sr. Secondary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Secondary)", activity: "PRABAL PROGRAM", pdf: null },
  { budgetHead: "2202021130101", component: "Quality Components (Secondary and Sr. Secondary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Secondary)", activity: "EK BHARAT SHRESTH BHARAT SECONDARY", pdf: "Ek Bharat Shresth Bharat Guideline 2026-27.pdf" },
  { budgetHead: "2202011130101", component: "Quality Components (Elementary)", sub: "Funds for Quality (LEP, Innovation, Guidance etc.(Elementary)", activity: "EK BHARAT SHRESTH BHARAT ELEMENTARY", pdf: "Ek Bharat Shresth Bharat Guideline 2026-27.pdf" },
];
