import {
  Component,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
  Suspense,
  useEffect,
  useState,
} from "react";

/** True after the first client render: the canvases need a browser. */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

// A canvas chunk that fails to load, or throws while rendering, leaves the
// fallback rather than a crashed page: React rethrows a rejected lazy() import
// to the nearest boundary.
class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A lazily loaded canvas, drawn only in the browser, with `fallback` until then. */
export function Canvas<P extends object>({
  component: Lazy,
  props,
  fallback,
}: {
  component: LazyExoticComponent<ComponentType<P>>;
  props: P;
  fallback: ReactNode;
}) {
  const mounted = useMounted();
  if (!mounted) return fallback;
  return (
    <Boundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Lazy {...props} />
      </Suspense>
    </Boundary>
  );
}
