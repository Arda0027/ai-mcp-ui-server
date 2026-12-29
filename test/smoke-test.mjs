import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, "..", "dist", "index.js");
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-ui-smoke-"));

console.log("[test] MCP + MCP-UI entegrasyon testi başlatılıyor...");

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverEntry, `--data_dir=${tempDataDir}`],
});

const client = new Client({
  name: "smoke-test-client",
  version: "1.0.0",
});

try {
  await client.connect(transport);

  // 1. Araç listesini doğrula
  const { tools } = await client.listTools();
  const toolNames = tools.map((t) => t.name);
  console.log("[test] Kayıtlı araçlar:", toolNames.join(", "));

  for (const expected of [
    "manage_tasks",
    "manage_notes",
    "get_system_metrics",
    "analyze_dataset",
    "open_ai_dashboard",
    "render_data_chart",
    "app_create_task",
    "app_toggle_task",
  ]) {
    assert.ok(toolNames.includes(expected), `Eksik araç: ${expected}`);
  }

  // UI meta bilgisini kontrol et
  const dashTool = tools.find((t) => t.name === "open_ai_dashboard");
  assert.equal(
    dashTool?._meta?.ui?.resourceUri,
    "ui://ai-hub/dashboard.html",
    "open_ai_dashboard ui.resourceUri hatalı"
  );

  // 2. ui:// kaynağını (HTML) oku ve doğrula
  const { resources } = await client.listResources();
  assert.ok(
    resources.some((r) => r.uri === "ui://ai-hub/dashboard.html"),
    "ui://ai-hub/dashboard.html kaynağı bulunamadı"
  );

  const readRes = await client.readResource({ uri: "ui://ai-hub/dashboard.html" });
  const htmlItem = readRes.contents[0];
  assert.equal(htmlItem.mimeType, "text/html;profile=mcp-app");
  assert.ok(
    typeof htmlItem.text === "string" && htmlItem.text.includes("AI MCP-UI Kontrol Merkezi"),
    "HTML içeriği beklenen arayüz bileşenlerini içermiyor"
  );

  // 3. Arka plan aracını test et (analyze_dataset)
  const calcRes = await client.callTool({
    name: "analyze_dataset",
    arguments: { datasetName: "Test", values: [10, 20, 30, 40] },
  });
  const calcText = calcRes.content[0].text;
  const parsedStats = JSON.parse(calcText);
  assert.equal(parsedStats.mean, 25);
  assert.equal(parsedStats.trend, "yükseliş");

  // 4. Etkileşimli grafik aracını test et (render_data_chart)
  const chartRes = await client.callTool({
    name: "render_data_chart",
    arguments: {
      title: "Aylık Büyüme",
      chartType: "line",
      unit: "%",
      series: [
        { label: "Ocak", value: 12 },
        { label: "Şubat", value: 19 },
        { label: "Mart", value: 27 },
      ],
    },
  });
  assert.equal(chartRes.structuredContent.viewType, "chart");
  assert.equal(chartRes.structuredContent.chart.title, "Aylık Büyüme");

  // 5. UI etkileşim aracını (app_create_task) ve open_ai_dashboard aracını test et
  const createTaskRes = await client.callTool({
    name: "app_create_task",
    arguments: {
      title: "Entegrasyon testi görevi",
      priority: "high",
      tag: "Test",
    },
  });
  assert.equal(createTaskRes.structuredContent.viewType, "dashboard");
  assert.ok(
    createTaskRes.structuredContent.tasks.some((t) => t.title === "Entegrasyon testi görevi"),
    "Yeni eklenen görev kontrol paneli verisinde bulunamadı"
  );

  // 6. Prompt şablonlarını doğrula
  const { prompts } = await client.listPrompts();
  assert.ok(prompts.some((p) => p.name === "gunluk-is-plani"));

  console.log("[test] BAŞARILI! Tüm arka plan araçları, MCP-UI kaynağı ve etkileşimler doğrulandı.");
} finally {
  await client.close();
  fs.rmSync(tempDataDir, { recursive: true, force: true });
}
