import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const TransactionsScreen = loadScreen(() => import("@/components/money/transactions").then((mod) => mod.TransactionsScreen));

export const Route = createFileRoute("/tx")({
  component: () => (
    <Shell>
      <TransactionsScreen />
    </Shell>
  ),
});
