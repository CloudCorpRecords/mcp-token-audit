import { test } from "node:test";
import assert from "node:assert/strict";
import { audit, auditConfig, auditTools, estimateTokens, extractTools } from "../src/core.js";

test("estimateTokens uses the 4 chars per token heuristic", () => {
  assert.equal(estimateTokens("12345678"), 2);
});

test("extractTools handles result envelope, plain object and bare array", () => {
  const tool = { name: "a", description: "d", inputSchema: { type: "object" } };
  assert.equal(extractTools({ tools: [tool] })?.length, 1);
  assert.equal(extractTools({ result: { tools: [tool] } })?.length, 1);
  assert.equal(extractTools([tool])?.length, 1);
  assert.equal(extractTools({ mcpServers: {} }), null);
});

test("auditTools totals tokens and ranks the biggest tool first", () => {
  const report = auditTools([
    { name: "small", description: "tiny", inputSchema: { type: "object" } },
    { name: "big", description: "x".repeat(800), inputSchema: { type: "object", properties: { a: { type: "string" } } } },
  ]);
  assert.equal(report.tools[0].name, "big");
  assert.ok(report.totalEstimatedTokens > 0);
  assert.ok(report.issues.some((i) => i.code === "no-description") === false);
});

test("missing description and duplicates are flagged", () => {
  const report = auditTools([
    { name: "dup", inputSchema: { type: "object" } },
    { name: "dup", description: "again", inputSchema: { type: "object" } },
  ]);
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((i) => i.code === "duplicate-tool"));
  assert.ok(report.issues.some((i) => i.code === "no-description"));
});

test("bloated description and over-budget warnings fire", () => {
  const report = auditTools([{ name: "t", description: "y".repeat(2000), inputSchema: { type: "object" } }], 10);
  assert.ok(report.issues.some((i) => i.code === "bloated-description"));
  assert.ok(report.issues.some((i) => i.code === "over-budget"));
});

test("auditConfig flags unpinned npx servers and empty entries", () => {
  const report = auditConfig({
    mcpServers: {
      loose: { command: "npx", args: ["-y", "some-server"] },
      pinned: { command: "npx", args: ["-y", "other-server@1.2.3"] },
      broken: {},
    },
  });
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((i) => i.code === "unpinned-server" && i.message.includes('"loose"')));
  assert.ok(!report.issues.some((i) => i.code === "unpinned-server" && i.message.includes('"pinned"')));
  assert.ok(report.issues.some((i) => i.code === "empty-server"));
});

test("audit routes a config document to the config audit", () => {
  const report = audit({ mcpServers: { s: { command: "node", args: ["server.js"] } } });
  assert.equal(report.kind, "config");
  assert.equal(report.servers.length, 1);
  assert.equal(report.ok, true);
});
