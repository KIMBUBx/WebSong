import type { Metadata } from "next";
import { Kanit } from "next/font/google";
import "./globals.css";

const kanit = Kanit({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-kanit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AngpaoDB — ระบบฐานข้อมูลรับซอง TrueMoney Wallet & API Gateway",
  description:
    "ระบบรับซองของขวัญ TrueMoney Angpao พร้อมฐานข้อมูลตรวจสอบประวัติ ป้องกันซองซ้ำ และ API v1 Gateway",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={kanit.variable}>
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased selection:bg-orange-500/30 selection:text-orange-200">
        {children}
      </body>
    </html>
  );
}
