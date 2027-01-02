// Top app bar, fixed to the top of every screen: the app's name (links home), the main
// links, the theme button and, while signed in, the account button. The page keeps room
// under it (globals.css). Left out when a keepsake page is printed.
// "My recipes" is shown to everyone; that page asks for sign-in when it needs to.
// The session is read here, on the server, on every page; only the visitor's own address
// goes to the browser.
import Link from "next/link";
import { findEmail } from "../lib/email-codes";
import { getSession } from "../lib/session";
import { AccountMenu } from "./account-menu";
import { ThemeToggle } from "./theme-toggle";

export async function AppBar() {
  const session = await getSession();
  const email = session ? await findEmail(session.emailId) : null;

  return (
    <header className="app-bar screen-only">
      <Link className="app-bar-title" href="/">
        Heirloom
      </Link>
      <nav aria-label="Main">
        <Link href="/recipes">My recipes</Link>
      </nav>
      <ThemeToggle />
      {session && <AccountMenu email={email} />}
    </header>
  );
}
