import GdriveFilesList from "@/components/GdriveFilesList";
import { getGdriveFiles } from "@/lib/gdrive-files";

export const revalidate = 86400;
export const dynamic = "force-static";
export default async function GdrivePage() {
  const initialFiles = await getGdriveFiles();

  return (
    <div className="flex-grow p-2">
      <h1 className="mb-5 text-center bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500 bg-clip-text text-2xl font-extrabold text-transparent dark:from-emerald-300 dark:via-teal-200 dark:to-cyan-300 sm:mb-8 sm:text-4xl max-[1024px]:landscape:text-2xl">
        Google Drive Files
      </h1>

      <section className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 via-white to-cyan-50 p-4 shadow-lg shadow-teal-100 dark:border-teal-900/70 dark:from-teal-950 dark:via-slate-950 dark:to-cyan-950 dark:shadow-black/30 sm:p-6">
        <h2 className="mb-3 text-xl font-bold text-teal-700 dark:text-teal-300 sm:mb-4 sm:text-2xl max-[1024px]:landscape:text-xl">Available Files</h2>
        <GdriveFilesList initialFiles={initialFiles} />
      </section>
    </div>
  );
}
