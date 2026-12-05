import { createFileRoute } from "@tanstack/react-router";
import { loadScreen } from "@/components/money/load";

const WalletForm = loadScreen(() => import("@/components/money/wallets").then((mod) => mod.WalletForm));

export const Route = createFileRoute("/wallets/$walletId")({
  component: function WalletRoute() {
    const { walletId } = Route.useParams();
    return <WalletForm walletId={walletId} />;
  },
});
