import fs from "fs";
import path from "path";

export default function SnaPage() {
  const filesDirectory = path.join(process.cwd(), "public/files/SNA2025/KTPSanctions");
  const formatsDirectory = path.join(process.cwd(), "public/files/SNA2025/Guidelines");
  const fileNames = fs.readdirSync(filesDirectory);
  const formatsNames = fs.readdirSync(formatsDirectory);
  const pdfFiles = fileNames.filter((file) => file.endsWith(".pdf"));
  const formatsFiles = formatsNames.filter((file) => file.endsWith(".pdf"));

  return (
    <div className="flex-grow p-8 sm:p-20 font-[family-name:var(--font-geist-sans)] items-center">
      <h1 className="text-2xl font-bold mb-4 border-b">SNA 2025 Orders</h1>
      <h2 className="text-xl font-bold mb-2">CBEO Kotputli Sanction Orders</h2>
      <ul className="space-y-4 pb-2 mb-2 border-b">
        {pdfFiles.map((file, index) => (
          <li
            key={index}
            className="flex items-center justify-between gap-4 border p-4 rounded-lg shadow-md ms-4"
          >
            <span className="text-base font-medium break-words max-w-[60%]">
              {file.replace(/\.pdf$/, '')}
            </span>
            <div className="flex gap-2">
              <a
                href={`/files/SNA2025/KTPSanctions/${file}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 text-white bg-blue-600 hover:bg-blue-700 rounded-md text-xs"
              >
                View
              </a>
              <a
                href={`/files/SNA2025/KTPSanctions/${file}`}
                download
                className="px-3 py-1 text-blue-600 border border-blue-600 hover:bg-blue-50 rounded-md text-xs"
              >
                Download
              </a>
            </div>
          </li>
        ))}
      </ul>
      <h2 className="text-xl font-bold mb-2">Guidelines</h2>
      <ul className="space-y-4 pb-2 mb-2 border-b">
        {formatsFiles.map((file, index) => (
          <li
            key={index}
            className="flex items-center justify-between gap-4 border p-4 rounded-lg shadow-md ms-4"
          >
            <span className="text-base font-medium break-words max-w-[60%]">
              {file.replace(/\.pdf$/, '')}
            </span>
            <div className="flex gap-2">
              <a
                href={`/files/SNA2025/Guidelines/${file}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 text-white bg-blue-600 hover:bg-blue-700 rounded-md text-xs"
              >
                View
              </a>
              <a
                href={`/files/SNA2025/Guidelines/${file}`}
                download
                className="px-3 py-1 text-blue-600 border border-blue-600 hover:bg-blue-50 rounded-md text-xs"
              >
                Download
              </a>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
