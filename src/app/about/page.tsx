export default function AboutPage() {
  return (
    <div className="flex-grow p-2">
      <h1 className="mb-8 text-center bg-gradient-to-r from-rose-600 via-pink-500 to-fuchsia-500 bg-clip-text text-3xl font-extrabold text-transparent dark:from-rose-300 dark:via-pink-200 dark:to-fuchsia-300 sm:text-4xl max-[1024px]:landscape:text-3xl">
        About
      </h1>

      <div className="w-full space-y-6">
        <section className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-pink-50 p-6 shadow-lg shadow-rose-100 dark:border-rose-900/70 dark:from-rose-950 dark:via-slate-950 dark:to-pink-950 dark:shadow-black/30">
          <h2 className="mb-4 text-2xl font-bold text-rose-700 dark:text-rose-300">Professional Information</h2>
          <ul className="space-y-3">
            {[
              { label: "Name", value: "Anand Singh Shekhawat" },
              { label: "Link No", value: "128226" },
              { label: "Present Post", value: "Junior Accountant" },
              { label: "Posting Place", value: "CBEO, SMSA Rajasthan School Education Council SSA, Kotputli" },
              { label: "Mobile", value: "9549930031" },
            ].map(({ label, value }) => (
              <li
                key={label}
                className="flex flex-col gap-0.5 rounded-xl border border-rose-100 bg-white px-4 py-3 shadow-sm dark:border-rose-900/60 dark:bg-slate-900/90 sm:flex-row sm:gap-4"
              >
                <span className="min-w-[130px] text-sm font-semibold text-rose-600 dark:text-rose-300">{label}</span>
                <span className="text-base text-slate-800 dark:text-slate-100">{value}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-fuchsia-200 bg-gradient-to-br from-fuchsia-50 via-white to-purple-50 p-6 shadow-lg shadow-fuchsia-100 dark:border-fuchsia-900/70 dark:from-fuchsia-950 dark:via-slate-950 dark:to-purple-950 dark:shadow-black/30">
          <h2 className="mb-3 text-2xl font-bold text-fuchsia-700 dark:text-fuchsia-300">About This Site</h2>
          <p className="mb-3 text-base text-slate-700 dark:text-slate-300">
            This site is a one-stop resource portal for Rajasthan government employees — especially those working in school education and accounts departments.
          </p>
          <ul className="space-y-2 text-base text-slate-700 dark:text-slate-300">
            <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">–</span> Rajasthan service rules including Finance, Travel Allowance, Joining Time, and Pension Rules</li>
            <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">–</span> Samagra Shiksha SNA guidelines and CBEO Kotputli sanction orders</li>
            <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">–</span> Pay fixation calculators for 5th, 6th, and 7th Pay Commissions</li>
            <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">–</span> Tools for gratuity and pension calculation and service length computation</li>
            <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">–</span> Books, forms, and official formats for reference and download</li>
          </ul>
        </section>
      </div>
    </div>
  );
}