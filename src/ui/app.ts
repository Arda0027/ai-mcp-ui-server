import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type HostCapabilities = ReturnType<App["getHostCapabilities"]>;

type TaskStatus = "todo" | "in_progress" | "done";
type TaskPriority = "low" | "medium" | "high";
type ChartKind = "bar" | "line" | "donut";
type TabId = "overview" | "tasks" | "notes" | "charts";

interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  tag: string;
  createdAt: string;
  updatedAt: string;
}

interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  updatedAt: string;
}

interface ChartSeriesPoint {
  label: string;
  value: number;
  color?: string;
}

interface ChartSnapshot {
  id: string;
  title: string;
  chartType: ChartKind;
  unit?: string;
  summary?: string;
  series: ChartSeriesPoint[];
  createdAt: string;
}

interface SystemMetrics {
  hostname: string;
  platform: string;
  arch: string;
  nodeVersion: string;
  cpuCount: number;
  cpuModel: string;
  totalMemoryGb: number;
  freeMemoryGb: number;
  usedMemoryPercent: number;
  uptimeMinutes: number;
  timestamp: string;
}

interface DashboardPayload {
  viewType: "dashboard";
  activeTab: TabId;
  counts: {
    totalTasks: number;
    todo: number;
    inProgress: number;
    done: number;
    totalNotes: number;
    totalCharts: number;
  };
  tasks: TaskItem[];
  notes: NoteItem[];
  latestChart: ChartSnapshot | null;
  charts: ChartSnapshot[];
  system: SystemMetrics;
}

interface ChartPayload {
  viewType: "chart";
  chart: ChartSnapshot;
}

type AppPayload = DashboardPayload | ChartPayload;

const PALETTE = ["#6366f1", "#06b6d4", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6"];

const rootEl = document.getElementById("app")!;
const isStandalonePreview = window.parent === window;

const app = new App(
  { name: "AI MCP-UI Kontrol Paneli", version: "1.0.0" },
  {},
  { autoResize: true }
);

let hostCaps: HostCapabilities;
let isConnected = false;
let isBusy = false;
let currentPayload: AppPayload | null = null;
let activeTab: TabId = "overview";
let taskFilter: "all" | TaskStatus = "all";
let chartTypeOverrides: Record<string, ChartKind> = {};
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message: string): void {
  const existing = document.querySelector(".toast");
  if (existing) existing.remove();
  if (toastTimer) clearTimeout(toastTimer);

  const div = document.createElement("div");
  div.className = "toast";
  div.textContent = message;
  document.body.appendChild(div);
  toastTimer = setTimeout(() => div.remove(), 2600);
}

function statusLabel(status: TaskStatus): string {
  if (status === "todo") return "Yapılacak";
  if (status === "in_progress") return "Sürüyor";
  return "Tamamlandı";
}

function priorityLabel(priority: TaskPriority): string {
  if (priority === "high") return "Yüksek";
  if (priority === "medium") return "Orta";
  return "Düşük";
}

function renderChartVisual(chart: ChartSnapshot): string {
  const kind = chartTypeOverrides[chart.id] ?? chart.chartType;
  const pts = chart.series.length > 0 ? chart.series : [{ label: "Veri Yok", value: 0 }];
  const maxVal = Math.max(...pts.map((p) => p.value), 1);
  const sumVal = pts.reduce((acc, p) => acc + p.value, 0);
  const unitSuffix = chart.unit ? ` ${escapeHtml(chart.unit)}` : "";

  if (kind === "bar") {
    const cols = pts
      .map((pt, idx) => {
        const pct = Math.max(5, Math.round((pt.value / maxVal) * 100));
        const color = pt.color || PALETTE[idx % PALETTE.length];
        return `
          <div class="bar-col" title="${escapeHtml(pt.label)}: ${pt.value}${unitSuffix}">
            <span class="bar-val">${pt.value}</span>
            <div class="bar-rect" style="height:${pct}%;background:${escapeHtml(color)}"></div>
            <span class="bar-lbl">${escapeHtml(pt.label)}</span>
          </div>
        `;
      })
      .join("");
    return `<div class="chart-bars">${cols}</div>`;
  }

  if (kind === "line") {
    const width = 520;
    const height = 160;
    const padX = 34;
    const padY = 24;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;

    const coords = pts.map((pt, i) => {
      const x = pts.length === 1 ? width / 2 : padX + (i / (pts.length - 1)) * usableW;
      const y = padY + usableH - (pt.value / maxVal) * usableH;
      return { x, y, pt };
    });

    const polyPoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const areaPoints = `${coords[0].x.toFixed(1)},${height - padY} ${polyPoints} ${coords[coords.length - 1].x.toFixed(1)},${height - padY}`;

    const circles = coords
      .map(
        (c) => `
        <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="#6366f1" stroke="#fff" stroke-width="1.5" />
        <text x="${c.x.toFixed(1)}" y="${(c.y - 9).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="currentColor" opacity="0.85">${c.pt.value}</text>
        <text x="${c.x.toFixed(1)}" y="${height - 6}" text-anchor="middle" font-size="10.5" fill="currentColor" opacity="0.65">${escapeHtml(c.pt.label)}</text>
      `
      )
      .join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:168px;display:block;color:var(--text-primary)">
        <polygon points="${areaPoints}" fill="rgba(99,102,241,0.14)" />
        <polyline fill="none" stroke="#6366f1" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />
        ${circles}
      </svg>
    `;
  }

  // Donut chart
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = pts
    .map((pt, idx) => {
      const fraction = sumVal > 0 ? pt.value / sumVal : 0;
      const dash = fraction * circumference;
      const color = pt.color || PALETTE[idx % PALETTE.length];
      const el = `<circle cx="75" cy="75" r="${radius}" fill="transparent" stroke="${escapeHtml(color)}" stroke-width="20" stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 75 75)" />`;
      offset += dash;
      return el;
    })
    .join("");

  const legend = pts
    .map((pt, idx) => {
      const color = pt.color || PALETTE[idx % PALETTE.length];
      const pct = sumVal > 0 ? Math.round((pt.value / sumVal) * 100) : 0;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span style="width:9px;height:9px;border-radius:50%;background:${escapeHtml(color)};display:inline-block"></span>
            ${escapeHtml(pt.label)}
          </span>
          <strong>${pt.value}${unitSuffix} (%${pct})</strong>
        </div>
      `;
    })
    .join("");

  return `
    <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:6px 0">
      <svg viewBox="0 0 150 150" style="width:136px;height:136px;flex-shrink:0">
        ${slices}
        <text x="75" y="72" text-anchor="middle" font-size="11" fill="currentColor" opacity="0.65">Toplam</text>
        <text x="75" y="89" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${sumVal}</text>
      </svg>
      <div style="flex:1;min-width:160px;display:flex;flex-direction:column;gap:5px">
        ${legend}
      </div>
    </div>
  `;
}

function renderChartCard(chart: ChartSnapshot, standaloneWidget: boolean): string {
  const activeKind = chartTypeOverrides[chart.id] ?? chart.chartType;
  const total = chart.series.reduce((s, x) => s + x.value, 0);
  const avg = chart.series.length ? (total / chart.series.length).toFixed(1) : "0";
  const maxItem = chart.series.reduce(
    (best, cur) => (cur.value > best.value ? cur : best),
    chart.series[0] ?? { label: "-", value: 0 }
  );

  const canMessage = Boolean(hostCaps?.message) || isStandalonePreview;
  const canContext = Boolean(hostCaps?.updateModelContext) || isStandalonePreview;

  return `
    <div class="card">
      <div class="section-head">
        <div>
          <div class="section-title">${escapeHtml(chart.title)}</div>
          ${chart.summary ? `<div class="brand-sub">${escapeHtml(chart.summary)}</div>` : ""}
        </div>
        <div class="badges">
          <button class="btn btn-ghost ${activeKind === "bar" ? "btn-primary" : ""}" data-action="switch-chart-kind" data-chart-id="${escapeHtml(chart.id)}" data-kind="bar">Sütun</button>
          <button class="btn btn-ghost ${activeKind === "line" ? "btn-primary" : ""}" data-action="switch-chart-kind" data-chart-id="${escapeHtml(chart.id)}" data-kind="line">Çizgi</button>
          <button class="btn btn-ghost ${activeKind === "donut" ? "btn-primary" : ""}" data-action="switch-chart-kind" data-chart-id="${escapeHtml(chart.id)}" data-kind="donut">Halka</button>
        </div>
      </div>

      ${renderChartVisual(chart)}

      <div class="item-actions" style="margin-top:12px">
        <div class="badges">
          <span class="pill">Toplam: ${total}${chart.unit ? ` ${escapeHtml(chart.unit)}` : ""}</span>
          <span class="pill">Ortalama: ${avg}</span>
          <span class="pill">Zirve: ${escapeHtml(maxItem.label)} (${maxItem.value})</span>
        </div>
        <div class="badges">
          ${
            canContext
              ? `<button class="btn btn-ghost" data-action="attach-chart-context" data-chart-id="${escapeHtml(chart.id)}">Bağlama Ekle</button>`
              : ""
          }
          ${
            canMessage
              ? `<button class="btn btn-ghost btn-primary" data-action="ask-chart-analysis" data-chart-id="${escapeHtml(chart.id)}">AI ile Yorumla</button>`
              : ""
          }
          ${
            standaloneWidget
              ? `<button class="btn btn-ghost" data-action="open-full-dashboard">Tam Panele Geç</button>`
              : ""
          }
        </div>
      </div>
    </div>
  `;
}

function renderDashboard(data: DashboardPayload): string {
  const canMessage = Boolean(hostCaps?.message) || isStandalonePreview;
  const canContext = Boolean(hostCaps?.updateModelContext) || isStandalonePreview;

  const statusText = isConnected
    ? "MCP-UI Canlı"
    : isStandalonePreview
    ? "Tarayıcı Önizleme"
    : "Bağlanıyor...";

  const headerHtml = `
    <div class="topbar">
      <div class="brand">
        <div class="brand-icon">AI</div>
        <div>
          <div class="brand-title">AI MCP-UI Kontrol Merkezi</div>
          <div class="brand-sub">Arka plan araçları + Etkileşimli arayüz şablonu</div>
        </div>
      </div>
      <div class="status-group">
        <span class="pill">
          <span class="dot ${isConnected ? "" : "preview"}"></span>
          ${statusText}
        </span>
        <button class="btn btn-ghost" data-action="refresh" ${isBusy ? "disabled" : ""}>Yenile</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === "overview" ? "active" : ""}" data-action="set-tab" data-tab="overview">Genel Bakış</button>
      <button class="tab-btn ${activeTab === "tasks" ? "active" : ""}" data-action="set-tab" data-tab="tasks">Görevler (${data.counts.totalTasks})</button>
      <button class="tab-btn ${activeTab === "notes" ? "active" : ""}" data-action="set-tab" data-tab="notes">AI Notlar (${data.counts.totalNotes})</button>
      <button class="tab-btn ${activeTab === "charts" ? "active" : ""}" data-action="set-tab" data-tab="charts">Grafikler (${data.counts.totalCharts})</button>
    </div>
  `;

  if (activeTab === "overview") {
    return `
      ${headerHtml}
      <div class="grid-4">
        <div class="card">
          <div class="kpi-label">Toplam Görev</div>
          <div class="kpi-value">${data.counts.totalTasks}</div>
          <div class="kpi-foot">${data.counts.done} tamamlandı · ${data.counts.inProgress} sürüyor</div>
        </div>
        <div class="card">
          <div class="kpi-label">Bekleyen İşler</div>
          <div class="kpi-value">${data.counts.todo}</div>
          <div class="kpi-foot">Hemen başlanabilir</div>
        </div>
        <div class="card">
          <div class="kpi-label">AI Bellek Notları</div>
          <div class="kpi-value">${data.counts.totalNotes}</div>
          <div class="kpi-foot">Kalıcı bilgi parçacıkları</div>
        </div>
        <div class="card">
          <div class="kpi-label">Sistem RAM</div>
          <div class="kpi-value">%${data.system.usedMemoryPercent}</div>
          <div class="kpi-foot">${data.system.freeMemoryGb} GB boş / ${data.system.totalMemoryGb} GB</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="section-head">
            <span class="section-title">Canlı Sunucu Telemetrisi</span>
            <span class="pill">${escapeHtml(data.system.nodeVersion)}</span>
          </div>
          <div class="item-desc"><strong>İşlemci:</strong> ${escapeHtml(data.system.cpuModel)} (${data.system.cpuCount} çekirdek)</div>
          <div class="item-desc" style="margin-top:4px"><strong>Platform:</strong> ${escapeHtml(data.system.platform)} · Çalışma: ${data.system.uptimeMinutes} dk</div>
          <div style="margin-top:10px;font-size:11.5px;color:var(--text-secondary)">Bellek Kullanımı (%${data.system.usedMemoryPercent})</div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.min(100, data.system.usedMemoryPercent)}%"></div>
          </div>

          ${
            canMessage
              ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
                <button class="btn btn-primary" data-action="prompt-daily-plan">AI ile Günlük Plan Oluştur</button>
                <button class="btn" data-action="prompt-system-check">Sistem Durumunu Yorumla</button>
              </div>
              `
              : ""
          }
        </div>

        ${
          data.latestChart
            ? renderChartCard(data.latestChart, false)
            : `<div class="card empty">Henüz grafik oluşturulmadı. Sohbette render_data_chart aracını çağırabilirsiniz.</div>`
        }
      </div>
    `;
  }

  if (activeTab === "tasks") {
    const filtered =
      taskFilter === "all"
        ? data.tasks
        : data.tasks.filter((t) => t.status === taskFilter);

    const taskCards =
      filtered.length === 0
        ? `<div class="empty">Bu filtrede görev bulunmuyor.</div>`
        : filtered
            .map(
              (t) => `
              <div class="item-card">
                <div class="item-top">
                  <div>
                    <div class="item-title ${t.status === "done" ? "done" : ""}">${escapeHtml(t.title)}</div>
                    ${t.description ? `<div class="item-desc">${escapeHtml(t.description)}</div>` : ""}
                  </div>
                  <span class="badge badge-status st-${t.status}" title="Durumu değiştirmek için tıklayın" data-action="toggle-task" data-id="${escapeHtml(t.id)}">
                    ${statusLabel(t.status)}
                  </span>
                </div>
                <div class="item-actions">
                  <div class="badges">
                    <span class="badge pr-${t.priority}">Öncelik: ${priorityLabel(t.priority)}</span>
                    <span class="pill">#${escapeHtml(t.tag)}</span>
                  </div>
                  <div class="badges">
                    ${
                      canContext
                        ? `<button class="btn btn-ghost" data-action="attach-task-context" data-id="${escapeHtml(t.id)}">Bağlama Ekle</button>`
                        : ""
                    }
                    ${
                      canMessage
                        ? `<button class="btn btn-ghost" data-action="ask-task-help" data-id="${escapeHtml(t.id)}">AI ile Çöz</button>`
                        : ""
                    }
                    <button class="btn btn-ghost btn-danger" data-action="delete-task" data-id="${escapeHtml(t.id)}">Sil</button>
                  </div>
                </div>
              </div>
            `
            )
            .join("");

    return `
      ${headerHtml}
      <div class="card">
        <div class="section-head">
          <span class="section-title">Yeni Görev Ekle</span>
        </div>
        <form id="new-task-form">
          <div class="form-row">
            <input class="input input-grow" name="title" placeholder="Görev başlığı yazın..." required />
            <select class="select" name="priority">
              <option value="medium">Orta Öncelik</option>
              <option value="high">Yüksek Öncelik</option>
              <option value="low">Düşük Öncelik</option>
            </select>
            <input class="input" name="tag" placeholder="Etiket (ör. API)" style="width:125px" />
            <button type="submit" class="btn btn-primary" ${isBusy ? "disabled" : ""}>+ Ekle</button>
          </div>
          <input class="input" name="description" placeholder="İsteğe bağlı kısa açıklama..." style="width:100%" />
        </form>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-ghost ${taskFilter === "all" ? "btn-primary" : ""}" data-action="filter-task" data-filter="all">Tümü (${data.counts.totalTasks})</button>
        <button class="btn btn-ghost ${taskFilter === "todo" ? "btn-primary" : ""}" data-action="filter-task" data-filter="todo">Yapılacak (${data.counts.todo})</button>
        <button class="btn btn-ghost ${taskFilter === "in_progress" ? "btn-primary" : ""}" data-action="filter-task" data-filter="in_progress">Sürüyor (${data.counts.inProgress})</button>
        <button class="btn btn-ghost ${taskFilter === "done" ? "btn-primary" : ""}" data-action="filter-task" data-filter="done">Tamamlandı (${data.counts.done})</button>
      </div>

      <div class="list">${taskCards}</div>
    `;
  }

  if (activeTab === "notes") {
    const noteCards =
      data.notes.length === 0
        ? `<div class="empty">Henüz kayıtlı not bulunmuyor.</div>`
        : data.notes
            .map(
              (n) => `
              <div class="item-card">
                <div class="item-top">
                  <div class="item-title">${n.pinned ? "📌 " : ""}${escapeHtml(n.title)}</div>
                  <span class="pill">${escapeHtml(n.category)}</span>
                </div>
                <div class="item-desc">${escapeHtml(n.content)}</div>
                <div class="item-actions">
                  <span class="brand-sub">Güncelleme: ${new Date(n.updatedAt).toLocaleString("tr-TR")}</span>
                  <div class="badges">
                    ${
                      canContext
                        ? `<button class="btn btn-ghost" data-action="attach-note-context" data-id="${escapeHtml(n.id)}">Bağlama Ekle</button>`
                        : ""
                    }
                    <button class="btn btn-ghost btn-danger" data-action="delete-note" data-id="${escapeHtml(n.id)}">Sil</button>
                  </div>
                </div>
              </div>
            `
            )
            .join("");

    return `
      ${headerHtml}
      <div class="card">
        <div class="section-head">
          <span class="section-title">Yapay Zeka Belleğine Not Kaydet</span>
        </div>
        <form id="new-note-form">
          <div class="form-row">
            <input class="input input-grow" name="title" placeholder="Not başlığı..." required />
            <input class="input" name="category" placeholder="Kategori (ör. Mimari)" style="width:155px" />
            <button type="submit" class="btn btn-primary" ${isBusy ? "disabled" : ""}>Kaydet</button>
          </div>
          <textarea class="textarea" name="content" placeholder="Yapay zekanın hatırlamasını istediğiniz bilgi veya kuralları yazın..." required></textarea>
        </form>
      </div>

      <div class="list">${noteCards}</div>
    `;
  }

  // Charts tab
  const chartsHtml =
    data.charts.length === 0
      ? `<div class="card empty">Henüz grafik yok. Sohbette yapay zekadan grafik çizmesini isteyebilirsiniz.</div>`
      : data.charts.map((c) => renderChartCard(c, false)).join("");

  return `
    ${headerHtml}
    <div class="list">${chartsHtml}</div>
  `;
}

function render(): void {
  if (!currentPayload) {
    rootEl.innerHTML = `<div class="card empty">Veri bekleniyor...</div>`;
    return;
  }

  if (currentPayload.viewType === "chart") {
    rootEl.innerHTML = renderChartCard(currentPayload.chart, true);
    return;
  }

  rootEl.innerHTML = renderDashboard(currentPayload);
}

function applyPayload(raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const candidate = raw as Partial<AppPayload>;
  if (candidate.viewType === "chart" && candidate.chart) {
    currentPayload = candidate as ChartPayload;
    render();
    return;
  }
  if (candidate.viewType === "dashboard") {
    const dash = candidate as DashboardPayload;
    currentPayload = dash;
    if (dash.activeTab) {
      activeTab = dash.activeTab;
    }
    render();
  }
}

async function callServerAction(
  toolName: string,
  toolArgs: Record<string, unknown>,
  toastText?: string
): Promise<void> {
  if (isStandalonePreview && !isConnected) {
    handleStandaloneAction(toolName, toolArgs);
    if (toastText) showToast(toastText);
    return;
  }

  try {
    isBusy = true;
    render();
    const result = await app.callServerTool({
      name: toolName,
      arguments: toolArgs,
    });
    isBusy = false;
    if (!result.isError && result.structuredContent) {
      applyPayload(result.structuredContent);
      if (toastText) showToast(toastText);
    } else {
      render();
      showToast("İşlem sırasında sunucu hatası oluştu");
    }
  } catch (err) {
    isBusy = false;
    render();
    showToast(`Hata: ${err instanceof Error ? err.message : "Bilinmeyen hata"}`);
  }
}

function findChartById(chartId: string): ChartSnapshot | undefined {
  if (!currentPayload) return undefined;
  if (currentPayload.viewType === "chart") {
    return currentPayload.chart.id === chartId ? currentPayload.chart : undefined;
  }
  return currentPayload.charts.find((c) => c.id === chartId);
}

// Event Delegation for buttons
rootEl.addEventListener("click", async (ev) => {
  const target = (ev.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "set-tab") {
    const nextTab = target.dataset.tab as TabId | undefined;
    if (nextTab) {
      activeTab = nextTab;
      if (currentPayload?.viewType === "dashboard") {
        currentPayload.activeTab = nextTab;
      }
      render();
    }
    return;
  }

  if (action === "filter-task") {
    taskFilter = (target.dataset.filter as "all" | TaskStatus) || "all";
    render();
    return;
  }

  if (action === "switch-chart-kind") {
    const cid = target.dataset.chartId;
    const kind = target.dataset.kind as ChartKind | undefined;
    if (cid && kind) {
      chartTypeOverrides[cid] = kind;
      render();
    }
    return;
  }

  if (action === "refresh" || action === "open-full-dashboard") {
    await callServerAction(
      "app_refresh_state",
      { activeTab: action === "open-full-dashboard" ? "charts" : activeTab },
      "Veriler güncellendi"
    );
    return;
  }

  if (action === "toggle-task") {
    const id = target.dataset.id;
    if (id) {
      await callServerAction(
        "app_toggle_task",
        { id, activeTab: "tasks" },
        "Görev durumu güncellendi"
      );
    }
    return;
  }

  if (action === "delete-task") {
    const id = target.dataset.id;
    if (id) {
      await callServerAction("app_delete_task", { id, activeTab: "tasks" }, "Görev silindi");
    }
    return;
  }

  if (action === "delete-note") {
    const id = target.dataset.id;
    if (id) {
      await callServerAction("app_delete_note", { id, activeTab: "notes" }, "Not silindi");
    }
    return;
  }

  if (action === "attach-task-context" && currentPayload?.viewType === "dashboard") {
    const task = currentPayload.tasks.find((t) => t.id === target.dataset.id);
    if (!task) return;
    const text = `Seçili Görev [${task.id}]: "${task.title}" (Durum: ${statusLabel(task.status)}, Öncelik: ${priorityLabel(task.priority)}, Etiket: ${task.tag})\nAçıklama: ${task.description || "Yok"}`;
    if (isConnected && hostCaps?.updateModelContext) {
      await app.updateModelContext({ content: [{ type: "text", text }] });
      showToast("Görev bir sonraki mesajınıza bağlam olarak eklendi");
    } else {
      showToast("Önizleme: Bağlam metni hazırlandı");
    }
    return;
  }

  if (action === "attach-note-context" && currentPayload?.viewType === "dashboard") {
    const note = currentPayload.notes.find((n) => n.id === target.dataset.id);
    if (!note) return;
    const text = `AI Bellek Notu [${note.category}] - ${note.title}:\n${note.content}`;
    if (isConnected && hostCaps?.updateModelContext) {
      await app.updateModelContext({ content: [{ type: "text", text }] });
      showToast("Not bir sonraki mesajınıza bağlam olarak eklendi");
    } else {
      showToast("Önizleme: Not bağlamı hazırlandı");
    }
    return;
  }

  if (action === "attach-chart-context") {
    const chart = findChartById(target.dataset.chartId || "");
    if (!chart) return;
    const lines = chart.series.map((s) => `- ${s.label}: ${s.value} ${chart.unit || ""}`).join("\n");
    const text = `Grafik Verisi: ${chart.title}\n${chart.summary || ""}\n${lines}`;
    if (isConnected && hostCaps?.updateModelContext) {
      await app.updateModelContext({ content: [{ type: "text", text }] });
      showToast("Grafik verisi bir sonraki mesajınıza eklendi");
    } else {
      showToast("Önizleme: Grafik bağlamı hazırlandı");
    }
    return;
  }

  if (action === "ask-task-help" && currentPayload?.viewType === "dashboard") {
    const task = currentPayload.tasks.find((t) => t.id === target.dataset.id);
    if (!task) return;
    const prompt = `"${task.title}" görevini tamamlamam için adım adım uygulama planı çıkarır mısın?${task.description ? ` Detay: ${task.description}` : ""}`;
    if (isConnected && hostCaps?.message) {
      await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
      showToast("İstek sohbete gönderildi");
    } else {
      showToast("Önizleme modunda sohbet mesajı simüle edildi");
    }
    return;
  }

  if (action === "ask-chart-analysis") {
    const chart = findChartById(target.dataset.chartId || "");
    if (!chart) return;
    const seriesSummary = chart.series.map((s) => `${s.label}=${s.value}`).join(", ");
    const prompt = `"${chart.title}" grafiğindeki verileri (${seriesSummary}) analiz edip öne çıkan eğilimleri ve önerilerini yazar mısın?`;
    if (isConnected && hostCaps?.message) {
      await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
      showToast("Analiz isteği sohbete gönderildi");
    } else {
      showToast("Önizleme modunda analiz isteği simüle edildi");
    }
    return;
  }

  if (action === "prompt-daily-plan") {
    const prompt = "Mevcut MCP görevlerimi ve notlarımı inceleyip bugün hangi sırayla ilerlemem gerektiğini planlar mısın?";
    if (isConnected && hostCaps?.message) {
      await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
      showToast("Planlama isteği sohbete gönderildi");
    } else {
      showToast("Önizleme modunda mesaj simüle edildi");
    }
    return;
  }

  if (action === "prompt-system-check") {
    const prompt = "get_system_metrics aracını kullanarak bilgisayarımın bellek ve işlemci durumunu kontrol edip özetler misin?";
    if (isConnected && hostCaps?.message) {
      await app.sendMessage({ role: "user", content: [{ type: "text", text: prompt }] });
      showToast("Sistem kontrol isteği sohbete gönderildi");
    } else {
      showToast("Önizleme modunda mesaj simüle edildi");
    }
  }
});

// Event Delegation for forms
rootEl.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = ev.target as HTMLFormElement;

  if (form.id === "new-task-form") {
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    if (!title) return;
    await callServerAction(
      "app_create_task",
      {
        title,
        priority: String(fd.get("priority") || "medium"),
        tag: String(fd.get("tag") || "Genel").trim() || "Genel",
        description: String(fd.get("description") || "").trim(),
        activeTab: "tasks",
      },
      "Yeni görev eklendi"
    );
    return;
  }

  if (form.id === "new-note-form") {
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    const content = String(fd.get("content") || "").trim();
    if (!title || !content) return;
    await callServerAction(
      "app_save_note",
      {
        title,
        category: String(fd.get("category") || "Genel").trim() || "Genel",
        content,
        activeTab: "notes",
      },
      "Not kaydedildi"
    );
  }
});

// Standalone browser preview fallback (only when opened directly outside an MCP host iframe)
function createPreviewPayload(): DashboardPayload {
  const now = new Date().toISOString();
  return {
    viewType: "dashboard",
    activeTab: "overview",
    counts: { totalTasks: 2, todo: 1, inProgress: 1, done: 0, totalNotes: 1, totalCharts: 1 },
    tasks: [
      {
        id: "demo-1",
        title: "MCP-UI sunucusunu yapay zeka istemcisine bağla",
        description: "mcp_config.json içine sunucu yolunu ekleyerek araçları etkinleştirin.",
        status: "in_progress",
        priority: "high",
        tag: "Kurulum",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "demo-2",
        title: "Yeni özel araç ekle",
        description: "src/tools klasöründeki şablonları kullanarak kendi iş mantığınızı ekleyin.",
        status: "todo",
        priority: "medium",
        tag: "Geliştirme",
        createdAt: now,
        updatedAt: now,
      },
    ],
    notes: [
      {
        id: "note-demo",
        title: "Tarayıcı Önizleme Modu",
        content: "Şu an HTML dosyasını doğrudan tarayıcıda görüntülüyorsunuz. Antigravity içinde açıldığında tüm işlemler canlı MCP sunucusuna kaydedilir.",
        category: "Bilgi",
        pinned: true,
        updatedAt: now,
      },
    ],
    latestChart: {
      id: "chart-demo",
      title: "Örnek Haftalık Performans",
      chartType: "bar",
      unit: "işlem",
      summary: "Tarayıcı önizleme verisi",
      series: [
        { label: "Pzt", value: 18 },
        { label: "Sal", value: 29 },
        { label: "Çar", value: 24 },
        { label: "Per", value: 41 },
        { label: "Cum", value: 36 },
      ],
      createdAt: now,
    },
    charts: [
      {
        id: "chart-demo",
        title: "Örnek Haftalık Performans",
        chartType: "bar",
        unit: "işlem",
        summary: "Tarayıcı önizleme verisi",
        series: [
          { label: "Pzt", value: 18 },
          { label: "Sal", value: 29 },
          { label: "Çar", value: 24 },
          { label: "Per", value: 41 },
          { label: "Cum", value: 36 },
        ],
        createdAt: now,
      },
    ],
    system: {
      hostname: "local-preview",
      platform: "Preview OS",
      arch: "x64",
      nodeVersion: "v20+",
      cpuCount: 8,
      cpuModel: "Önizleme İşlemcisi",
      totalMemoryGb: 16,
      freeMemoryGb: 6.4,
      usedMemoryPercent: 60,
      uptimeMinutes: 120,
      timestamp: now,
    },
  };
}

function handleStandaloneAction(toolName: string, args: Record<string, unknown>): void {
  if (!currentPayload || currentPayload.viewType !== "dashboard") return;
  if (toolName === "app_create_task") {
    currentPayload.tasks.unshift({
      id: `demo-${Date.now()}`,
      title: String(args.title || ""),
      description: String(args.description || ""),
      priority: (args.priority as TaskPriority) || "medium",
      tag: String(args.tag || "Genel"),
      status: "todo",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } else if (toolName === "app_toggle_task") {
    const t = currentPayload.tasks.find((x) => x.id === args.id);
    if (t) {
      t.status = t.status === "todo" ? "in_progress" : t.status === "in_progress" ? "done" : "todo";
    }
  } else if (toolName === "app_delete_task") {
    currentPayload.tasks = currentPayload.tasks.filter((x) => x.id !== args.id);
  } else if (toolName === "app_save_note") {
    currentPayload.notes.unshift({
      id: `note-${Date.now()}`,
      title: String(args.title || ""),
      content: String(args.content || ""),
      category: String(args.category || "Genel"),
      pinned: false,
      updatedAt: new Date().toISOString(),
    });
  } else if (toolName === "app_delete_note") {
    currentPayload.notes = currentPayload.notes.filter((x) => x.id !== args.id);
  }

  currentPayload.counts = {
    totalTasks: currentPayload.tasks.length,
    todo: currentPayload.tasks.filter((t) => t.status === "todo").length,
    inProgress: currentPayload.tasks.filter((t) => t.status === "in_progress").length,
    done: currentPayload.tasks.filter((t) => t.status === "done").length,
    totalNotes: currentPayload.notes.length,
    totalCharts: currentPayload.charts.length,
  };
  render();
}

// Register MCP App lifecycle handlers BEFORE calling connect()
app.ontoolinput = (params) => {
  const tabArg = params.arguments?.tab as TabId | undefined;
  if (tabArg) activeTab = tabArg;
};

app.ontoolresult = (result) => {
  if (result.structuredContent) {
    applyPayload(result.structuredContent);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot(): Promise<void> {
  if (isStandalonePreview) {
    currentPayload = createPreviewPayload();
    render();
    return;
  }

  try {
    await app.connect();
    isConnected = true;
    hostCaps = app.getHostCapabilities();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    if (currentPayload) render();
  } catch (err) {
    rootEl.innerHTML = `<div class="card empty">MCP Host bağlantısı kurulamadı: ${escapeHtml(
      err instanceof Error ? err.message : String(err)
    )}</div>`;
  }
}

void boot();
