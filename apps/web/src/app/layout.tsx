import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/500.css";
import "@fontsource/newsreader/400-italic.css";
import "@/styles/globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurriculum } from "@/lib/content";
import { buildSearchCorpus } from "@/lib/search";

export const metadata: Metadata = {
  title: {
    default: "ShipMap — Applied Software & AI Engineering Roadmap",
    template: "%s | ShipMap",
  },
  description:
    "Open-source, project-driven engineering roadmap grounded in human-authored books, RFCs, specifications, and production codebases.",
};

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var t = localStorage.getItem('shipmap-theme');
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const curriculum = getCurriculum();
  const searchEntries = buildSearchCorpus(curriculum);

  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        <SiteHeader searchEntries={searchEntries} />
        {children}
      </body>
    </html>
  );
}
