import { writeFile, mkdir } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const targetUrl = process.env.TARGET_URL || "https://zore-ai-web.vercel.app/";
const taskId = process.env.TASK_ID || "";
const parsed = new URL(targetUrl);
if (!["https:", "http:"].includes(parsed.protocol)) {
  throw new Error("TARGET_URL harus berupa URL HTTP/HTTPS.");
}

const transport = new StdioClientTransport({
  command: "npx",
  args: ["--yes", "chrome-devtools-mcp@latest", "--headless"],
  stderr: "pipe",
});
const client = new Client({ name: "zore-ai-ci-smoke-test", version: "1.0.0" });

let stderrText = "";
transport.stderr?.on("data", (chunk) => { stderrText += chunk.toString(); });

try {
  await client.connect(transport);
  const { tools = [] } = await client.listTools();
  const toolNames = new Set(tools.map((tool) => tool.name));

  const call = async (name, args = {}) => {
    if (!toolNames.has(name)) throw new Error(`Chrome DevTools MCP tidak menyediakan tool: ${name}`);
    const result = await client.callTool({ name, arguments: args });
    if (result.isError) throw new Error(`Tool ${name} gagal: ${JSON.stringify(result.content)}`);
    return result;
  };

  const extractPageId = (result) => {
    const candidates = [];
    if (result?.structuredContent) candidates.push(JSON.stringify(result.structuredContent));
    for (const item of result?.content || []) {
      if (typeof item?.text === "string") candidates.push(item.text);
    }
    const raw = candidates.join("\n");

    // list_pages uses human-readable lines such as:
    // 1: about:blank
    // 2: https://example.com [selected]
    const selected = raw.match(/^\s*(\d+)\s*:\s*.*\[selected\]/im);
    if (selected) return Number(selected[1]);

    const pageLines = [...raw.matchAll(/^\s*(\d+)\s*:\s*\S+/gm)];
    if (pageLines.length) return Number(pageLines[pageLines.length - 1][1]);

    const structured = raw.match(/"(?:pageId|id)"\s*:\s*(\d+)/i)
      || raw.match(/\bpageId\s*[:=]\s*(\d+)/i);
    return structured ? Number(structured[1]) : undefined;
  };

  // Prefer creating a dedicated tab: new_page returns the page identifier.
  let pageId;
  if (toolNames.has("new_page")) {
    const created = await call("new_page", { url: targetUrl });
    pageId = extractPageId(created);
  }

  if (!Number.isFinite(pageId)) {
    const pagesResult = await call("list_pages");
    pageId = extractPageId(pagesResult);
  }
  if (!Number.isFinite(pageId)) {
    throw new Error("ID halaman Chrome tidak ditemukan. Output list_pages/new_page: " +
      JSON.stringify({ pages: await call("list_pages"), tools: tools.map((tool) => tool.name) }));
  }

  if (toolNames.has("select_page")) await call("select_page", { pageId });
  if (!toolNames.has("new_page")) await call("navigate_page", { pageId, url: targetUrl });

  if (toolNames.has("wait_for")) {
    await call("wait_for", { pageId, text: ["ZORE"], timeout: 15000 }).catch(() => {});
  }

  const snapshot = await call("take_snapshot", { pageId });
  const snapshotText = (snapshot.content || []).map((item) => item.text || "").join("\\n");
  if (!snapshotText.trim()) throw new Error("Snapshot halaman kosong; website tidak berhasil dirender.");

  let consoleOutput = [];
  if (toolNames.has("list_console_messages")) {
    const consoleResult = await call("list_console_messages", { pageId, includeStackTraces: true });
    consoleOutput = (consoleResult.content || []).map((item) => item.text || JSON.stringify(item));
  }
  const consoleErrorCandidates = consoleOutput.filter((line) =>
    /Uncaught (?:Error|TypeError|ReferenceError|SyntaxError)|(?:TypeError|ReferenceError|SyntaxError):|Failed to load resource:|net::ERR_/i.test(line)
  );

  await mkdir("artifacts", { recursive: true });
  if (toolNames.has("take_screenshot")) {
    await call("take_screenshot", { pageId, filePath: "artifacts/zore-ai-home.png", fullPage: true }).catch((error) => {
      console.warn("Screenshot tidak tersedia:", error?.message || error);
    });
  }
  const report = {
    status: "passed",
    taskId: taskId || null,
    targetUrl,
    checkedAt: new Date().toISOString(),
    mcpServer: "chrome-devtools-mcp",
    discoveredTools: tools.length,
    pageSnapshotCharacters: snapshotText.length,
    containsZoreText: /zore/i.test(snapshotText),
    consoleMessageBlocks: consoleOutput.length,
    consoleErrorCandidates,
    consoleOutput,
    snapshotExcerpt: snapshotText.slice(0, 1200),
  };
  await writeFile("artifacts/chrome-devtools-report.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error("Chrome DevTools MCP smoke test gagal:", error);
  if (stderrText) console.error("MCP server stderr:", stderrText.slice(-4000));
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}
