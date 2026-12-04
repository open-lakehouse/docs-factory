// `code-block`: a fenced block, and for a `file=` fence the snippet it shows.
//
// The DOM is the review layer's contract: the <pre> carries data-src-path,
// data-src-region and data-src-start, each line is a <span class="line">, and
// the lines are separated by "\n" text nodes (the <code> grid hides them), so
// a selection's text offset maps to its source line.
import { Children, Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { type CodeBlockSource, useHost } from "../host";
import { CopyButton } from "./CopyButton";
import { colorizeLines } from "./colorize";
import { ChevronIcon } from "./icons";
import LanguageIcon from "./LanguageIcon";

export interface CodeBlockProps {
  lang?: string | null;
  /** The fence meta, less `file=`/`start=`/`end=`: `title="…"`, `collapse`. */
  meta?: string | null;
  /** A snippet's repo-relative source. */
  file?: string | null;
  /** `start..end` for a region, "" for the whole file. */
  region?: string | null;
  startLine?: number | string | null;
  endLine?: number | string | null;
  fileHash?: string | null;
  /** The code; else the text children (the bundle's form). */
  code?: string;
  children?: ReactNode;
}

const TITLE_RE = /\btitle="([^"]*)"/;
const COLLAPSE_RE = /(?:^|\s)collapse(?=\s|$)/;

function textOf(children: ReactNode): string {
  return Children.toArray(children)
    .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : ""))
    .join("");
}

const num = (v: number | string | null | undefined) =>
  v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v);

const noReview = () => null;

export function CodeBlock({
  lang,
  meta,
  file,
  region,
  startLine,
  endLine,
  code,
  children,
}: CodeBlockProps) {
  const host = useHost();
  const text = code ?? textOf(children);
  const lines = useMemo(() => text.split("\n"), [text]);
  const title = TITLE_RE.exec(meta ?? "")?.[1] ?? (file ? file.split("/").pop() : "") ?? "";
  const collapsible = COLLAPSE_RE.test(meta ?? "");
  const language = lang || "text";

  const source: CodeBlockSource = {
    file: file ?? null,
    region: region ?? "",
    startLine: num(startLine),
    endLine: num(endLine),
  };
  // The host's hook is fixed for its lifetime, so the hook order is stable.
  const review = (host.useCodeBlockReview ?? noReview)(source);

  const [html, setHtml] = useState<(string | null)[] | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    colorizeLines(lines, lang, host.monacoTheme)
      .then((out) => live && setHtml(out))
      .catch(() => live && setHtml(null));
    return () => {
      live = false;
    };
  }, [lines, lang, host.monacoTheme]);

  // Collapsible blocks start closed; review activity inside one opens it.
  const [open, setOpen] = useState(false);
  const expanded = !collapsible || open || Boolean(review?.forceOpen);
  const showHeader = Boolean(title) || collapsible;

  return (
    <div
      className="cb cv-code"
      data-cv="code-block"
      data-lang={language}
      data-has-filename={title ? "true" : undefined}
      data-collapsible={collapsible ? "true" : undefined}
      data-collapsed={collapsible && !expanded ? "true" : undefined}
    >
      {showHeader &&
        (collapsible ? (
          <button
            type="button"
            className="cb-head cb-head-toggle"
            aria-expanded={expanded}
            onClick={() => setOpen((o) => !o)}
          >
            <ChevronIcon />
            <LanguageIcon lang={language} />
            <span className="cb-file">{title || (expanded ? "Hide code" : "Show code")}</span>
          </button>
        ) : (
          <div className="cb-head">
            <LanguageIcon lang={language} />
            <span className="cb-file">{title}</span>
          </div>
        ))}
      {expanded && (
        <pre
          className="cb-pre"
          data-src-path={file ?? undefined}
          data-src-region={region || undefined}
          data-src-start={source.startLine ?? undefined}
        >
          <code>
            {lines.map((line, i) => {
              const state = review?.line?.(i);
              const lineHtml = html?.[i];
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a line is its index.
                <Fragment key={i}>
                  {i > 0 && "\n"}
                  <span
                    className={state?.className ? `line ${state.className}` : "line"}
                    // A commented line opens its thread; the thread list is the keyboard path.
                    onClick={state?.onClick}
                    // Monaco's colorizer escapes the code, and lineHtml's text is the line's.
                    {...(lineHtml != null
                      ? { dangerouslySetInnerHTML: { __html: lineHtml } }
                      : { children: line })}
                  />
                  {review?.after?.index === i && (
                    <div className="cb-inline-review">{review.after.node}</div>
                  )}
                </Fragment>
              );
            })}
          </code>
        </pre>
      )}
      {/* `text` holds the full contents regardless of expand state. */}
      <CopyButton code={text} />
    </div>
  );
}
