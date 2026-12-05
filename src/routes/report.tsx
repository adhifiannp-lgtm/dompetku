import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const ReportsScreen = loadScreen(() => import("@/components/money/reports").then((mod) => mod.ReportsScreen));

export const Route = createFileRoute("/report")({
  component: () => (
    <Shell>
      <ReportsScreen />
    </Shell>
  ),
});
