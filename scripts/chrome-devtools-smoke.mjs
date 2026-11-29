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
  let networkOutput = [];
  if (toolNames.has("list_network_requests")) {
    const networkResult = await call("list_network_requests", { pageId }).catch((error) => {
      console.warn("Network capture tidak tersedia:", error?.message || error);
      return null;
    });
    networkOutput = (networkResult?.content || []).map((item) => item.text || JSON.stringify(item));
  }
  // Ignore the generic Console 404 only when Network confirms it came from the optional favicon.
  const faviconOnlyConsole404 = networkOutput.some((block) =>
    /favicon(?:\.ico|\.png|\.svg)?[^\n]*\[(?:404|410)\]/i.test(block)
  );
  const consoleErrorCandidates = consoleOutput.flatMap((block) =>
    block.split(/\r?\n/).filter((line) =>
      /Uncaught (?:Error|TypeError|ReferenceError|SyntaxError)|(?:TypeError|ReferenceError|SyntaxError):|Failed to load resource:|net::ERR_/i.test(line)
      && !/favicon(?:\.ico|\.png|\.svg)?/i.test(line)
      && !(faviconOnlyConsole404 && /Failed to load resource:.*\b404\b/i.test(line))
    )
  );

  // MCP formats network status as "[404]" on request lines.
  const failedNetworkCandidates = networkOutput.flatMap((block) =>
    block.split(/\r?\n/).filter((line) =>
      /(?:\[(?:4\d\d|5\d\d)\]|\b(?:status|responseStatus)\s*[:=]\s*(?:4\d\d|5\d\d)\b|HTTP\s+(?:4\d\d|5\d\d))/i.test(line)
      && !/favicon(?:\.ico|\.png|\.svg)?/i.test(line)
    )
  );

  await mkdir("artifacts", { recursive: true });
  let screenshotSaved = false;
  if (toolNames.has("take_screenshot")) {
    try {
      // Let the MCP server choose its allowed screenshot location, then persist returned image bytes.
      const screenshot = await call("take_screenshot", { pageId, fullPage: true });
      for (const item of screenshot.content || []) {
        if (item.type === "image" && item.data) {
          const mime = item.mimeType || "image/png";
          const extension = mime.includes("jpeg") ? "jpg" : "png";
          await writeFile(`artifacts/zore-ai-home.${extension}`, Buffer.from(item.data, "base64"));
          screenshotSaved = true;
          break;
        }
      }
      if (!screenshotSaved) console.warn("Screenshot MCP tidak mengembalikan image bytes yang dapat disimpan.");
    } catch (error) {
      console.warn("Screenshot tidak tersedia:", error?.message || error);
    }
  }
  const failedChecks = [...consoleErrorCandidates, ...failedNetworkCandidates];
  const report = {
    status: failedChecks.length ? "failed" : "passed",
    screenshotSaved,
    networkMessageBlocks: networkOutput.length,
    failedNetworkCandidates,
    warnings: [...consoleOutput, ...networkOutput].flatMap((block) => block.split(/\r?\n/).filter((line) => /favicon/i.test(line))),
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
    networkOutput,
    failedChecks,
    snapshotExcerpt: snapshotText.slice(0, 1200),
  };
  await writeFile("artifacts/chrome-devtools-report.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (failedChecks.length) process.exitCode = 1;
} catch (error) {
  console.error("Chrome DevTools MCP smoke test gagal:", error);
  if (stderrText) console.error("MCP server stderr:", stderrText.slice(-4000));
  process.exitCode = 1;
} finally {
  await client.close().catch(() => {});
}
