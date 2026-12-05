#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./tools";

// The Outside MCP server over stdio: an MCP client (Claude Desktop, Claude Code…) starts it as a command
// (README, "The MCP server"). OUTSIDE_RELAY points it at another relay (a local `wrangler dev`).
const server = createServer(fetch, process.env.OUTSIDE_RELAY || undefined);
await server.connect(new StdioServerTransport());
