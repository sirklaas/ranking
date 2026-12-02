import type { Metadata } from "next";
import "./globals.css";
import "../../rankingengine/branding/fonts.css";

export const metadata: Metadata = {
  title: "Ranking the Starzzz",
  description: "Interactive voting and ranking game show platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="nl" suppressHydrationWarning>
      <body
        className="antialiased"
        style={{ fontFamily: '"Barlow Semi Condensed", "Barlow", sans-serif' }}
      >
        {children}
      </body>
    </html>
  );
}
