import type { Metadata } from "next";
import "./project.css";

export const metadata: Metadata = {
  title: "PayTrail project view: salary assurance for the main contractor",
  description: "Each subcontractor's pay status on one project, with reasons and the pay workers first protocol.",
};

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  return <div className="proj">{children}</div>;
}
