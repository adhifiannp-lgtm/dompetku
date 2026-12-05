import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const CategoriesScreen = loadScreen(() => import("@/components/money/categories").then((mod) => mod.CategoriesScreen));

export const Route = createFileRoute("/categories")({
  component: () => (
    <Shell>
      <CategoriesScreen />
    </Shell>
  ),
});
