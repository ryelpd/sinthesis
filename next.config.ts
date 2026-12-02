import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sinthesis is a fully dynamic, local-first app (SQLite + uploaded PDFs),
  // so prerendering/Cache Components bring no benefit here.
  serverExternalPackages: ["pdfjs-dist", "citeproc", "@citation-js/core", "@citation-js/plugin-bibtex", "@citation-js/plugin-ris", "@citation-js/plugin-csl"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
