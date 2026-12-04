import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { notFound } from 'next/navigation';
import { MDXRemote } from 'next-mdx-remote/rsc';
import remarkGfm from 'remark-gfm';
import Image from 'next/image';
import type { ComponentProps } from 'react';

export async function generateStaticParams() {
  const dir = path.join(process.cwd(), 'src/app/articles');
  const files = fs.readdirSync(dir).filter(file => file.endsWith('.mdx'));

  return files.map(file => ({
    slug: file.replace(/\.mdx$/, ''),
  }));
}

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const filePath = path.join(process.cwd(), 'src/app/articles', `${slug}.mdx`);

  if (!fs.existsSync(filePath)) {
    notFound();
  }

  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const { content, data } = matter(fileContent);

  const components = {
    img: ({ src, alt }: ComponentProps<"img">) => (
      <Image
        src={typeof src === "string" ? src : ""}
        alt={alt || ''} 
        width={800} 
        height={600} 
        sizes="(max-width: 768px) 100vw, 800px"
        className="w-full h-auto mb-6 rounded-lg" 
      />
    ),
    table: ({ children }: ComponentProps<"table">) => (
      <div className="overflow-x-auto my-4">
        <table className="border-collapse border border-gray-300 dark:border-gray-600 min-w-full">{children}</table>
      </div>
    ),
    thead: ({ children }: ComponentProps<"thead">) => (
      <thead className="bg-gray-100 dark:bg-gray-800">{children}</thead>
    ),
    tbody: ({ children }: ComponentProps<"tbody">) => (
      <tbody>{children}</tbody>
    ),
    tr: ({ children }: ComponentProps<"tr">) => (
      <tr className="border-b border-gray-300 dark:border-gray-600">{children}</tr>
    ),
    th: ({ children }: ComponentProps<"th">) => (
      <th className="border border-gray-300 dark:border-gray-600 px-2 sm:px-4 py-2 text-left font-semibold text-black dark:text-white whitespace-nowrap text-xs sm:text-sm">{children}</th>
    ),
    td: ({ children }: ComponentProps<"td">) => (
      <td className="border border-gray-300 dark:border-gray-600 px-2 sm:px-4 py-2 text-black dark:text-white text-xs sm:text-sm">{children}</td>
    ),
  };

  return (
    <article className="max-w-none w-full">
      <h1 className="text-3xl font-bold mb-6">{data.title || slug}</h1>
      <MDXRemote source={content} options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }} components={components} />
    </article>
  );
}
