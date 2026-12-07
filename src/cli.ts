#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { audit, DEFAULT_BUDGET, formatReport } from "./core.js";

const VERSION = "1.0.0";

function usage(): string {
  return [
    `mcp-token-audit ${VERSION}`,
    "",
    "Audit the context-token cost of MCP tool definitions and the hygiene of an MCP client config.",
    "",
    "Usage:",
    "  mcp-token-audit <file.json> [--json] [--budget <tokens>] [--strict]",
    "  cat tools.json | mcp-token-audit - [--json]",
    "",
    "Accepted inputs:",
    "  - a tools/list result: {\"tools\": [...]}, a JSON-RPC envelope, or a bare tool array",
    "  - a client config: {\"mcpServers\": {...}} (Claude Code, Cursor, VS Code, Codex style)",
    "",
    "Options:",
    `  --budget <n>  Total tool-definition token budget before a warning (default ${DEFAULT_BUDGET}).`,
    "  --json        Print the full report as JSON (for agents and CI).",
    "  --strict      Exit 1 on warnings too, not just errors.",
    "  --version     Print the version.",
    "  --help        Print this help.",
    "",
    "Exit codes: 0 = clean, 1 = problems found, 2 = usage or parse error.",
    "Token counts are estimates (about 4 characters per token), stated as such in every line.",
  ].join("\n");
}

function main(argv: string[]): number {
  const args = argv.slice(2);
  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    return 0;
  }
  if (args.includes("--help") || args.includes("-h")) {
    console.log(usage());
    return 0;
  }
  let budget = DEFAULT_BUDGET;
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--budget") {
      const n = Number(args[i + 1]);
      if (!Number.isFinite(n) || n <= 0) {
        console.error(usage());
        return 2;
      }
      budget = n;
      i++;
    } else if (!args[i].startsWith("-") || args[i] === "-") {
      positional.push(args[i]);
    }
  }
  if (positional.length !== 1) {
    console.error(usage());
    return 2;
  }
  let text: string;
  try {
    text = positional[0] === "-" ? readFileSync(0, "utf8") : readFileSync(positional[0], "utf8");
  } catch (err) {
    console.error(`cannot read ${positional[0]}: ${(err as Error).message}`);
    return 2;
  }
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    console.error(`invalid JSON in ${positional[0]}: ${(err as Error).message}`);
    return 2;
  }
  const report = audit(doc, budget);
  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatReport(report));
  }
  if (!report.ok) return 1;
  if (args.includes("--strict") && report.issues.length > 0) return 1;
  return 0;
}

process.exit(main(process.argv));
