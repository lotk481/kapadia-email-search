import type { Metadata } from "next";
import { Newsreader, Source_Sans_3 } from "next/font/google";
import { HISTORY_SHIM } from "@/lib/historyShim";
import "./globals.css";

const sans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source",
  display: "swap",
});

const serif = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kapadia Law — Matter Mail",
  description:
    "Read-only matter email search for the Law Offices of Tejas S. Kapadia, PC. Threads and a chronological log, most recent first.",
  robots: { index: false, follow: false },
  icons: { icon: [{ url: "/kapadia-email-search/icon.svg", type: "image/svg+xml" }] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <body className="bg-paper font-sans text-on-blue antialiased" suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: HISTORY_SHIM }} />
        {children}
      </body>
    </html>
  );
}
