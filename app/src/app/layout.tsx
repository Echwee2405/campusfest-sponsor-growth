import "./globals.css";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { Toast } from "@/components/Toast";
import { Copilot } from "@/components/Copilot";
import { load } from "@/lib/store";

export const metadata: Metadata = { title: "CampusFest Sponsor Growth Center", description: "Sponsorship analytics, pipeline and tasks for CampusFest Mumbai." };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const l = await load();
  const min = l.dataset.event.history_start.slice(0, 10);
  const max = l.defaultAsOf > "2026-12-31" ? l.defaultAsOf : "2026-12-31";
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <span className="brand">CampusFest Sponsor Growth Center</span>
            <Suspense><Nav defaultAsOf={l.defaultAsOf} min={min} max={max} /></Suspense>
          </div>
        </header>
        <main>{children}</main>
        <Toast />
        <Suspense><Copilot /></Suspense>
        <footer className="muted small" style={{ maxWidth: 1280, margin: "0 auto", padding: "0 16px 24px" }}>
          Built by Himavarsha · data: {l.workbookName}{l.isOriginal ? " (original)" : " (uploaded)"} · {l.appRecordCount} saved change(s) ·
          labels: <span className="tag tag-sourced">Sourced</span> from the workbook, <span className="tag tag-assumed">Assumed</span> planning inputs
        </footer>
      </body>
    </html>
  );
}
