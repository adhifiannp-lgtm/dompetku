import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";
import { Shell } from "@/components/money/shell";

const WalletsScreen = loadScreen(() => import("@/components/money/wallets").then((mod) => mod.WalletsScreen));

export const Route = createFileRoute("/wallets")({
  component: WalletsLayout,
});

function WalletsLayout() {
  const nested = useRouterState({ select: (state) => state.location.pathname !== "/wallets" });
  return <Shell>{nested ? <Outlet /> : <WalletsScreen />}</Shell>;
}
