import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { AppCache } from "@/components/money/app-cache";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { resolveShareHost } from "@/lib/og/share-host";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: async () => {
    let headerHost = "";
    if (import.meta.env.SSR) {
      try {
        const { getRequest } = await import("@tanstack/react-start/server");
        const request = getRequest();
        headerHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
      } catch {
        headerHost = "";
      }
    }
    const host = resolveShareHost(headerHost);
    const xBanner = host ? `https://${host}/x-banner.jpg` : "";
    const meta: Array<{ charSet: "utf-8" } | { name: string; content: string } | { title: string } | { property: string; content: string }> = [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Dompetku" },
      { name: "description", content: "Buku kas Excel. Satu berkas adalah satu akun. Saldo, anggaran, dan laporan dihitung di dalam berkas." },
      { name: "theme-color", content: "#613A43" },
    ];
    if (xBanner) meta.push({ property: "x:game:image", content: xBanner });
    return {
      meta,
      links: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "stylesheet", href: appCss },
        { rel: "manifest", href: "/__grok/manifest.webmanifest" },
        { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
      ],
    };
  },
  component: () => (
    <html lang="id" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AppCache />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});