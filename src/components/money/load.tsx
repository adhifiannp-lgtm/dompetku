import { Suspense, lazy, type ComponentType } from "react";

export function loadScreen<P extends object>(loader: () => Promise<ComponentType<P>>): ComponentType<P> {
  const Screen = lazy(() => loader().then((component) => ({ default: component })));
  return function Loaded(props: P) {
    return (
      <Suspense fallback={<p className="px-4 pt-8 text-sm text-muted">Memuat…</p>}>
        <Screen {...props} />
      </Suspense>
    );
  };
}
