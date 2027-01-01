// Home: what Heirloom is, and the way in.
// 1. Signed in: the library is home, so go straight to "My recipes".
// 2. Signed out: what it does, in four steps, and the email gate. After signing in the
//    page is read again on the server, which takes step 1.
import { redirect } from "next/navigation";
import { getSession } from "../lib/session";
import { keptNoun } from "../lib/templates";
import { SignIn } from "./recipes/sign-in";

export default async function Home() {
  const session = await getSession();
  if (session) redirect("/recipes");

  return (
    <main>
      <h1>Make a keepsake out of your family&apos;s heirlooms.</h1>

      <h2>How it works</h2>
      <ol className="steps">
        <li>Add photos of the handwritten pages.</li>
        <li>The cobbler reads each one.</li>
        <li>They&apos;re kept in your Heirloom.</li>
        <li>Fix anything, or print a keepsake, whenever you like.</li>
      </ol>

      <section className="picker">
        <SignIn noun={keptNoun} />
      </section>
    </main>
  );
}
