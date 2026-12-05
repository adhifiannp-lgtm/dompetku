import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const AccountScreen = loadScreen(() => import("@/components/money/account").then((mod) => mod.AccountScreen));

export const Route = createFileRoute("/settings")({
  component: () => (
    <Shell>
      <AccountScreen />
    </Shell>
  ),
});
