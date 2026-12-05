import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const ComposerScreen = loadScreen(() => import("@/components/money/composer").then((mod) => mod.ComposerScreen));

export const Route = createFileRoute("/add")({
  validateSearch: (search: Record<string, unknown>): { edit: string } => ({
    edit: typeof search.edit === "string" ? search.edit : "",
  }),
  component: () => (
    <Shell>
      <ComposerScreen />
    </Shell>
  ),
});
