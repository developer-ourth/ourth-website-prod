"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, SOURCE_LABELS, STAGE_LABELS, type Contact, type Stage, type Summary } from "@/lib/marketing-api";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

dayjs.extend(relativeTime);

const STAGES = Object.keys(STAGE_LABELS) as Stage[];
// "any" is a follow-up trigger option, not a real contact source.
const SOURCES = Object.keys(SOURCE_LABELS).filter((k) => k !== "any");
const sourceLabel = (key: string | null) => (key ? SOURCE_LABELS[key] ?? key : "—");
const errMsg = (e: unknown, fallback: string) => (e as { message?: string } | null)?.message || fallback;

const inputClass =
  "rounded-lg border border-stroke bg-white px-3 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white";

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function csvCell(value: unknown) {
  let s = value == null ? "" : String(value);
  // Stop spreadsheet apps from treating user-supplied text as a formula.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(rows: Contact[]) {
  const header = ["Name", "WhatsApp", "Instagram", "Stage", "Score", "Source", "Source ref", "Tags", "Subscribed", "Needs reply", "Last activity", "Assigned to", "Created"];
  const lines = rows.map((c) =>
    [
      c.name,
      c.wa_id ? `+${c.wa_id}` : "",
      c.ig_username ? `@${c.ig_username}` : "",
      STAGE_LABELS[c.stage] ?? c.stage,
      c.score,
      c.source ? sourceLabel(c.source) : "",
      c.source_ref ?? "",
      c.tags.join("; "),
      c.subscribed ? "Yes" : "No",
      c.needs_human ? "Yes" : "No",
      c.last_message_at ? dayjs(c.last_message_at).format("YYYY-MM-DD HH:mm") : "",
      c.assigned_to?.name ?? "",
      dayjs(c.created_at).format("YYYY-MM-DD HH:mm"),
    ].map(csvCell).join(","),
  );
  // BOM so Excel opens UTF-8 names correctly.
  const blob = new Blob(["﻿" + [header.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leads-${dayjs().format("YYYY-MM-DD")}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function LeadsPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [stage, setStage] = useState<Stage | "">("");
  const [source, setSource] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [minScoreInput, setMinScoreInput] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [sort, setSort] = useState<"score" | "recent">("score");

  const tag = useDebounced(tagInput.trim(), 400);
  const search = useDebounced(searchInput.trim(), 400);
  const minScoreText = useDebounced(minScoreInput.trim(), 400);
  const minScore = minScoreText === "" || Number.isNaN(Number(minScoreText)) ? undefined : Number(minScoreText);

  // The page belongs to one filter combination, so changing any filter goes back to page 1.
  const filterKey = JSON.stringify({ stage, source, tag, minScore, search, sort });
  const [pager, setPager] = useState({ key: filterKey, page: 1 });
  const page = pager.key === filterKey ? pager.page : 1;

  const [rows, setRows] = useState<Contact[]>([]);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const requestSeq = useRef(0);

  const loadSummary = useCallback(() => {
    marketingApi
      .summary()
      .then((res) => setSummary(res.data))
      .catch(() => {});
  }, []);

  useEffect(loadSummary, [loadSummary]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    marketingApi
      .contacts({ stage, source, tag, min_score: minScore, search, sort, page })
      .then((res) => {
        if (seq !== requestSeq.current) return;
        setRows(res.data.data);
        setLastPage(res.data.last_page);
        setTotal(res.data.total);
        setError(null);
      })
      .catch((e) => seq === requestSeq.current && setError(errMsg(e, "Could not load leads.")))
      .finally(() => seq === requestSeq.current && setLoading(false));
    // filterKey captures every filter value used above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page]);

  const changeStage = async (contact: Contact, next: Stage) => {
    setSavingId(contact.id);
    try {
      const res = await marketingApi.updateContact(contact.id, { stage: next });
      setRows((prev) => prev.map((c) => (c.id === contact.id ? { ...c, ...res.data } : c)));
      loadSummary();
    } catch (e) {
      setError(errMsg(e, "Could not update the stage."));
    } finally {
      setSavingId(null);
    }
  };

  const goToPage = (p: number) => setPager({ key: filterKey, page: p });

  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-dark dark:text-white">🎯 Leads</h1>
            <p className="text-sm text-dark-4 dark:text-dark-6">Everyone who reached you on WhatsApp or Instagram, scored and staged.</p>
          </div>
          <button
            onClick={() => exportCsv(rows)}
            disabled={rows.length === 0}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-50"
          >
            ⬇️ Export CSV
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setStage("")}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
              stage === ""
                ? "border-primary bg-primary text-white"
                : "border-stroke bg-white text-dark hover:border-primary dark:border-dark-3 dark:bg-gray-dark dark:text-white"
            }`}
          >
            All {summary && <span className="ml-1 font-bold">{summary.contacts.toLocaleString("en-IN")}</span>}
          </button>
          {STAGES.map((s) => (
            <button
              key={s}
              onClick={() => setStage(stage === s ? "" : s)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                stage === s
                  ? "border-primary bg-primary text-white"
                  : "border-stroke bg-white text-dark hover:border-primary dark:border-dark-3 dark:bg-gray-dark dark:text-white"
              }`}
            >
              {STAGE_LABELS[s]} <span className="ml-1 font-bold">{(summary?.by_stage[s] ?? 0).toLocaleString("en-IN")}</span>
            </button>
          ))}
        </div>

        <div className="rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark">
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, number, @username"
              className={`${inputClass} xl:col-span-2`}
            />
            <select value={stage} onChange={(e) => setStage(e.target.value as Stage | "")} className={inputClass}>
              <option value="">All stages</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </select>
            <select value={source} onChange={(e) => setSource(e.target.value)} className={inputClass}>
              <option value="">All sources</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Tag" className={inputClass} />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={0}
                value={minScoreInput}
                onChange={(e) => setMinScoreInput(e.target.value)}
                placeholder="Min score"
                className={inputClass}
              />
              <select value={sort} onChange={(e) => setSort(e.target.value as "score" | "recent")} className={inputClass} aria-label="Sort">
                <option value="score">Highest score</option>
                <option value="recent">Newest</option>
              </select>
            </div>
          </div>

          {error && <div className="mb-4 rounded-lg bg-red-100 p-3 text-sm font-medium text-red-800">{error}</div>}

          <div className={`overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
            <table className="w-full min-w-[1000px]">
              <thead>
                <tr className="border-b border-stroke dark:border-dark-3">
                  {["Name", "Channels", "Stage", "Score", "Source", "Tags", "Subscribed", "Last activity", "Assigned to"].map((h) => (
                    <th key={h} className="pb-3 pr-4 text-left text-sm font-medium text-dark-4 dark:text-dark-6">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-sm text-dark-4 dark:text-dark-6">
                      {loading ? "Loading…" : "No leads match these filters."}
                    </td>
                  </tr>
                ) : (
                  rows.map((c) => {
                    const hot = summary ? c.score >= summary.hot_score : c.stage === "qualified";
                    const lastActivity = c.last_message_at ?? c.created_at;
                    return (
                      <tr key={c.id} className="border-b border-stroke/50 align-top dark:border-dark-3/50">
                        <td className="py-3 pr-4">
                          <Link
                            href={`/dashboards/whatsapp/inbox?contact=${c.id}`}
                            className="text-sm font-semibold text-dark hover:text-primary hover:underline dark:text-white dark:hover:text-green"
                          >
                            {c.name || "Unknown"}
                          </Link>
                          {c.needs_human && (
                            <span className="ml-2 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-900/30 dark:text-orange-300">
                              Needs reply
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex gap-1">
                            {c.has_whatsapp && (
                              <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-green-700 dark:bg-green-900/40 dark:text-green-300">WA</span>
                            )}
                            {c.has_instagram && (
                              <span className="rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700 dark:bg-pink-900/40 dark:text-pink-300">IG</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={c.stage}
                            disabled={savingId === c.id}
                            onChange={(e) => changeStage(c, e.target.value as Stage)}
                            className="rounded-md border border-stroke bg-white px-2 py-1 text-sm text-dark outline-none focus:border-primary disabled:opacity-50 dark:border-dark-3 dark:bg-dark-2 dark:text-white"
                          >
                            {STAGES.map((s) => (
                              <option key={s} value={s}>
                                {STAGE_LABELS[s]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className={`py-3 pr-4 text-sm font-bold ${hot ? "text-orange-600 dark:text-orange-400" : "text-dark dark:text-white"}`}>
                          {hot && "🔥 "}
                          {c.score}
                        </td>
                        <td className="py-3 pr-4 text-sm text-dark-4 dark:text-dark-6">
                          <div>{sourceLabel(c.source)}</div>
                          {c.source_ref && <div className="max-w-[180px] truncate text-xs" title={c.source_ref}>{c.source_ref}</div>}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {c.tags.length === 0 ? (
                              <span className="text-sm text-dark-6">—</span>
                            ) : (
                              c.tags.map((t) => (
                                <span key={t} className="rounded-full bg-gray-2 px-2 py-0.5 text-xs text-dark-4 dark:bg-dark-2 dark:text-dark-6">
                                  {t}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-sm">
                          {c.subscribed ? <span className="font-bold text-green">✓</span> : <span className="text-dark-6">—</span>}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-4 text-sm text-dark-4 dark:text-dark-6" title={dayjs(lastActivity).format("D MMM YYYY, h:mm A")}>
                          {dayjs(lastActivity).fromNow()}
                        </td>
                        <td className="py-3 pr-4 text-sm text-dark-4 dark:text-dark-6">{c.assigned_to?.name ?? "—"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-dark-4 dark:text-dark-6">
              Page {page} of {Math.max(lastPage, 1)} · {total.toLocaleString("en-IN")} leads
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1 || loading}
                className="rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-dark transition hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
              >
                ← Previous
              </button>
              <button
                onClick={() => goToPage(page + 1)}
                disabled={page >= lastPage || loading}
                className="rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-dark transition hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      </div>
    </DashboardGuard>
  );
}
