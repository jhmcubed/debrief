import { defineConfig } from "vite";

// The MCP server as one file for Node (mcp/dist/outside-mcp.mjs): Debrief's reader and coach, the MCP SDK and zod all
// in it, so `node mcp/dist/outside-mcp.mjs` needs nothing installed beside it.
export default defineConfig({
  publicDir: false,
  build: {
    ssr: "mcp/server.ts",
    outDir: "mcp/dist",
    emptyOutDir: true,
    target: "node20",
    minify: false,
    rollupOptions: { output: { entryFileNames: "outside-mcp.mjs", inlineDynamicImports: true } },
  },
  ssr: { noExternal: true, target: "node" },
});
