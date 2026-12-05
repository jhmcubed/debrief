// The built MCP server (mcp/dist/outside-mcp.mjs), started as an MCP client starts it, over stdio: it must answer
// initialize and list its eleven tools. No relay is asked (CI never reaches outside.wiki's data). `npm run mcp:build` first.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "smoke", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["mcp/dist/outside-mcp.mjs"] }));
const { tools } = await client.listTools();
await client.close();
if (tools.length !== 11) {
  console.error("expected 11 tools, got " + tools.map((t) => t.name).join(", "));
  process.exit(1);
}
console.log("the MCP server answers over stdio: " + tools.map((t) => t.name).join(", "));
