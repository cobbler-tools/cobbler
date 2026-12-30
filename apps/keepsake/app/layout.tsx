import type { Metadata } from "next";
import { EB_Garamond, Inter } from "next/font/google";
import "./globals.css";

// Keepsake page fonts, served from this site (next/font downloads them at build time).
// Exposed as CSS variables; only the keepsake page uses them (see globals.css).
const keepsakeSerif = EB_Garamond({ subsets: ["latin"], style: ["normal", "italic"], display: "swap", variable: "--font-garamond" });
const keepsakeSans = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Keepsake · Cobbler",
  description: "Turn precious handwritten pages into book-worthy keepsakes for web and print.",
  robots: { index: false, follow: false }, // private test: keep it out of search engines
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${keepsakeSerif.variable} ${keepsakeSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
