// Top app bar, fixed to the top of every screen: the app's name (links home), the main
// links and the theme button. The page keeps room under it (globals.css). Left out when
// a keepsake page is printed.
// "My recipes" is shown to everyone; that page asks for sign-in when it needs to.
import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function AppBar() {
  return (
    <header className="app-bar screen-only">
      <Link className="app-bar-title" href="/">
        Heirloom
      </Link>
      <nav aria-label="Main">
        <Link href="/recipes">My recipes</Link>
      </nav>
      <ThemeToggle />
    </header>
  );
}
