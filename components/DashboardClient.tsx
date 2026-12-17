"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Wallet,
  Database,
  Key,
  BookOpen,
  Settings,
  TrendingUp,
  CheckCircle2,
  Activity,
  Clock,
  AlertTriangle,
} from "lucide-react";
import RedeemPanel from "./RedeemPanel";
import VoucherDatabaseTable from "./VoucherDatabaseTable";
import ApiKeysPanel from "./ApiKeysPanel";
import ApiDocsPanel from "./ApiDocsPanel";
import SettingsPanel from "./SettingsPanel";
import {
  VoucherRecord,
  VoucherStats,
  ApiClientRecord,
  WebhookDeliveryRecord,
  SystemSettingsState,
} from "@/lib/types";

type TabId = "overview" | "database" | "keys" | "docs" | "settings";

const DEFAULT_STATS: VoucherStats = {
  totalAmount: 0,
  todayAmount: 0,
  todaySuccessCount: 0,
  successCount: 0,
  failedCount: 0,
  successRate: 0,
  avgExecutionMs: 0,
  transports: [],
};

const DEFAULT_SETTINGS: SystemSettingsState = {
  truemoney_phone: "",
  master_api_key: "",
  angpao_api_endpoint: "",
  tmn_proxy_url: "",
  discord_webhook_url: "",
  prevent_duplicate_redeem: "true",
};

export default function DashboardClient() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [stats, setStats] = useState<VoucherStats>(DEFAULT_STATS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [includeMock, setIncludeMock] = useState(true);
  const [loadingVouchers, setLoadingVouchers] = useState(true);

  const [clients, setClients] = useState<ApiClientRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookDeliveryRecord[]>([]);
  const [settings, setSettings] = useState<SystemSettingsState>(DEFAULT_SETTINGS);
  const [dbWarning, setDbWarning] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    setLoadingVouchers(true);
    try {
      const q = new URLSearchParams({
        page: String(page),
        limit: "15",
        includeMock: String(includeMock),
      });
      if (search.trim()) q.set("search", search.trim());
      if (statusFilter) q.set("status", statusFilter);
      if (sourceFilter) q.set("source", sourceFilter);

      const res = await fetch(`/api/vouchers?${q.toString()}`);
      const json = await res.json();
      if (json.success) {
        setVouchers(json.items || []);
        setStats(json.stats || DEFAULT_STATS);
        setTotal(json.pagination?.total || 0);
        setTotalPages(json.pagination?.totalPages || 1);
      }
    } catch {
    } finally {
      setLoadingVouchers(false);
    }
  }, [page, search, statusFilter, sourceFilter, includeMock]);

  const loadKeysAndWebhooks = useCallback(async () => {
    try {
      const res = await fetch("/api/keys");
      const json = await res.json();
      if (json.success) {
        setClients(json.clients || []);
        setWebhooks(json.webhooks || []);
      }
    } catch {}
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/settings");
      const json = await res.json();
      if (json.success && json.settings) {
        setSettings(json.settings);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadVouchers();
  }, [loadVouchers]);

  useEffect(() => {
    loadKeysAndWebhooks();
    loadSettings();
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => {
        if (!h.ok && h.error) {
          setDbWarning(h.error);
        } else {
          setDbWarning(null);
        }
      })
      .catch(() => {});
  }, [loadKeysAndWebhooks, loadSettings]);

  async function handleDeleteVoucher(id: string) {
    if (!confirm("ต้องการลบรายการนี้ออกจากฐานข้อมูลใช่หรือไม่?")) return;
    await fetch(`/api/vouchers/${id}`, { method: "DELETE" });
    loadVouchers();
  }

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "overview", label: "รับซอง & ภาพรวม", icon: <Wallet className="h-4 w-4" /> },
    { id: "database", label: "ฐานข้อมูลซอง", icon: <Database className="h-4 w-4" /> },
    { id: "keys", label: "API Keys & Webhooks", icon: <Key className="h-4 w-4" /> },
    { id: "docs", label: "คู่มือ API", icon: <BookOpen className="h-4 w-4" /> },
    { id: "settings", label: "ตั้งค่าระบบ", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(249,115,22,0.12),_transparent_50%)] pb-16">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/20">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                AngpaoDB <span className="text-orange-400">TrueMoney</span>
              </h1>
              <p className="text-[11px] text-slate-400">ระบบฐานข้อมูลรับซองของขวัญ TrueMoney Wallet & API v1</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-orange-500 text-white shadow-md shadow-orange-500/25"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-7xl space-y-6 px-4 sm:px-6">
        {dbWarning && (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <div className="font-semibold text-rose-300">ต้องเชื่อมต่อฐานข้อมูลก่อนใช้งานบน Vercel</div>
              <div>{dbWarning}</div>
              <div className="text-rose-200/80">
                วิธีแก้ (1 นาที): เข้า Vercel Dashboard → โปรเจกต์ WebSong → แท็บ Storage → Create Database (เลือก Neon Postgres ฟรี) → Connect → Redeploy (กดสร้าง API Key และเก็บข้อมูลได้ถาวรโดยข้อมูลไม่หาย)
              </div>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>ยอดรับซองสะสม (จริง)</span>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">
              ฿{stats.totalAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              วันนี้: <span className="text-emerald-400">฿{stats.todayAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}</span> ({stats.todaySuccessCount} ซอง)
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>ซองสำเร็จ / ล้มเหลว</span>
              <CheckCircle2 className="h-4 w-4 text-orange-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-400">{stats.successCount.toLocaleString()}</span>
              <span className="text-sm text-slate-500">/</span>
              <span className="text-lg font-semibold text-rose-400">{stats.failedCount.toLocaleString()}</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">ไม่นับรายการทดสอบ Mock/Ping</div>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>อัตราสำเร็จ (Success Rate)</span>
              <Activity className="h-4 w-4 text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">{stats.successRate}%</div>
            <div className="mt-1 text-[11px] text-slate-400">
              เบอร์หลัก: <span className="font-mono text-slate-300">{settings.truemoney_phone || "ยังไม่ได้ตั้งค่า"}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>ความเร็วเฉลี่ย (Latency)</span>
              <Clock className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">{stats.avgExecutionMs} ms</div>
            <div className="mt-1 text-[11px] text-slate-400">
              API Keys ที่ใช้งานอยู่: <span className="text-slate-200">{clients.filter((c) => c.isActive).length}</span>
            </div>
          </div>
        </div>

        {/* Active Tab Content */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <RedeemPanel defaultPhone={settings.truemoney_phone} onRedeemed={loadVouchers} />
            <VoucherDatabaseTable
              items={vouchers}
              total={total}
              page={page}
              totalPages={totalPages}
              loading={loadingVouchers}
              search={search}
              statusFilter={statusFilter}
              sourceFilter={sourceFilter}
              includeMock={includeMock}
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              onStatusChange={(v) => {
                setStatusFilter(v);
                setPage(1);
              }}
              onSourceChange={(v) => {
                setSourceFilter(v);
                setPage(1);
              }}
              onIncludeMockChange={(v) => {
                setIncludeMock(v);
                setPage(1);
              }}
              onPageChange={setPage}
              onRefresh={loadVouchers}
              onDelete={handleDeleteVoucher}
            />
          </div>
        )}

        {activeTab === "database" && (
          <VoucherDatabaseTable
            items={vouchers}
            total={total}
            page={page}
            totalPages={totalPages}
            loading={loadingVouchers}
            search={search}
            statusFilter={statusFilter}
            sourceFilter={sourceFilter}
            includeMock={includeMock}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            onStatusChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            onSourceChange={(v) => {
              setSourceFilter(v);
              setPage(1);
            }}
            onIncludeMockChange={(v) => {
              setIncludeMock(v);
              setPage(1);
            }}
            onPageChange={setPage}
            onRefresh={loadVouchers}
            onDelete={handleDeleteVoucher}
          />
        )}

        {activeTab === "keys" && (
          <ApiKeysPanel
            clients={clients}
            webhooks={webhooks}
            masterApiKey={settings.master_api_key}
            onRefresh={loadKeysAndWebhooks}
          />
        )}

        {activeTab === "docs" && <ApiDocsPanel masterApiKey={settings.master_api_key} />}

        {activeTab === "settings" && (
          <SettingsPanel
            settings={settings}
            onSaved={() => {
              loadSettings();
            }}
          />
        )}
      </main>
    </div>
  );
}
