import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { ToastProvider } from "@/components/providers/toast";
import { DataProvider } from "@/components/providers/data";

export const metadata: Metadata = {
  title: {
    default: "Viral Hub · Central de Reels multi-conta",
    template: "%s · Viral Hub",
  },
  description:
    "Centralize contas do Instagram, organize sua biblioteca de vídeos, agende e acompanhe publicações com a API oficial da Meta.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#07080b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <DataProvider>
          <ToastProvider>{children}</ToastProvider>
        </DataProvider>
      </body>
    </html>
  );
}
