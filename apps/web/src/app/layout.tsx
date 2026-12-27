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
import { getLiveCurriculum } from "@/lib/curriculum-service";
import { getLivePrinciples } from "@/lib/principles-service";
import { buildSearchCorpus } from "@/lib/search";
import { canonicalUrl, serializeJsonLd, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ShipMap — Applied Software & AI Engineering Roadmap",
    template: "%s | ShipMap",
  },
  description:
    "Open-source, project-driven engineering roadmap and in-browser WASM Focus Studio grounded in vetted human-authored books, RFCs, specifications, and production codebases. AI does not teach.",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: ["/icon.svg"],
  },
  openGraph: {
    type: "website",
    siteName: "ShipMap",
    url: SITE_URL,
    title: "ShipMap — Applied Software & AI Engineering Roadmap",
    description:
      "AI does not teach on ShipMap. Build real projects across 10 engineering tracks with human sources, WASM Focus Studio, and FSRS spaced repetition.",
  },
  twitter: {
    card: "summary_large_image",
    title: "ShipMap — Applied Software & AI Engineering Roadmap",
    description:
      "Project-driven engineering roadmap with 10 active tracks, vetted human sources, and in-browser WASM Focus Studio.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      name: "ShipMap",
      url: SITE_URL,
      description:
        "Open-source, project-driven roadmap for applied software and AI engineering grounded in human-authored sources.",
      license: "https://creativecommons.org/licenses/by/4.0/",
      inLanguage: "en",
    },
    {
      "@type": "EducationalOrganization",
      name: "ShipMap",
      url: SITE_URL,
      sameAs: ["https://github.com/AbhishekNaik1112/ShipMap"],
      logo: canonicalUrl("/icon.svg"),
    },
  ],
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [curriculum, principles] = await Promise.all([
    getLiveCurriculum(),
    getLivePrinciples(),
  ]);
  const searchEntries = buildSearchCorpus(curriculum, principles);

  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(SITE_JSON_LD) }}
        />
      </head>
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        <SiteHeader searchEntries={searchEntries} />
        {children}
      </body>
    </html>
  );
}
