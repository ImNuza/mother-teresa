import { DeskApp } from "@/components/desk/DeskApp";
import { loadGate } from "@/lib/desk/gate";

export const dynamic = "force-dynamic";

export default function DeskPage() {
  return <DeskApp gate={loadGate()} />;
}
