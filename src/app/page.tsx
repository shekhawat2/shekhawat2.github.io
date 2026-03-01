import Image from "next/image";
import Link from "next/link";
import { getHomepageArticles } from "@/lib/mdx";

export default function Home() {
  const articles = getHomepageArticles();

  return (
    <div className="flex flex-col items-center min-h-screen px-4 py-16 sm:px-20 sm:py-32 font-[family-name:var(--font-geist-sans)]">
      <main className="flex flex-col items-center gap-8 w-full">
        <Image
          className="dark:invert"
          src="/anand.svg"
          alt="Anand logo"
          width={180}
          height={38}
          priority
        />
        
        {articles.length > 0 && (
          <div className="mt-16 w-full">
            <h2 className="text-2xl font-bold mb-6 text-center">Featured Articles</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-0 mx-auto w-full sm:pl-4">
              {articles.map((article, index) => (
                <li
                  key={article.slug}
                  className={`text-lg font-bold flex ${index % 2 !== 0 ? 'justify-start' : ''}`}
                >
                  <div className="inline-flex items-start gap-3">
                    <span className="text-gray-400 w-6 text-right flex-shrink-0">{index + 1}.</span>
                    <Link
                      href={`/articles/${article.slug}`}
                      className={`text-blue-600 hover:underline break-words ${index % 2 !== 0 ? 'text-left' : ''}`}
                    >
                      {article.title}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
