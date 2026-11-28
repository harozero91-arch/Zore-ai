import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const targetUrl = process.env.TARGET_URL || "https://zore-ai-web.vercel.app/";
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
      if (item?.type === "text" && typeof item.text === "string") candidates.push(item.text);
    }
    const raw = candidates.join("\\n");
    const patterns = [
      /"pageId"\\s*:\\s*(\\d+)/i,
      /"id"\\s*:\\s*(\\d+)/i,
      /\\bpage\\s*#?\\s*(\\d+)\\s*:/i,
      /\\bpageId\\s*[:=]\\s*(\\d+)/i,
    ];
    for (const pattern of patterns) {
      const match = raw.match(pattern);
      if (match) return Number(match[1]);
    }
    return undefined;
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

  let consoleErrors = [];
  if (toolNames.has("list_console_messages")) {
    const consoleResult = await call("list_console_messages", { pageId });
    const raw = JSON.stringify(consoleResult.content || []);
    consoleErrors = raw.match(/error/gi) || [];
  }

  console.log(JSON.stringify({
    status: "passed",
    targetUrl,
    mcpServer: "chrome-devtools-mcp",
    discoveredTools: tools.length,
    pageSnapshotCharacters: snapshotText.length,
    containsZoreText: /zore/i.test(snapshotText),
    consoleErrorMentions: consoleErrors.length,
    snapshotExcerpt: snapshotText.slice(0, 1200),
  }, null, 2));
} catch (error) {
  console.error("Chrome DevTools MCP smoke test gagal:", error);
  if (stderrText) console.error("MCP server stderr:", stderrText.slice(-4000));
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}
