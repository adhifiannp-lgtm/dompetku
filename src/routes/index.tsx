import { createFileRoute } from "@tanstack/react-router";
import { HomeScreen } from "@/components/money/home";
import { Shell } from "@/components/money/shell";

export const Route = createFileRoute("/")({
  component: () => (
    <Shell>
      <HomeScreen />
    </Shell>
  ),
});
