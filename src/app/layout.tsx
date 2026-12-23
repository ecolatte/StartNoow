import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/common/providers";
import { getConfig } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const siteName = await getConfig("general.site_name", "StartNoow");
  return {
    title: {
      default: `${siteName} - The Intelligent OS for Business`,
      template: `%s - ${siteName}`,
    },
    description: "An Agentic AI team hub that combines Projects and Docs. The IDE for your team.",
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className={`font-sans font-normal antialiased`}>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
