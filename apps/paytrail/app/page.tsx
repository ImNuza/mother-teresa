import { ModeBadge } from "@/components/ModeBadge";

export default function Home() {
  return (
    <main className="shell">
      <div className="mark">
        Pay<span>Trail</span>
      </div>
      <ModeBadge />
      <p>Check your pay. Photo your IPA, payslip, time card and bank message.</p>
      <p className="num num-xl">S$0.00</p>
      <p>Skeleton page. The real screens come next.</p>
    </main>
  );
}
