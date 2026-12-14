// Line-by-line HTML for a code block, from the host's Monaco instance.
import type * as Monaco from "monaco-editor";

// Fence languages under the ids Monaco registers them by.
const ALIASES: Record<string, string> = {
  py: "python",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  console: "shell",
  shellsession: "shell",
  yml: "yaml",
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  sc: "scala",
  rs: "rust",
  kt: "kotlin",
  toml: "ini",
  conf: "ini",
  properties: "ini",
  env: "ini",
  docker: "dockerfile",
  md: "markdown",
  jsonc: "json",
};

let monaco: Promise<typeof Monaco> | undefined;

/** The host's Monaco: the module is a peer dependency, so a deduped host shares one instance. */
function loadMonaco(): Promise<typeof Monaco> {
  monaco ??= import("monaco-editor");
  return monaco;
}

function languageId(m: typeof Monaco, lang: string | null | undefined): string | null {
  if (!lang) return null;
  const id = ALIASES[lang.toLowerCase()] ?? lang.toLowerCase();
  const known = m.languages
    .getLanguages()
    .find((l) => l.id === id || l.aliases?.some((a) => a.toLowerCase() === id));
  return known && known.id !== "plaintext" ? known.id : null;
}

// Monaco renders a space as U+00A0, which would break copying, selection
// offsets and the review layer's line hashes. Each line keeps its own text.
function lineHtml(html: string, expected: string): string | null {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const node of walkText(template.content)) {
    node.data = node.data.replace(/ /g, " ");
  }
  if ((template.content.textContent ?? "") !== expected) return null;
  return template.innerHTML;
}

function* walkText(root: Node): Generator<Text> {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) yield n as Text;
}

/**
 * Each line's highlighted HTML, or null where Monaco doesn't know the language.
 * A line Monaco renders as different text stays plain (null at its index).
 */
export async function colorizeLines(
  lines: string[],
  lang: string | null | undefined,
  theme: string | undefined,
): Promise<(string | null)[] | null> {
  const m = await loadMonaco();
  const id = languageId(m, lang);
  if (!id) return null;
  if (theme) m.editor.setTheme(theme);
  const html = await m.editor.colorize(lines.join("\n"), id, { tabSize: 4 });
  const parts = html.split("<br/>");
  return lines.map((line, i) => (parts[i] == null ? null : lineHtml(parts[i], line)));
}
