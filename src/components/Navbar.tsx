import Link from "next/link";

const links = [
  { href: "/articles", label: "Articles" },
  { href: "/content", label: "Content" },
  { href: "/gdrive", label: "Gdrive" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export default function Navbar() {
  return (
    <nav className="w-full px-4 py-3 flex justify-between items-center bg-white dark:bg-black shadow-md">
      <Link className="text-xl font-bold" href="/">
        Anand
      </Link>
      <div className="space-x-4">
        {links.map(({ href, label }) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
