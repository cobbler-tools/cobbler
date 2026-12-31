import type { Metadata } from "next";
import { EB_Garamond, Inter } from "next/font/google";
import { themeScript } from "../lib/themes";
// App colours: the Material Theme Builder export, used as it came (.light and .dark).
import "./theme/css/light.css";
import "./theme/css/dark.css";
import "./globals.css";
import { AppBar } from "./app-bar";

// Keepsake page fonts, served from this site (next/font downloads them at build time).
// Exposed as CSS variables; only the keepsake page uses them (see globals.css).
const keepsakeSerif = EB_Garamond({ subsets: ["latin"], style: ["normal", "italic"], display: "swap", variable: "--font-garamond" });
const keepsakeSans = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Heirloom · Cobbler",
  description: "Make a keepsake out of your family's heirlooms: handwritten recipes turned into printable pages.",
  robots: { index: false, follow: false }, // private test: keep it out of search engines
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme class ("light" here) is corrected by the script below before first paint
    // (saved choice, or the device's setting), so React is told not to treat that change
    // as a mismatch.
    <html
      lang="en"
      className={`light ${keepsakeSerif.variable} ${keepsakeSans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppBar />
        {children}
      </body>
    </html>
  );
}
