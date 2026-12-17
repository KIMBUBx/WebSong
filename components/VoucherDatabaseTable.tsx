"use client";

import React, { useState } from "react";
import {
  Search,
  Download,
  RefreshCw,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  Database,
} from "lucide-react";
import { VoucherRecord } from "@/lib/types";

interface VoucherDatabaseTableProps {
  items: VoucherRecord[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  search: string;
  statusFilter: string;
  sourceFilter: string;
  includeMock: boolean;
  onSearchChange: (v: string) => void;
  onStatusChange: (v: string) => void;
  onSourceChange: (v: string) => void;
  onIncludeMockChange: (v: boolean) => void;
  onPageChange: (p: number) => void;
  onRefresh: () => void;
  onDelete: (id: string) => void;
}

export default function VoucherDatabaseTable({
  items,
  total,
  page,
  totalPages,
  loading,
  search,
  statusFilter,
  sourceFilter,
  includeMock,
  onSearchChange,
  onStatusChange,
  onSourceChange,
  onIncludeMockChange,
  onPageChange,
  onRefresh,
  onDelete,
}: VoucherDatabaseTableProps) {
  const [selected, setSelected] = useState<VoucherRecord | null>(null);

  const exportUrl = (format: "csv" | "json") => {
    const q = new URLSearchParams({ format });
    if (statusFilter) q.set("status", statusFilter);
    if (search.trim()) q.set("search", search.trim());
    return `/api/vouchers/export?${q.toString()}`;
  };

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-6 shadow-xl backdrop-blur">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Database className="h-5 w-5 text-orange-400" />
          <div>
            <h3 className="text-base font-semibold text-white">ฐานข้อมูลประวัติรับซอง ({total.toLocaleString()} รายการ)</h3>
            <p className="text-xs text-slate-400">บันทึกทุกรายการจากทั้งหน้าเว็บและ API v1 พร้อมป้องกันการรับซองซ้ำ</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl("csv")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <a
            href={exportUrl("json")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-orange-500/50 hover:text-orange-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            รีเฟรช
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="ค้นหา Hash, เบอร์รับเงิน, ชื่อผู้ส่ง, รหัส Error..."
            className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-orange-500"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
          >
            <option value="">ทุกสถานะ</option>
            <option value="SUCCESS">สำเร็จ (SUCCESS)</option>
            <option value="FAILED">ไม่สำเร็จ (FAILED)</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={sourceFilter}
            onChange={(e) => onSourceChange(e.target.value)}
            className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none focus:border-orange-500"
          >
            <option value="">ทุกช่องทาง</option>
            <option value="WEB">หน้าเว็บ (WEB)</option>
            <option value="API_V1">Gateway (API_V1)</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-950/50 px-3 py-2 text-xs text-slate-300 md:col-span-3">
          <input
            type="checkbox"
            checked={includeMock}
            onChange={(e) => onIncludeMockChange(e.target.checked)}
            className="h-4 w-4 rounded border-slate-600 accent-orange-500"
          />
          แสดงรายการทดสอบ (Mock/Ping)
        </label>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/90 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">เวลา</th>
              <th className="px-4 py-3">รหัสซอง (Hash)</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3 text-right">จำนวนเงิน</th>
              <th className="px-4 py-3">เบอร์รับเงิน</th>
              <th className="px-4 py-3">ผู้ส่งซอง</th>
              <th className="px-4 py-3">ช่องทาง / Transport</th>
              <th className="px-4 py-3 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
            {items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                  {loading ? "กำลังโหลดข้อมูล..." : "ยังไม่มีรายการรับซองในฐานข้อมูล"}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="transition hover:bg-slate-800/40">
                  <td className="whitespace-nowrap px-4 py-3 text-slate-300">
                    <div>{new Date(item.createdAt).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "medium" })}</div>
                    <div className="font-mono text-[10px] text-slate-500">{item.executionTimeMs} ms</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="max-w-[170px] truncate font-mono text-slate-200" title={item.voucherHash}>
                      {item.voucherHash}
                    </div>
                    <div className="text-[10px] text-slate-500">{item.code}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {item.status === "SUCCESS" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        สำเร็จ
                      </span>
                    ) : item.status === "FAILED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                        <XCircle className="h-3 w-3" />
                        ไม่สำเร็จ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                        <Clock className="h-3 w-3" />
                        รอตรวจสอบ
                      </span>
                    )}
                    {item.isMock && (
                      <span className="ml-1.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                        MOCK
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                    <span className={item.status === "SUCCESS" ? "text-emerald-400" : "text-slate-500"}>
                      ฿{item.amount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-300">{item.targetPhone}</td>
                  <td className="max-w-[140px] truncate px-4 py-3 text-slate-300">
                    {item.ownerName || <span className="text-slate-500">-</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-orange-300">
                      {item.source}
                    </span>
                    {item.apiClient && (
                      <span className="ml-1 text-[10px] text-slate-400">({item.apiClient.name})</span>
                    )}
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">{item.transportUsed}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelected(item)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                        title="ดูรายละเอียด"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
                        title="ลบรายการ"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>
            หน้า {page} จาก {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              ก่อนหน้า
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-slate-200 disabled:opacity-40"
            >
              ถัดไป
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-base font-semibold text-white">รายละเอียดธุรกรรมรับซอง</h4>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">Request ID</div>
                <div className="mt-1 font-mono text-white">{selected.requestId}</div>
              </div>
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">Voucher Hash</div>
                <div className="mt-1 break-all font-mono text-orange-300">{selected.voucherHash}</div>
              </div>
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">สถานะ / รหัส</div>
                <div className="mt-1 font-semibold text-white">
                  {selected.status} ({selected.code})
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">ยอดเงิน</div>
                <div className="mt-1 text-base font-semibold text-emerald-400">
                  ฿{selected.amount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">ข้อความ (TH)</div>
                <div className="mt-1 text-slate-200">{selected.messageTh}</div>
              </div>
              <div className="rounded-xl bg-slate-950/70 p-3">
                <div className="text-slate-400">Transport / IP</div>
                <div className="mt-1 font-mono text-slate-200">
                  {selected.transportUsed} • {selected.ipAddress || "-"}
                </div>
              </div>
            </div>
            {selected.rawResponse && (
              <div className="mt-4">
                <div className="mb-1.5 text-xs font-medium text-slate-400">Raw Gateway Response</div>
                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                  {(() => {
                    try {
                      return JSON.stringify(JSON.parse(selected.rawResponse), null, 2);
                    } catch {
                      return selected.rawResponse;
                    }
                  })()}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
