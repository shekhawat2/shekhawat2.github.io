import Link from 'next/link';
import { getAllArticles } from '@/lib/mdx';

export default function MdxIndexPage() {
  const articles = getAllArticles().filter(article => !article.hidden);

  return (
    <ul className="text-left max-w-none grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-0 font-[family-name:var(--font-geist-sans)]">
      {articles.map((article, index) => (
        <li key={article.slug} className="text-lg font-bold mb-2 flex gap-2 items-start">
          <span className="text-gray-400 w-6 text-right flex-shrink-0">{index + 1}.</span>
          <Link
            href={`/articles/${article.slug}`}
            className="text-blue-600 hover:underline"
          >
            {article.title}
          </Link>
        </li>
      ))}
    </ul>
  );  
}
