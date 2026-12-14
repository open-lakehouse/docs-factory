// A library build. Everything but React and Monaco is bundled, so a host installs
// the tarball alone; the LikeC4 and Trestle canvases are lazy chunks. The CSS
// (the package's, the coverage grid's, the Trestle diagram's) is one styles.css.
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { esmExternalRequirePlugin } from "rolldown/plugins";
import { defineConfig } from "vite";

// The peers, external. Some bundled dependencies are CommonJS and `require`
// React, which an ES module can only import: the plugin rewrites those calls.
const PEERS = [/^react(\/|$)/, /^react-dom(\/|$)/, /^monaco-editor(\/|$)/];

export default defineConfig({
  plugins: [react(), esmExternalRequirePlugin({ external: PEERS })],
  // React reads process.env.NODE_ENV in the bundled dependencies.
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "index.js",
      cssFileName: "styles",
    },
  },
});
