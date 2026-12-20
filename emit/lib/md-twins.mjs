// Helpers the docs emitter uses to finish a page's `.md` twin: its
// `canonical:` and companion frontmatter, and the sections prepended to it.
/**
 * Inject the `canonical:` line into the twin's leading frontmatter block. The
 * md-twin target emits `title`/`summary`/`diataxis`/`project` from the draft alone
 * (no site coupling); only the driver knows the site origin + identity, so it adds
 * the canonical URL here. If the twin has no frontmatter block (no title/summary),
 * prepend one carrying just the canonical.
 */
export function injectCanonical(output, canonical) {
  return canonical ? injectFrontmatter(output, `canonical: ${canonical}`) : output;
}

/** Append YAML `lines` to the twin's leading frontmatter block, or prepend a block
 *  holding just them when the twin has none. */
export function injectFrontmatter(output, lines) {
  if (output.startsWith("---\n")) {
    const end = output.indexOf("\n---", 4);
    if (end !== -1) {
      const head = output.slice(0, end);
      const rest = output.slice(end);
      return `${head}\n${lines}${rest}`;
    }
  }
  return `---\n${lines}\n---\n\n${output}`;
}

/**
 * The command that runs a published script: a Python script straight from its
 * URL (uv fetches it), a shell, Scala (scala-cli), or Java (JBang) script, a
 * Rust script saved as a Cargo project's src/main.rs, or one that imports a
 * helper module, from the folder it was saved into. `env` is the stack's client env, so the
 * command works in a fresh terminal. Null for SQL: its statements go into the
 * engine shell the page opens, which the page, not the file, names.
 */
export function companionRun(s, origin = "") {
  const file = s.fetchUrl.split("/").pop();
  if (s.kind === "sql") return null;
  if (s.kind === "shell") return `bash ${file}`;
  if (s.kind === "scala") return `scala-cli run ${file}`;
  if (s.kind === "java") return `jbang ${file}`;
  // A Rust script is a Cargo project's src/main.rs; `cargo add` sets the project up.
  if (s.kind === "rust")
    return [...(s.dependencies ?? []).map((d) => `cargo add ${d}`), "cargo run"].join(" && ");
  const env = Object.entries(s.env ?? {}).map(([k, v]) => `${k}=${v} `);
  const target = s.helpers?.length ? file : `${origin}${s.fetchUrl}`;
  return `${env.join("")}uv run ${target}`;
}

/**
 * The twin's `companions:` frontmatter (pure, for testing): one entry per script
 * the page owns, with absolute URLs so a copied twin still resolves. Values are
 * JSON-quoted, which YAML reads as double-quoted scalars. Empty string if none.
 */
export function companionsFrontmatter(scripts, origin = "") {
  if (!scripts?.length) return "";
  const q = JSON.stringify;
  const lines = ["companions:"];
  for (const s of scripts) {
    lines.push(`  - url: ${q(`${origin}${s.fetchUrl}`)}`, `    kind: ${s.kind}`);
    if (s.summary) lines.push(`    purpose: ${q(s.summary)}`);
    const run = companionRun(s, origin);
    if (run) lines.push(`    run: ${q(run)}`);
    if (s.helpers?.length)
      lines.push(`    helpers: [${s.helpers.map((h) => q(`${origin}${h.fetchUrl}`)).join(", ")}]`);
    if (s.requiresPython) lines.push(`    requires-python: ${q(s.requiresPython)}`);
    if (s.services?.length) lines.push(`    services: [${s.services.map(q).join(", ")}]`);
  }
  return lines.join("\n");
}

/**
 * The twin's `environment:` frontmatter (pure, for testing): the stack the
 * page's scripts need (content-core pageEnvironment) with its exact start and
 * stop commands, the public model elements it runs (`elements`, ids into the
 * site's concepts.json), and `index`, the site's environments.json. Empty if none.
 */
export function environmentFrontmatter(environment, index, elements = []) {
  if (!environment) return "";
  const q = JSON.stringify;
  return [
    "environment:",
    `  title: ${q(environment.title)}`,
    `  dir: ${q(environment.dir)}`,
    `  start: [${environment.commands.map(q).join(", ")}]`,
    `  stop: ${q(environment.stop)}`,
    ...(elements.length ? [`  elements: [${elements.map(q).join(", ")}]`] : []),
    ...(index ? [`  index: ${q(index)}`] : []),
  ].join("\n");
}

/**
 * The twin's leading "Companion files" section (pure, for testing): each script
 * the page owns, its purpose, and the command that runs it, so an agent reading
 * top-down knows a tested script exists before the body quotes it, and gets the
 * commands that start `environment`, the stack they need: a how-to's body only
 * links the page that starts it.
 * Empty string if no scripts.
 */
export function companionsSection(scripts, origin = "", environment = null) {
  if (!scripts?.length) return "";
  const lines = [
    "## Companion files",
    "",
    "CI-tested scripts that run this page's examples end to end. A script that exits 0 has passed its checks.",
    "",
  ];
  if (environment) {
    lines.push(
      `They need ${environment.title} running. To start it (also \`environment\` in this file's frontmatter):`,
      "",
      "```bash",
      ...environment.commands,
      "```",
      "",
    );
  }
  for (const s of scripts) {
    const file = s.fetchUrl.split("/").pop();
    const lang =
      { shell: "Shell", sql: "SQL", scala: "Scala", java: "Java", rust: "Rust" }[s.kind] ??
      "Python";
    lines.push(
      `- [\`${file}\`](${origin}${s.fetchUrl}) (${lang})${s.summary ? `: ${s.summary}` : ""}`,
    );
    if (s.kind === "sql") {
      lines.push("  - run: enter its statements in the SQL shell the page opens");
    } else {
      // A shell script reaches the server through `docker compose exec`.
      const where =
        s.kind === "shell" && environment
          ? ` from \`${environment.dir}\``
          : s.kind === "rust"
            ? `, in a new Cargo project with it as \`src/main.rs\``
            : "";
      lines.push(`  - run: \`${companionRun(s, origin)}\`${where}`);
    }
    for (const h of s.helpers ?? []) {
      const name = h.fetchUrl.split("/").pop();
      lines.push(
        `  - save [\`${name}\`](${origin}${h.fetchUrl}) beside it first; the script imports it`,
      );
    }
  }
  lines.push("");
  return lines.join("\n");
}

/** Insert `section` right after the twin's frontmatter block. */
export function prependSection(output, section) {
  if (!section) return output;
  const { 1: head = "", 2: body } = /^(---\n[\s\S]*?\n---\n)?\s*([\s\S]*)$/.exec(output);
  return `${head}${head ? "\n" : ""}${section}\n${body}`;
}
