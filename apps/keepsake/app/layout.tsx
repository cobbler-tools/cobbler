import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Keepsake · Cobbler",
  description: "Turn precious handwritten pages into book-worthy keepsakes for web and print.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
