import { MDXProvider } from "@mdx-js/react";
import type { ReactNode } from "react";
import { SiteContentViewHost } from "./components/content-view-host";

// Code blocks, journeys, diagrams and coverage grids come from
// @open-lakehouse/content-view (remark-content-view); this maps what's left.
const components = {
  img: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    <img {...props} loading="lazy" style={{ maxWidth: "100%", height: "auto" }} />
  ),
};

export default function MdxProvider({ children }: { children: ReactNode }) {
  return (
    <MDXProvider components={components}>
      <SiteContentViewHost>{children}</SiteContentViewHost>
    </MDXProvider>
  );
}
