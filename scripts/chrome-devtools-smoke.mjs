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

  const pagesResult = await call("list_pages");
  const pagesText = JSON.stringify(pagesResult.content || []);
  let pageId;
  const pageMatch = pagesText.match(/"id"\s*:\s*(\d+)/);
  if (pageMatch) pageId = Number(pageMatch[1]);

  if (toolNames.has("new_page")) {
    const created = await call("new_page", { url: targetUrl });
    const createdText = JSON.stringify(created.content || []);
    const createdMatch = createdText.match(/"id"\s*:\s*(\d+)/);
    if (createdMatch) pageId = Number(createdMatch[1]);
  } else {
    if (!pageId && toolNames.has("list_pages")) {
      throw new Error("Tidak dapat menentukan tab Chrome untuk diuji.");
    }
    if (pageId && toolNames.has("select_page")) await call("select_page", { pageId });
    await call("navigate_page", { url: targetUrl });
  }

  if (toolNames.has("wait_for")) {
    await call("wait_for", { text: "ZORE", timeout: 15000 }).catch(() => {});
  }

  if (!Number.isFinite(pageId)) throw new Error("ID halaman Chrome tidak ditemukan dari list_pages/new_page.");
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
