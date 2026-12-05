import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const RecurringScreen = loadScreen(() => import("@/components/money/recurring").then((mod) => mod.RecurringScreen));

export const Route = createFileRoute("/recurring")({
  component: () => (
    <Shell>
      <RecurringScreen />
    </Shell>
  ),
});
