import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const appName = process.env.NEXT_PUBLIC_APP_NAME || "The Trial";

export const metadata: Metadata = {
  title: `${appName} — 15-Minute Technical Screening Arena`,
  description:
    "Timed 3-stage technical screening workspace featuring Canvas & Logic, in-browser SQLite WASM queries, and isolated JavaScript debugging.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
