// Landing page. The page picker is client-side only; sending the page to the server comes next.
import { PagePicker } from "./page-picker";

export default function Home() {
  return (
    <main>
      <h1>Take it to the cobbler.</h1>
      <p className="tagline">Precious handwritten pages in, book-worthy keepsakes out. Recipes first, letters and journals next.</p>

      <h2>How it works</h2>
      <ol className="steps">
        <li>Upload a photo or scan of the handwritten page.</li>
        <li>The cobbler reads the handwriting.</li>
        <li>You check it beside the original and fix anything it got wrong.</li>
        <li>Pick a layout and download it for the web or for print.</li>
      </ol>

      <PagePicker />
    </main>
  );
}
