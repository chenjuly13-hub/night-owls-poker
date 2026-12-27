import type { Metadata } from "next";
import "./globals.css";
import "@/app/table.css";
import "@/app/agent.css";
import "@/app/chips.css";
import "@/app/reports.css";
import "@/app/mobile.css";
import "@/app/finery.css";
import "@/app/salon.css";
import "@/app/felt.css";
import "@/app/social.css";
import "@/app/club.css";
import "@/app/celebration.css";
import "@/app/controls.css";

export const metadata: Metadata = {
  title: "夜猫德州 · Night Owls",
  description: "邀请好友和 Agent 同桌对战，或与本地 AI 练习。支持 2 至 8 人，仅使用虚拟筹码娱乐。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
import "@/app/backs.css";
import "@/app/oval.css";
import "@/app/show-cards.css";
import "@/app/sound.css";
import "@/app/seat-map.css";
import "@/app/room-layout.css";
