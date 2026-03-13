import Link from "next/link";
import Logo from "./Logo";

const links = [
  { href: "/articles", label: "Articles" },
  { href: "/content", label: "Content" },
  { href: "/gdrive", label: "Gdrive" },
  { href: "/feedback", label: "Feedback" },
  { href: "/about", label: "About" },
];

export default function Navbar() {
  return (
    <nav className="w-full px-4 py-3 flex justify-between items-center bg-white dark:bg-black shadow-md">
      <Link className="flex items-center gap-2.5 group" href="/">
        <Logo size={34} />
        <span className="text-xl font-bold tracking-tight">Anand</span>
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
