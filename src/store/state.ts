import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high";

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  tag: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  updatedAt: string;
}

export interface ChartSeriesPoint {
  label: string;
  value: number;
  color?: string;
}

export interface ChartSnapshot {
  id: string;
  title: string;
  chartType: "bar" | "line" | "donut";
  unit?: string;
  summary?: string;
  series: ChartSeriesPoint[];
  createdAt: string;
}

export interface SystemMetrics {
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

export interface StoreData {
  tasks: TaskItem[];
  notes: NoteItem[];
  charts: ChartSnapshot[];
}

function createSeedData(): StoreData {
  const now = new Date().toISOString();
  return {
    tasks: [
      {
        id: "tsk-1",
        title: "Özel API entegrasyon aracını ekle",
        description: "src/tools/backgroundTools.ts içine kendi REST veya veritabanı sorgu aracınızı ekleyin.",
        status: "in_progress",
        priority: "high",
        tag: "Geliştirme",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "tsk-2",
        title: "MCP-UI panelini Antigravity üzerinden test et",
        description: "open_ai_dashboard aracını çalıştırarak etkileşimli arayüzü sohbette veya yan panelde açın.",
        status: "todo",
        priority: "medium",
        tag: "Arayüz",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "tsk-3",
        title: "Temel MCP + MCP-UI sunucu şablonunu hazırla",
        description: "Hem arka plan araçları hem de görsel bileşenler tek sunucuda birleştirildi.",
        status: "done",
        priority: "high",
        tag: "Altyapı",
        createdAt: now,
        updatedAt: now,
      },
    ],
    notes: [
      {
        id: "nte-1",
        title: "Mimari Özeti",
        content:
          "Bu sunucu @modelcontextprotocol/sdk ve @modelcontextprotocol/ext-apps kullanır. Görsel araçlar ui:// kaynağını işaret eder ve etkileşimler app-only araçlarla anlık kaydedilir.",
        category: "Dokümantasyon",
        pinned: true,
        updatedAt: now,
      },
      {
        id: "nte-2",
        title: "Yeni Araç Ekleme İpucu",
        content:
          "Sadece yapay zekanın çağıracağı arka plan araçlarını backgroundTools.ts dosyasına, arayüz döndüren araçları ise uiTools.ts dosyasına ekleyebilirsiniz.",
        category: "Rehber",
        pinned: false,
        updatedAt: now,
      },
    ],
    charts: [
      {
        id: "cht-1",
        title: "Haftalık Yapay Zeka Araç Kullanımı",
        chartType: "bar",
        unit: "çağrı",
        summary: "Son 5 gündeki örnek MCP araç çağrı dağılımı",
        series: [
          { label: "Pzt", value: 24, color: "#6366f1" },
          { label: "Sal", value: 38, color: "#8b5cf6" },
          { label: "Çar", value: 31, color: "#06b6d4" },
          { label: "Per", value: 52, color: "#10b981" },
          { label: "Cum", value: 47, color: "#f59e0b" },
        ],
        createdAt: now,
      },
    ],
  };
}

export class StateStore {
  private readonly filePath: string;
  private data: StoreData;

  constructor(dataDir?: string) {
    const resolvedDir =
      dataDir ||
      process.env.MCP_DATA_DIR ||
      path.resolve(__dirname, "..", "data");
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.filePath = path.join(resolvedDir, "store.json");
    this.data = this.loadOrSeed();
  }

  private loadOrSeed(): StoreData {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        return {
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
          charts: Array.isArray(parsed.charts) ? parsed.charts : [],
        };
      }
    } catch {
      // Fall back to fresh seed data if file is corrupted
    }
    const seed = createSeedData();
    this.persist(seed);
    return seed;
  }

  private persist(next: StoreData = this.data): void {
    this.data = next;
    fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), "utf8");
  }

  public getSnapshot(activeTab: "overview" | "tasks" | "notes" | "charts" = "overview") {
    const counts = {
      totalTasks: this.data.tasks.length,
      todo: this.data.tasks.filter((t) => t.status === "todo").length,
      inProgress: this.data.tasks.filter((t) => t.status === "in_progress").length,
      done: this.data.tasks.filter((t) => t.status === "done").length,
      totalNotes: this.data.notes.length,
      totalCharts: this.data.charts.length,
    };

    return {
      viewType: "dashboard" as const,
      activeTab,
      counts,
      tasks: this.data.tasks,
      notes: this.data.notes,
      latestChart: this.data.charts[0] ?? null,
      charts: this.data.charts,
      system: this.getSystemMetrics(),
    };
  }

  public getSystemMetrics(): SystemMetrics {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const cpus = os.cpus();

    return {
      hostname: os.hostname(),
      platform: `${os.type()} (${os.platform()})`,
      arch: os.arch(),
      nodeVersion: process.version,
      cpuCount: cpus.length,
      cpuModel: cpus[0]?.model?.trim() || "CPU",
      totalMemoryGb: Number((totalMem / 1024 ** 3).toFixed(2)),
      freeMemoryGb: Number((freeMem / 1024 ** 3).toFixed(2)),
      usedMemoryPercent: Number(((usedMem / totalMem) * 100).toFixed(1)),
      uptimeMinutes: Math.round(os.uptime() / 60),
      timestamp: new Date().toISOString(),
    };
  }

  // --- Task Operations ---
  public listTasks(status?: TaskStatus): TaskItem[] {
    if (!status) return [...this.data.tasks];
    return this.data.tasks.filter((t) => t.status === status);
  }

  public createTask(input: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    tag?: string;
    status?: TaskStatus;
  }): TaskItem {
    const now = new Date().toISOString();
    const item: TaskItem = {
      id: `tsk-${crypto.randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      description: (input.description ?? "").trim(),
      status: input.status ?? "todo",
      priority: input.priority ?? "medium",
      tag: (input.tag ?? "Genel").trim() || "Genel",
      createdAt: now,
      updatedAt: now,
    };
    this.data.tasks.unshift(item);
    this.persist();
    return item;
  }

  public updateTask(
    id: string,
    patch: Partial<Pick<TaskItem, "title" | "description" | "status" | "priority" | "tag">>
  ): TaskItem | null {
    const idx = this.data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const current = this.data.tasks[idx];
    const updated: TaskItem = {
      ...current,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.tag !== undefined ? { tag: patch.tag.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.data.tasks[idx] = updated;
    this.persist();
    return updated;
  }

  public cycleTaskStatus(id: string): TaskItem | null {
    const current = this.data.tasks.find((t) => t.id === id);
    if (!current) return null;
    const nextOrder: Record<TaskStatus, TaskStatus> = {
      todo: "in_progress",
      in_progress: "done",
      done: "todo",
    };
    return this.updateTask(id, { status: nextOrder[current.status] });
  }

  public deleteTask(id: string): boolean {
    const prevLen = this.data.tasks.length;
    this.data.tasks = this.data.tasks.filter((t) => t.id !== id);
    if (this.data.tasks.length !== prevLen) {
      this.persist();
      return true;
    }
    return false;
  }

  // --- Note Operations ---
  public listNotes(query?: string): NoteItem[] {
    if (!query?.trim()) return [...this.data.notes];
    const q = query.toLowerCase();
    return this.data.notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q)
    );
  }

  public saveNote(input: {
    id?: string;
    title: string;
    content: string;
    category?: string;
    pinned?: boolean;
  }): NoteItem {
    const now = new Date().toISOString();
    if (input.id) {
      const idx = this.data.notes.findIndex((n) => n.id === input.id);
      if (idx !== -1) {
        const existing = this.data.notes[idx];
        const updated: NoteItem = {
          ...existing,
          title: input.title.trim(),
          content: input.content.trim(),
          category: (input.category ?? existing.category).trim() || "Genel",
          pinned: input.pinned ?? existing.pinned,
          updatedAt: now,
        };
        this.data.notes[idx] = updated;
        this.persist();
        return updated;
      }
    }

    const created: NoteItem = {
      id: `nte-${crypto.randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      content: input.content.trim(),
      category: (input.category ?? "Genel").trim() || "Genel",
      pinned: input.pinned ?? false,
      updatedAt: now,
    };
    this.data.notes.unshift(created);
    this.persist();
    return created;
  }

  public deleteNote(id: string): boolean {
    const prevLen = this.data.notes.length;
    this.data.notes = this.data.notes.filter((n) => n.id !== id);
    if (this.data.notes.length !== prevLen) {
      this.persist();
      return true;
    }
    return false;
  }

  // --- Chart Operations ---
  public saveChart(input: {
    title: string;
    chartType: "bar" | "line" | "donut";
    unit?: string;
    summary?: string;
    series: ChartSeriesPoint[];
  }): ChartSnapshot {
    const chart: ChartSnapshot = {
      id: `cht-${crypto.randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      chartType: input.chartType,
      unit: input.unit?.trim(),
      summary: input.summary?.trim(),
      series: input.series,
      createdAt: new Date().toISOString(),
    };
    this.data.charts.unshift(chart);
    if (this.data.charts.length > 20) {
      this.data.charts = this.data.charts.slice(0, 20);
    }
    this.persist();
    return chart;
  }
}
