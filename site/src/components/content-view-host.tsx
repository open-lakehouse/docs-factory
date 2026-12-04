// The review app as an @open-lakehouse/content-view host: where the constructs'
// links go, the diagrams' theme, and the review state of code lines (commented
// lines, and the inline thread or composer under them).
import {
  type CodeBlockReview,
  type CodeBlockSource,
  ContentViewHost,
  type ContentViewHostValue,
} from "@open-lakehouse/content-view";
import { useTheme } from "next-themes";
import { type ReactNode, useMemo } from "react";
import { blogRef, docRef, refHref } from "../lib/content-ref";
import { useScriptsIndex } from "../lib/scripts-index";
import { resolveRef } from "../model-refs";
import PendingComposer from "./review/PendingComposer";
import { useReview } from "./review/review-context";
import { useSelectionState } from "./review/selection-context";
import ThreadConversation from "./review/ThreadConversation";

function codeMatches(path: string, region: string, blockPath: string, blockRegion: string) {
  if (blockPath !== path) return false;
  return !(region && blockRegion && region !== blockRegion);
}

function useCodeBlockReview({ file, region, startLine }: CodeBlockSource): CodeBlockReview | null {
  const review = useReview();
  const { pending, setPending } = useSelectionState();
  if (!file) return null;
  const srcStart = startLine ?? 1;

  const byIndex = new Map<number, { threadId: string; focused: boolean }>();
  for (const c of review.codeLinesFor(file, region)) {
    for (let l = c.line; l <= c.endLine; l++) {
      const i = l - srcStart;
      if (i < 0) continue;
      const prev = byIndex.get(i);
      byIndex.set(i, { threadId: c.threadId, focused: c.focused || Boolean(prev?.focused) });
    }
  }

  let after: CodeBlockReview["after"] = null;
  if (review.displayMode === "inline" && review.contentRef) {
    if (pending?.kind === "code" && codeMatches(pending.path, pending.region, file, region)) {
      after = {
        index: pending.endLine - srcStart,
        node: (
          <PendingComposer
            contentRef={review.contentRef}
            pending={pending}
            onDone={() => setPending(null)}
            onCancel={() => setPending(null)}
            compact
          />
        ),
      };
    } else if (review.selectedThreadId) {
      const thread = review.threadById(review.selectedThreadId);
      const sel = thread?.root?.codeSelector;
      if (thread && sel && codeMatches(sel.path, sel.region, file, region)) {
        const sectionEl = thread.root?.anchorSlug
          ? document.getElementById(thread.root.anchorSlug)
          : null;
        after = {
          index: sel.endLine - srcStart,
          node: (
            <ThreadConversation
              thread={thread}
              sectionLabel={sectionEl?.textContent ?? ""}
              onClose={() => review.selectThread(null)}
              compact
            />
          ),
        };
      }
    }
  }

  return {
    line: (i) => {
      const info = byIndex.get(i);
      if (!info) return undefined;
      return {
        className: `cb-line-commented${info.focused ? " cb-line-commented-focus" : ""}`,
        onClick: (e) => {
          e.stopPropagation();
          review.selectThread(info.threadId);
        },
      };
    },
    after,
    // Review activity is never hidden behind a collapsed block.
    forceOpen: byIndex.size > 0 || Boolean(after),
  };
}

/** A content-view link as a review-app route. */
function siteHref(link: string, scripts: Map<string, string>): string | null {
  if (/^https?:\/\//i.test(link)) return link;
  const [kind, rest = ""] = link.split(/:(.*)/s);
  if (kind === "script") return scripts.get(rest) ?? null;
  if (kind === "model") {
    const ref = resolveRef(rest);
    return ref?.href ?? ref?.externalUrl ?? null;
  }
  if (kind === "page") {
    const [path, anchor] = rest.split("#");
    const [area, ...parts] = path.split("/");
    if (area === "blogs" && parts.length === 1) return refHref(blogRef(parts[0]), anchor);
    if (area === "docs" && parts.length === 3) {
      const [project, bucket, slug] = parts;
      return refHref(docRef(project, bucket, slug), anchor);
    }
  }
  return null;
}

export function SiteContentViewHost({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  const { scripts } = useScriptsIndex();
  const dark = resolvedTheme === "dark";
  const value = useMemo<ContentViewHostValue>(() => {
    const urls = new Map(scripts.map((s) => [s.gitPath, s.fetchUrl]));
    return {
      href: (link) => siteHref(link, urls),
      colorMode: dark ? "dark" : "light",
      // The site has no other Monaco, so the code blocks set its theme.
      monacoTheme: dark ? "vs-dark" : "vs",
      useCodeBlockReview,
    };
  }, [scripts, dark]);
  return <ContentViewHost value={value}>{children}</ContentViewHost>;
}
