export default function AboutPage() {
  return (
    <div className="min-h-screen p-8 sm:p-20 font-[family-name:var(--font-geist-sans)] flex flex-col items-center sm:items-start text-center sm:text-left">
      <h1 className="text-4xl font-bold mb-6">About</h1>
      <div className="max-w-2xl space-y-6">
        <div>
          <h2 className="text-2xl font-semibold mb-2">Professional Information</h2>
          <div className="space-y-3 text-lg">
            <p>
              <span className="font-semibold">Name:</span> Anand Singh Shekhawat
            </p>
            <p>
              <span className="font-semibold">Link No:</span> 128226
            </p>
            <p>
              <span className="font-semibold">Present Post:</span> Junior Accountant
            </p>
            <p>
              <span className="font-semibold">Posting Place:</span> CBEO, SMSA Rajasthan School Education Council SSA, Kotputli
            </p>
            <p>
              <span className="font-semibold">Mobile:</span> 9549930031
            </p>
          </div>
        </div>
        <div>
          <p className="text-lg">
            Passionate about building clean, minimal web experiences with modern tools like Next.js, Tailwind, and Framer Motion.
          </p>
        </div>
      </div>
    </div>
  );
}