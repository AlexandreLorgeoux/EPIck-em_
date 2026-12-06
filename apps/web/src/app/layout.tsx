import type { Metadata } from "next";
import { Archivo, Atkinson_Hyperlegible } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/shell/app-shell";
import { SessionSidebar } from "@/components/shell/session-sidebar";
import { SIDEBAR_SCRIPT } from "@/components/shell/sidebar-collapse";
import { ToastProvider } from "@/components/toast/toast-provider";
import { AuthProvider } from "@/lib/auth/auth-provider";

// The two fonts of the charter, served by the site itself (next/font):
// Archivo with its width axis for the 125 % titles, Atkinson Hyperlegible
// for text
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});
const atkinson = Atkinson_Hyperlegible({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Oracup", template: "%s · Oracup" },
  description: "Tournois et pronostics en direct",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The head script may mark <html> before React hydrates
    <html
      lang="fr"
      className={`${archivo.variable} ${atkinson.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Restores the collapsed sidebar before the first paint */}
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />
      </head>
      <body>
        <ToastProvider>
          <AuthProvider>
            <AppShell sidebar={<SessionSidebar />}>{children}</AppShell>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
