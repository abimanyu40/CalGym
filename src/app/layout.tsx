import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { CalGymProvider } from "@/lib/store";

export const metadata: Metadata = {
  title: {
    default: "CalGym | Calorie & Gym Tracker PWA",
    template: "%s | CalGym",
  },
  description:
    "Open-source calorie, macro, and gym workout tracker PWA with AI meal photo analysis.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CalGym",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

// R-39: Never block zoom with user-scalable=no or maximum-scale=1
export const viewport: Viewport = {
  themeColor: "#C2410C",
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading request headers lets Next.js attach the per-request CSP nonce to hydration scripts.
  await headers();
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <CalGymProvider>{children}</CalGymProvider>
      </body>
    </html>
  );
}
