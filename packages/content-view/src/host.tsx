import { createContext, type ReactNode, useContext } from "react";

/** The review state of one code line, as the host's review layer sees it. */
export interface CodeLineState {
  className?: string;
  onClick?: (event: React.MouseEvent) => void;
}

/** What a host's review layer adds to one code block. */
export interface CodeBlockReview {
  /** Per 0-based line index of the block. */
  line?: (index: number) => CodeLineState | undefined;
  /** A row under one line, such as an inline thread. */
  after?: { index: number; node: ReactNode } | null;
  /** Keep a collapsible block open, so review activity is never hidden. */
  forceOpen?: boolean;
}

/** The snippet a code block shows: what a host anchors code comments to. */
export interface CodeBlockSource {
  file: string | null;
  region: string;
  startLine: number | null;
  endLine: number | null;
}

/**
 * What a host plugs in. Every field is optional: with none, links that aren't
 * absolute URLs render as text and code blocks carry no review state.
 */
export interface ContentViewHostValue {
  /**
   * Where a host-neutral link goes, or null for no link: `page:<area>/<project>/<bucket>/<slug>[#anchor]`,
   * `script:<repo path>` and `model:<element id>`. Absolute http(s) URLs are passed in too.
   */
  href?: (link: string) => string | null;
  /** `light` or `dark`, for the diagrams. Defaults to the system preference. */
  colorMode?: "light" | "dark";
  /**
   * A Monaco theme to set before colorizing. Leave unset when the host already
   * themes its Monaco instance: setting a theme changes every editor on the page.
   */
  monacoTheme?: string;
  /**
   * A hook the code block calls on every render with its source. It must be the
   * same function for the host's lifetime, as hooks are.
   */
  useCodeBlockReview?: (source: CodeBlockSource) => CodeBlockReview | null;
}

const HostContext = createContext<ContentViewHostValue>({});

export function ContentViewHost({
  value,
  children,
}: {
  value: ContentViewHostValue;
  children: ReactNode;
}) {
  return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export function useHost(): ContentViewHostValue {
  return useContext(HostContext);
}

const ABSOLUTE = /^https?:\/\//i;

/** The host's resolver, with absolute URLs passing through by default. */
export function useHref(): (link: string | null | undefined) => string | null {
  const { href } = useHost();
  return (link) => {
    if (!link) return null;
    if (href) return href(link);
    return ABSOLUTE.test(link) ? link : null;
  };
}

/** The diagrams' color mode: the host's, else the system preference. */
export function useColorMode(): "light" | "dark" {
  const { colorMode } = useHost();
  if (colorMode) return colorMode;
  if (typeof window === "undefined" || !window.matchMedia) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
