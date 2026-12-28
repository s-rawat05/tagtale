import type { Metadata, Viewport } from "next";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/inter-tight/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tagtale — read the tags on any piece of clothing",
  description:
    "Photograph clothing tags, thrifted or new. Tagtale reads them, looks up the brand, finds the product, estimates the era and checks for red flags — with a source for every answer.",
};

export const viewport: Viewport = { themeColor: "#1a0a0e" };

const themeScript = `try{var t=localStorage.getItem("tagtale-theme");if(t==="blush")document.documentElement.dataset.theme="blush"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="ink" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
