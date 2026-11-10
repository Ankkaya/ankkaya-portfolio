import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ankkaya — Portfolio",
  description: "Ankkaya 的个人作品集与自我介绍。",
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
      <body className="antialiased">{children}</body>
    </html>
  );
}
