import Link from "next/link";

const links = [
  { href: "/articles", label: "Articles" },
  { href: "/content", label: "Content" },
  { href: "/gdrive", label: "Gdrive" },
  { href: "/about", label: "About" },
];

export default function Navbar() {
  return (
    <nav className="w-[calc(100%+17px)] py-3 flex items-center bg-white dark:bg-black shadow-md border-b border-gray-200 dark:border-gray-800 box-border">
      <Link className="text-xl font-bold px-4" href="/">
        Anand
      </Link>
      <div className="flex items-center space-x-4 ml-auto">
        {links.map(({ href, label }) => (
          <Link key={href} href={href} className="pr-4">
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
