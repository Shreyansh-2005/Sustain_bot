import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SustainAI — AI-Powered Sustainability Intelligence & Research",
  description:
    "Conversational AI assistant specializing in sustainability, lifecycle assessment (LCA), emissions, circular materials, and environmental research.",
  keywords: [
    "Sustainability",
    "Lifecycle Assessment",
    "LCA",
    "Carbon Emissions",
    "Circular Economy",
    "Greenhouse Gas Protocol",
    "Clean Tech",
    "Environmental Science",
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 antialiased overflow-hidden">
        {children}
      </body>
    </html>
  );
}
