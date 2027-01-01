import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { LostChangesNotice } from "@/components/LostChangesNotice";
import { AuthProvider } from "@/hooks/useAuth";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Get a Clue",
  description: "Team clue game for live groups",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
        <LostChangesNotice />
      </body>
    </html>
  );
}
