export interface ToolInfo {
  name: string;
  descriptionChars: number;
  schemaChars: number;
  estimatedTokens: number;
}

export interface Issue {
  level: "error" | "warn";
  code: string;
  message: string;
}

export interface ServerConfigInfo {
  name: string;
  command?: string;
  unpinned: boolean;
  envKeys: string[];
}

export interface Report {
  kind: "tools" | "config" | "mixed";
  tools: ToolInfo[];
  totalEstimatedTokens: number;
  servers: ServerConfigInfo[];
  issues: Issue[];
  ok: boolean;
}

export const DEFAULT_BUDGET = 10000;
export const DESCRIPTION_CHAR_LIMIT = 1000;

/** Rough token estimate: ~4 chars per token for English plus JSON. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

interface RawTool {
  name?: string;
  description?: string;
  inputSchema?: unknown;
}

/** Pull the tools array out of a tools/list result, a JSON-RPC envelope, or a bare array. */
export function extractTools(doc: unknown): RawTool[] | null {
  if (Array.isArray(doc)) return doc as RawTool[];
  if (doc && typeof doc === "object") {
    const d = doc as Record<string, unknown>;
    if (Array.isArray(d.tools)) return d.tools as RawTool[];
    const result = d.result as Record<string, unknown> | undefined;
    if (result && Array.isArray(result.tools)) return result.tools as RawTool[];
  }
  return null;
}

export function auditTools(rawTools: RawTool[], budget = DEFAULT_BUDGET): Report {
  const issues: Issue[] = [];
  const tools: ToolInfo[] = [];
  const seen = new Map<string, number>();

  for (const raw of rawTools) {
    const name = raw.name ?? "(unnamed)";
    seen.set(name, (seen.get(name) ?? 0) + 1);
    const description = raw.description ?? "";
    const schemaText = raw.inputSchema ? JSON.stringify(raw.inputSchema) : "";
    const totalText = JSON.stringify({ name, description, inputSchema: raw.inputSchema ?? {} });
    const info: ToolInfo = {
      name,
      descriptionChars: description.length,
      schemaChars: schemaText.length,
      estimatedTokens: estimateTokens(totalText),
    };
    tools.push(info);
    if (!description) {
      issues.push({ level: "warn", code: "no-description", message: `Tool "${name}" has no description. The model picks tools by description; an undescribed tool is a coin flip.` });
    }
    if (description.length > DESCRIPTION_CHAR_LIMIT) {
      issues.push({ level: "warn", code: "bloated-description", message: `Tool "${name}" has a ${description.length} character description (about ${estimateTokens(description)} tokens). Descriptions are loaded on every session; trim it to what distinguishes this tool.` });
    }
  }
  for (const [name, count] of seen) {
    if (count > 1) {
      issues.push({ level: "error", code: "duplicate-tool", message: `Tool name "${name}" appears ${count} times. Duplicate names make tool selection undefined behavior.` });
    }
  }

  tools.sort((a, b) => b.estimatedTokens - a.estimatedTokens);
  const totalEstimatedTokens = tools.reduce((a, t) => a + t.estimatedTokens, 0);
  if (totalEstimatedTokens > budget) {
    issues.push({ level: "warn", code: "over-budget", message: `Total tool definitions are about ${totalEstimatedTokens} tokens, over the ${budget} token budget. That is context paid before the first user message.` });
  }
  return { kind: "tools", tools, totalEstimatedTokens, servers: [], issues, ok: !issues.some((i) => i.level === "error") };
}

interface RawServer {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
}

/** Audit the server entries of an MCP client config (the mcpServers object). */
export function auditConfig(doc: unknown, budget = DEFAULT_BUDGET): Report {
  const issues: Issue[] = [];
  const servers: ServerConfigInfo[] = [];
  const d = (doc ?? {}) as Record<string, unknown>;
  const rawServers = (d.mcpServers ?? d.servers ?? {}) as Record<string, RawServer>;

  for (const [name, srv] of Object.entries(rawServers)) {
    const args = srv.args ?? [];
    const joined = [srv.command ?? "", ...args].join(" ");
    const usesNpx = (srv.command ?? "").includes("npx") || args.some((a) => a === "npx");
    const pinned = /@\d/.test(joined) || /@\d/.test(args[args.length - 1] ?? "");
    const unpinned = usesNpx && joined.includes("-y") && !pinned;
    if (unpinned) {
      issues.push({ level: "warn", code: "unpinned-server", message: `Server "${name}" runs through npx -y with no pinned version. Every launch pulls whatever is latest; pin a version (name@x.y.z) so the tool surface cannot drift silently.` });
    }
    if (!srv.command && !srv.url) {
      issues.push({ level: "error", code: "empty-server", message: `Server "${name}" has neither a command nor a url. The client will fail to start it.` });
    }
    servers.push({ name, command: srv.command, unpinned, envKeys: Object.keys(srv.env ?? {}) });
  }
  if (servers.length === 0) {
    issues.push({ level: "warn", code: "no-servers", message: "No mcpServers entries found in this file. If this is a tools/list export, the tools audit applies instead." });
  }
  void budget;
  return { kind: "config", tools: [], totalEstimatedTokens: 0, servers, issues, ok: !issues.some((i) => i.level === "error") };
}

/** Audit any supported JSON document: tools export, client config, or both. */
export function audit(doc: unknown, budget = DEFAULT_BUDGET): Report {
  const tools = extractTools(doc);
  const d = (doc ?? {}) as Record<string, unknown>;
  const hasConfig = !!(d.mcpServers || d.servers);
  if (tools && hasConfig) {
    const t = auditTools(tools, budget);
    const c = auditConfig(doc, budget);
    return { kind: "mixed", tools: t.tools, totalEstimatedTokens: t.totalEstimatedTokens, servers: c.servers, issues: [...t.issues, ...c.issues], ok: t.ok && c.ok };
  }
  if (tools) return auditTools(tools, budget);
  return auditConfig(doc, budget);
}

export function formatReport(report: Report): string {
  const lines: string[] = [];
  lines.push("mcp-token-audit");
  if (report.tools.length) {
    lines.push(`  ${report.tools.length} tool(s), about ${report.totalEstimatedTokens} tokens of tool definitions`);
    for (const t of report.tools.slice(0, 15)) {
      lines.push(`    ${t.name}: about ${t.estimatedTokens} tokens (description ${t.descriptionChars} chars, schema ${t.schemaChars} chars)`);
    }
    if (report.tools.length > 15) lines.push(`    ... and ${report.tools.length - 15} more`);
  }
  if (report.servers.length) {
    lines.push(`  ${report.servers.length} configured server(s)`);
    for (const s of report.servers) {
      lines.push(`    ${s.name}: ${s.command ?? "(remote)"}${s.unpinned ? " [unpinned]" : ""}${s.envKeys.length ? ` env: ${s.envKeys.join(", ")}` : ""}`);
    }
  }
  if (report.issues.length === 0) {
    lines.push("  OK: no problems found.");
    return lines.join("\n");
  }
  for (const issue of report.issues) {
    lines.push(`  ${issue.level === "error" ? "ERROR" : "warn "} [${issue.code}] ${issue.message}`);
  }
  const errors = report.issues.filter((i) => i.level === "error").length;
  lines.push(`  ${errors} error(s), ${report.issues.length - errors} warning(s).`);
  return lines.join("\n");
}
