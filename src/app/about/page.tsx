export default function AboutPage() {
  const details = [
    { label: "Name", value: "Anand Singh Shekhawat" },
    { label: "Link No", value: "128226" },
    { label: "Present Post", value: "Junior Accountant" },
    { label: "Posting Place", value: "CBEO, SMSA Rajasthan School Education Council SSA, Kotputli" },
    { label: "Mobile", value: "9549930031" },
  ];
  const capabilities = [
    "Rajasthan service rules including Finance, Travel Allowance, Joining Time, and Pension Rules",
    "Samagra Shiksha SNA guidelines and CBEO Kotputli sanction orders",
    "Pay fixation calculators for 5th, 6th, and 7th Pay Commissions",
    "Tools for gratuity and pension calculation and service length computation",
    "Books, forms, and official formats for reference and download",
  ];

  return (
    <div className="about-page">
      <header className="resource-page-heading">
        <span className="eyebrow">THE PERSON BEHIND THE RESOURCE</span>
        <h1>About <em>the companion.</em></h1>
      </header>
      <div className="about-layout">
        <section className="about-profile">
          <span className="about-section-index">01 / PROFILE</span>
          <h2>Professional information</h2>
          <dl className="about-detail-list">
            {details.map(({ label, value }) => (
              <div className="about-detail-row" key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="about-project">
          <span className="about-section-index">02 / PURPOSE</span>
          <h2>About this site</h2>
          <p>This site is a one-stop resource portal for Rajasthan government employees — especially those working in school education and accounts departments.</p>
          <ul className="about-capabilities">
            {capabilities.map((capability, index) => (
              <li key={capability}>
                <span className="about-capability-index" aria-hidden="true">0{index + 1}</span>
                <span>{capability}</span>
                <span className="about-capability-mark" aria-hidden="true">↗</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
