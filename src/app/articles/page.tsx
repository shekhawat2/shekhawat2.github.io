import Link from 'next/link';
import { getAllMdxFiles } from '@/lib/mdx';

export default function MdxIndexPage() {
  const files = getAllMdxFiles();

  return (
    <ul className="text-left max-w-none grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-0 font-[family-name:var(--font-geist-sans)]">
      <li className="text-lg font-bold mb-2 flex gap-2">
        <span className="text-gray-400 w-6 text-right">1.</span>
        <Link
          href="/articles/service-length-calculator"
          className="text-blue-600 hover:underline"
        >
          Service Length Calculator
        </Link>
      </li>
      <li className="text-lg font-bold mb-2 flex gap-2">
        <span className="text-gray-400 w-6 text-right">2.</span>
        <Link
          href="/articles/gratuity-calculator"
          className="text-blue-600 hover:underline"
        >
          Gratuity Calculator
        </Link>
      </li>
      {files.map((file, index) => (
        <li key={file.slug} className="text-lg font-bold mb-2 flex gap-2">
          <span className="text-gray-400 w-6 text-right">{index + 3}.</span>
          <Link
            href={`/articles/${file.slug}`}
            className="text-blue-600 hover:underline"
          >
            {file.title}
          </Link>
        </li>
      ))}
    </ul>
  );  
}
