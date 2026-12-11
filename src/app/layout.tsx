import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";

const police = Manrope({ subsets: ["latin"], variable: "--police-texte", display: "swap" });

export const metadata: Metadata = {
  title: "COM'HUGO GESTION WEB",
  description: "Gestion des sites, prestations et renouvellements de Com'Hugo",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#110020" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={police.variable}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
