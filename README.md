# AI MCP + MCP-UI Başlangıç Sunucusu (`ai-mcp-ui-server`)

Yapay zeka asistanları (Antigravity, Claude Desktop, Cursor ve özel MCP istemcileri) için **hem arka plan araçlarını (MCP Tools)** hem de **etkileşimli görsel arayüz panellerini (MCP-UI / MCP Apps)** tek çatı altında sunan modüler TypeScript başlangıç şablonu.

---

## Öne Çıkan Özellikler

### 1. Görsel MCP-UI (MCP Apps) Araçları (`src/tools/uiTools.ts`)
- **`open_ai_dashboard`**: Sohbet içinde, yan panelde (`+` menüsü) veya sol kenar çubuğunda tam ekran açılabilen 4 sekmeli etkileşimli kontrol paneli:
  - **Genel Bakış**: Görev/not sayaçları, canlı CPU & RAM çubuğu ve son grafik kartı.
  - **Görev Panosu**: Arayüzden anlık görev ekleme, durum değiştirme (`Yapılacak` -> `Sürüyor` -> `Tamamlandı`), silme, **sohbete mesaj gönderme** (`app.sendMessage`) ve **bir sonraki mesaja bağlam ekleme** (`app.updateModelContext`).
  - **AI Notlar**: Kalıcı bellek notları oluşturma ve tek tıkla yapay zeka bağlamına iliştirme.
  - **Grafikler**: Kayıtlı grafikler arasında Sütun / Çizgi / Halka görünümü değiştirme.
- **`render_data_chart`**: Yapay zekanın sayısal verileri sohbetin tam ortasında etkileşimli **Sütun (Bar)**, **Çizgi (Line)** veya **Halka (Donut)** grafiği olarak çizmesini sağlar.
- **Uygulama İçi Özel Araçlar (`visibility: ["app"]`)**: `app_create_task`, `app_toggle_task`, `app_delete_task`, `app_save_note`, `app_delete_note`, `app_refresh_state` — yapay zekanın araç listesini kirletmeden yalnızca arayüz butonları tarafından çağrılır.

### 2. Arka Plan MCP Araçları (`src/tools/backgroundTools.ts`)
- **`manage_tasks`**: Yapay zekanın sohbetten görev eklemesini, listelemesini, güncellemesini ve silmesini sağlar (değişiklikler anında görsel panele yansır).
- **`manage_notes`**: Yapay zeka için kalıcı bilgi/not kaydı ve anahtar kelime araması.
- **`get_system_metrics`**: Canlı CPU, bellek (RAM), işletim sistemi ve çalışma süresi bilgileri.
- **`analyze_dataset`**: Sayısal diziler üzerinde ortalama, medyan, standart sapma, min/maks ve trend analizi.

### 3. Hazır MCP Komut Şablonları (`src/prompts/starterPrompts.ts`)
- **`gunluk-is-plani`**: Görev ve notları tarayıp günlük plan çıkarır ve görsel paneli açar.
- **`veri-analiz-ve-grafik`**: Veriyi istatistiksel olarak analiz edip etkileşimli grafiğini çizer.

---

## Kurulum ve Derleme

```bash
npm install
npm run build
npm test
```

> **Not (Windows PowerShell):** PowerShell script kısıtlaması varsa `npm` yerine `npm.cmd run build` ve `npm.cmd test` komutlarını kullanabilirsiniz.

---

## Yapay Zekaya Bağlama

### Seçenek A: Antigravity / Genel `mcp_config.json` (Stdio)
`~/.gemini/config/mcp_config.json` dosyanıza şu bloğu ekleyin:

```json
{
  "mcpServers": {
    "ai-mcp-ui": {
      "command": "node",
      "args": [
        "C:/Users/ardad/.gemini/antigravity/scratch/ai-mcp-ui-server/dist/index.js"
      ]
    }
  }
}
```

### Seçenek B: Antigravity Eklentisi (Plugin) Olarak Paketleme
Yan panel (`+`) ve sol kenar çubuğu giriş noktalarının otomatik keşfedilmesi için `~/.gemini/config/plugins/ai-mcp-ui/` klasörü oluşturup içine `plugin.json` (`plugin.example.json` dosyasından) ve `mcp_config.json` ekleyebilirsiniz.

### Seçenek C: Uzak Bağlantı ve Tarayıcı Önizleme (Streamable HTTP)
Sunucuyu HTTP üzerinden çalıştırmak ve arayüzü tarayıcıda önizlemek için:

```bash
npm run start:http
```
- **MCP Endpoint**: `http://localhost:3001/mcp`
- **Tarayıcı UI Önizleme**: `http://localhost:3001/preview`

---

## Kendi Özelliklerinizi Nasıl Eklersiniz?

1. **Yeni bir arka plan aracı eklemek için**: `src/tools/backgroundTools.ts` içinde `server.registerTool(...)` bloğunu kopyalayıp kendi API veya veritabanı kodunuzu yazın.
2. **Yeni bir görsel arayüz aracı eklemek için**: `src/tools/uiTools.ts` içinde `registerAppTool(...)` ile aracınızı tanımlayın ve `src/ui/app.ts` içinde `structuredContent` verisini görselleştirin.
3. Değişiklikten sonra `npm run build` çalıştırmanız yeterlidir (`dist/ui/app.html` tek dosya olarak otomatik paketlenir).
