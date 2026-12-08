import { ModeBadge } from "@/components/ModeBadge";

export default function Home() {
  return (
    <main className="shell">
      <div className="mark">
        Fair<span>Screen</span>
      </div>
      <ModeBadge />
      <p>Test an AI screening prompt with matched CV pairs that differ in one thing.</p>
      <p className="num">gap 0.0 points (n = 0)</p>
      <p>Skeleton page. The real screens come next.</p>
    </main>
  );
}
