import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Noto_Serif_Thai } from "next/font/google";
import "./globals.css";

const sans = Noto_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "700"], variable: "--font-sans" });
const serif = Noto_Serif_Thai({ subsets: ["thai", "latin"], weight: ["500", "600", "700"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "สงครามจอกศักดิ์สิทธิ์ · กรุงเทพฯ",
  description: "เกมเล่นตามบทบาทสงครามจอกศักดิ์สิทธิ์ในประเทศไทย เล่นกับเพื่อนแบบเฟสละวัน มี AI เป็นผู้คุมเกม",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0d17" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
