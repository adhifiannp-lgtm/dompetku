import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const BudgetsScreen = loadScreen(() => import("@/components/money/budgets").then((mod) => mod.BudgetsScreen));

export const Route = createFileRoute("/budget")({
  component: BudgetLayout,
});

function BudgetLayout() {
  const nested = useRouterState({ select: (state) => state.location.pathname !== "/budget" });
  return <Shell>{nested ? <Outlet /> : <BudgetsScreen />}</Shell>;
}
