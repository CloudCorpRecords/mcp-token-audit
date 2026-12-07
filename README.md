# mcp-token-audit

**Your MCP tools are eating your context window before you type a word.** Five servers with 58 tools can cost around 55,000 tokens of tool definitions in every session. mcp-token-audit shows you exactly where those tokens go: per-tool estimates, bloated descriptions ranked worst-first, and a budget warning when the stack is too fat. It also audits your client config for unpinned `npx -y` servers whose tool surface can drift silently.

Zero dependencies. Works with Claude Code, Cursor, VS Code and Codex setups.

```bash
npx -y @reneturcios/mcp-token-audit .claude/mcp.json
```

## Two audits in one tool

**Tool definitions** — point it at a `tools/list` export (from your MCP inspector or client) and get:

- Estimated tokens per tool (name + description + input schema), ranked largest first
- Bloated descriptions: anything over 1,000 characters gets flagged with its token cost
- Tools with no description at all, which models pick by coin flip
- Duplicate tool names, which make selection undefined
- A total against your budget (default 10,000 tokens, `--budget` to change)

**Client config** — point it at an MCP config file (`{"mcpServers": {...}}`) and get:

- Unpinned servers: `npx -y some-server` with no version pulls whatever is latest on every launch; pin it
- Broken entries with neither a command nor a URL
- The env keys each server expects, at a glance

Token counts are estimates (about 4 characters per token, the standard heuristic) and are labeled as estimates in every line of output. They are for ranking and budgeting, not billing.

## Quickstart

```bash
# audit a client config
npx -y @reneturcios/mcp-token-audit ~/.config/claude/mcp.json

# audit a tools/list export, custom budget
npx -y @reneturcios/mcp-token-audit tools.json --budget 5000

# pipe from stdin, JSON out for agents and CI
cat tools.json | npx -y @reneturcios/mcp-token-audit - --json
```

Example output:

```
mcp-token-audit
  58 tool(s), about 41230 tokens of tool definitions
    search_web: about 2210 tokens (description 3120 chars, schema 5400 chars)
    run_query: about 1480 tokens (description 940 chars, schema 4980 chars)
    ...
  warn  [bloated-description] Tool "search_web" has a 3120 character description (about 780 tokens). Descriptions are loaded on every session; trim it to what distinguishes this tool.
  warn  [over-budget] Total tool definitions are about 41230 tokens, over the 10000 token budget. That is context paid before the first user message.
```

Exit codes: `0` clean, `1` problems found, `2` usage or parse error.

## Part of a suite

- [env-doctor](https://www.npmjs.com/package/@reneturcios/env-doctor) — audit `.env` against `.env.example` and your code.
- [agent-rules-lint](https://www.npmjs.com/package/@reneturcios/agent-rules-lint) — lint AGENTS.md / CLAUDE.md / .cursorrules for stale paths and bloat.
- [llms-txt-gen](https://www.npmjs.com/package/@reneturcios/llms-txt-gen) — generate llms.txt and AGENTS.md from your README.

## License

MIT © Rene Turcios
