import type { Metadata } from "next";
import "./desk.css";

export const metadata: Metadata = {
  title: "PayTrail desk: what each worker is owed",
  description: "Batch mode for case officers. Load many workers' pay documents and get what each one is owed.",
};

export default function DeskLayout({ children }: { children: React.ReactNode }) {
  return <div className="desk">{children}</div>;
}
