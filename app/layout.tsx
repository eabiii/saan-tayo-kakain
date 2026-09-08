import type { Metadata, Viewport } from "next";
import { Lexend, Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { IdentityProvider } from "@/components/auth/identity-provider";
import { AppNav } from "@/components/ui/app-nav";

// Self-hosted and subset by next/font. Two families are unbudgeted against
// PLAN.md §7 — measure before Phase 8.
const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

const beVietnamPro = Be_Vietnam_Pro({
  variable: "--font-be-vietnam-pro",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Saan Tayo Kakain",
  description: "Isang kainan. Walang debate.",
};

export const viewport: Viewport = {
  themeColor: "#4b2279",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${lexend.variable} ${beVietnamPro.variable}`}>
      <body>
        <AppNav />
        <IdentityProvider>{children}</IdentityProvider>
      </body>
    </html>
  );
}
