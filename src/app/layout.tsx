import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from '@/components/providers';

const jakarta = localFont({
  src: [
    { path: "../assets/fonts/PlusJakartaSans-Regular.ttf", weight: "400" },
    { path: "../assets/fonts/PlusJakartaSans-SemiBold.ttf", weight: "600" },
  ],
  variable: "--font-jakarta",
  display: "swap",
});
const playfair = localFont({
  src: [
    { path: "../assets/fonts/PlayfairDisplay-Medium.ttf", weight: "500" },
    { path: "../assets/fonts/PlayfairDisplay-SemiBold.ttf", weight: "600" },
  ],
  variable: "--font-playfair",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Delisoy · Staff workspace",
  icons: { icon: { url: "/images/branding/icon.png", type: "image/png" } },
  description:
    "A calmer workspace for Delisoy bazaar orders, preparation, and pickup.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${jakarta.variable} ${playfair.variable}`}>
      <body className="bg-background font-sans text-foreground antialiased selection:bg-sage/50">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
