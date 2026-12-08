"use client";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { processQueue, startChat } from "@/lib/flow";
import { LANGS } from "@/lib/i18n";
import { clearQueue } from "@/lib/queue";
import { resetRecord, setState, useStore } from "@/lib/store";
import { useOnline, useT } from "./bits";
import { Chat } from "./Chat";
import { ClaimView } from "./ClaimView";
import { HoursView } from "./HoursView";
import { ModeBadge } from "./ModeBadge";
import { PayCardView } from "./PayCardView";
import { PaydayView } from "./PaydayView";

export type View = "chat" | "pay-card" | "hours" | "payday" | "claim" | "evidence";

const TABS: { view: View; href: string; key: "nav.chat" | "nav.payCard" | "nav.hours" | "nav.payday" | "nav.claim" }[] = [
  { view: "chat", href: "/", key: "nav.chat" },
  { view: "pay-card", href: "/pay-card", key: "nav.payCard" },
  { view: "hours", href: "/hours", key: "nav.hours" },
  { view: "payday", href: "/payday", key: "nav.payday" },
  { view: "claim", href: "/claim", key: "nav.claim" },
];

function Panel({ view, children }: { view: View; children?: ReactNode }) {
  switch (view) {
    case "pay-card":
      return <PayCardView />;
    case "hours":
      return <HoursView />;
    case "claim":
      return <ClaimView />;
    case "evidence":
      return <section className="view">{children}</section>;
    default:
      return <PaydayView />;
  }
}

export function AppShell({ view, children }: { view: View; children?: ReactNode }) {
  const s = useStore();
  const { t } = useT();
  const online = useOnline();

  useEffect(() => {
    startChat();
    void processQueue();
    const on = () => void processQueue();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, []);
  useEffect(() => {
    document.documentElement.lang = s.lang;
  }, [s.lang]);

  const panelView: View = view === "chat" ? "payday" : view;
  return (
    <div className={`app view-${view}`} data-lang={s.lang}>
      <header className="top no-print">
        <Link href="/" className="mark">
          Pay<span>Trail</span>
        </Link>
        <div className="top-right">
          <Link href="/evidence#staff" className="staff-link">
            {t("nav.staffShort")}
          </Link>
          <ModeBadge />
          {!online ? <span className="offline-pill">Offline</span> : null}
        </div>
        <div className="langs">
          {LANGS.map((l) => (
            <button key={l.id} className={`lang ${s.lang === l.id ? "is-on" : ""}`} lang={l.id} onClick={() => setState((x) => ({ ...x, lang: l.id }))}>
              {l.name}
            </button>
          ))}
        </div>
      </header>

      <div className="stage">
        <div className="col-chat">
          <Chat />
        </div>
        <div className="col-panel">
          <nav className="side-tabs no-print">
            {TABS.slice(1).map((tab) => (
              <Link key={tab.view} href={tab.href} className={`side-tab ${panelView === tab.view ? "is-on" : ""}`}>
                {t(tab.key)}
              </Link>
            ))}
            <button
              className="side-tab reset"
              onClick={() => {
                if (window.confirm("Delete this record from this device and start again?")) {
                  resetRecord();
                  void clearQueue();
                  startChat();
                }
              }}
            >
              {t("btn.reset")}
            </button>
          </nav>
          <div className="panel-body">
            <Panel view={panelView}>{children}</Panel>
          </div>
        </div>
      </div>

      <nav className="tabbar no-print">
        {TABS.map((tab) => (
          <Link key={tab.view} href={tab.href} className={`tab ${view === tab.view ? "is-on" : ""}`}>
            <span className={`tab-icon i-${tab.view}`} />
            {t(tab.key)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
