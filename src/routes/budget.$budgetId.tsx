import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";

const BudgetDetail = loadScreen(() => import("@/components/money/budgets").then((mod) => mod.BudgetDetail));

export const Route = createFileRoute("/budget/$budgetId")({
  component: function BudgetRoute() {
    const { budgetId } = Route.useParams();
    return <BudgetDetail budgetId={budgetId} />;
  },
});
