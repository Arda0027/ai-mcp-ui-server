import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * Yapay zeka istemcilerinde hazır komut şablonları olarak kullanılabilen örnek MCP Prompt tanımları.
 */
export function registerStarterPrompts(server: McpServer): void {
  server.registerPrompt(
    "gunluk-is-plani",
    {
      title: "Günlük İş Planı ve Kontrol Paneli",
      description:
        "Kayıtlı görevleri ve notları inceleyerek önceliklendirilmiş günlük plan oluşturur ve MCP-UI panelini açar.",
      argsSchema: {
        odakAlani: z
          .string()
          .optional()
          .describe("Bugün özellikle odaklanmak istediğiniz konu"),
      },
    },
    ({ odakAlani }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Lütfen önce manage_tasks ve manage_notes araçlarıyla mevcut görevlerimi ve notlarımı incele${
              odakAlani ? ` ("${odakAlani}" odağını dikkate al)` : ""
            }. Ardından bugün için öncelik sırasına göre net bir eylem planı çıkar ve open_ai_dashboard aracını çağırarak görsel kontrol panelini aç.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    "veri-analiz-ve-grafik",
    {
      title: "Veri Analizi ve Etkileşimli Grafik",
      description:
        "Verilen veri konusunu hem istatistiksel olarak analiz eder hem de sohbet içinde etkileşimli MCP-UI grafiği çizer.",
      argsSchema: {
        konu: z.string().describe("Analiz edilecek veri başlığı veya metrikler"),
      },
    },
    ({ konu }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Şu veriyi analiz et: ${konu}. Önce analyze_dataset aracıyla istatistikleri hesapla, ardından render_data_chart aracını kullanarak etkileşimli görsel grafiğini çiz ve bulgularını özetle.`,
          },
        },
      ],
    })
  );
}
