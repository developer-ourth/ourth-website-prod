"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import {
  marketingApi,
  SOURCE_LABELS,
  STAGE_LABELS,
  type Audience,
  type Campaign,
  type CampaignStats,
  type Stage,
  type Template,
} from "@/lib/marketing-api";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;

const card = "rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark";
const inputCls =
  "w-full rounded-lg border border-stroke bg-transparent px-3 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:text-white";
const selectCls = `${inputCls} dark:bg-gray-dark`;
const labelCls = "mb-1 block text-sm font-medium text-dark dark:text-white";
const hintCls = "mt-1 text-xs text-dark-4 dark:text-dark-6";
const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-50";
const btnOutline =
  "rounded-lg border border-stroke px-4 py-2 text-sm font-semibold text-dark transition hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2";
const chipCls =
  "rounded-full border border-stroke px-2.5 py-1 text-xs font-medium text-dark-4 transition hover:border-primary hover:text-primary dark:border-dark-3 dark:text-dark-6 dark:hover:text-white";
const th = "whitespace-nowrap pb-3 pr-4 text-left text-sm font-medium text-dark-4 dark:text-dark-6";
const td = "py-3 pr-4 text-sm text-dark-4 dark:text-dark-6";

const STATUS_STYLES: Record<Campaign["status"], string> = {
  draft: "bg-gray-2 text-dark-4 dark:bg-dark-2 dark:text-dark-6",
  scheduled: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  sending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
  sent: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  cancelled: "bg-gray-2 text-dark-5 dark:bg-dark-2 dark:text-dark-6",
  failed: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
};

const ALL_STAGES = Object.keys(STAGE_LABELS) as Stage[];
const DEFAULT_STAGES: Stage[] = ["new", "engaged", "qualified", "customer"];
const SOURCES = Object.keys(SOURCE_LABELS).filter((s) => s !== "any");

const SAMPLE_FIRST_NAME = "Riya";
const SAMPLE_FULL_NAME = "Riya Sharma";
const TRACKED_BUTTON_URL = "https://www.healingourth.com/r/{{1}}";
const URL_PATTERN = /^https?:\/\/\S+\.\S+$/i;

function errorText(e: unknown, fallback: string): string {
  const err = e as { status?: number; message?: string; body?: { errors?: Record<string, string[]> } } | null;
  const fieldErrors = err?.status === 422 && err.body?.errors ? Object.values(err.body.errors).flat() : [];
  return fieldErrors.length ? fieldErrors.join(" ") : err?.message || fallback;
}

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : "—");
const templateKey = (t: { name: string; language: string }) => `${t.name}|${t.language}`;
const splitList = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
const withSampleName = (s: string) => s.replace(/\{first_name\}/g, SAMPLE_FIRST_NAME).replace(/\{name\}/g, SAMPLE_FULL_NAME);

/** datetime-local value for "now", so the picker can't go into the past. */
function localNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function NoticeBar({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return (
    <div
      className={`rounded-lg p-3 text-sm font-medium ${
        notice.ok
          ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
          : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
      }`}
    >
      {notice.text}
    </div>
  );
}

function StatusPill({ status }: { status: Campaign["status"] }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[status]}`}>
      {status === "sending" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />}
      {status}
    </span>
  );
}

function Spinner() {
  return (
    <div className="flex h-48 items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

/** Template text with {{1}}, {{2}}… highlighted; filled with `values` when given. */
function TemplateText({ text, values }: { text: string; values?: string[] }) {
  // split() with a capture group puts the placeholders at odd indexes
  const parts = text.split(/(\{\{\d+\}\})/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm">
      {parts.map((part, i) => {
        if (i % 2 === 0) return <span key={i}>{part}</span>;
        const value = values?.[Number(part.slice(2, -2)) - 1]?.trim();
        return value ? (
          <mark key={i} className="rounded bg-green-light-6 px-0.5 text-dark">
            {withSampleName(value)}
          </mark>
        ) : (
          <mark key={i} className="rounded bg-yellow-light-4 px-0.5 font-semibold text-yellow-dark-2">
            {part}
          </mark>
        );
      })}
    </p>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function WhatsAppCampaignsPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <CampaignsView />
    </DashboardGuard>
  );
}

function CampaignsView() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [syncing, setSyncing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await marketingApi.campaigns();
      setCampaigns(res.data);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load campaigns.") });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await marketingApi.templates();
      setTemplates(res.data);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load message templates.") });
    }
  }, []);

  useEffect(() => {
    loadCampaigns();
    loadTemplates();
  }, [loadCampaigns, loadTemplates]);

  // Keep numbers moving while something is going out (or about to)
  const hasLive = campaigns.some((c) => c.status === "sending" || c.status === "scheduled");
  useEffect(() => {
    if (!hasLive) return;
    const timer = setInterval(loadCampaigns, 10_000);
    return () => clearInterval(timer);
  }, [hasLive, loadCampaigns]);

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await marketingApi.syncTemplates();
      setNotice({ ok: res.success, text: res.message });
      await loadTemplates();
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not sync templates.") });
    } finally {
      setSyncing(false);
    }
  };

  const openForm = () => {
    setSelectedId(null);
    setNotice(null);
    setShowForm(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-dark dark:text-white">📣 WhatsApp Campaigns</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">
            Send one of your approved WhatsApp message templates to a group of subscribed contacts, now or at a set time. Then see who
            received it, read it, replied and bought.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleSync} disabled={syncing} className={btnOutline}>
            {syncing ? "Syncing…" : "🔄 Sync templates"}
          </button>
          <button onClick={openForm} disabled={showForm} className={btnPrimary}>
            + New campaign
          </button>
        </div>
      </div>

      <NoticeBar notice={notice} />

      {showForm && (
        <NewCampaignForm
          templates={templates}
          onCancel={() => setShowForm(false)}
          onCreated={(text) => {
            setShowForm(false);
            setNotice({ ok: true, text });
            loadCampaigns();
          }}
        />
      )}

      {selectedId !== null ? (
        <CampaignDetail
          id={selectedId}
          onBack={() => {
            setSelectedId(null);
            loadCampaigns();
          }}
        />
      ) : loading ? (
        <Spinner />
      ) : (
        <div className={card}>
          <h2 className="mb-4 text-lg font-bold text-dark dark:text-white">All campaigns</h2>
          {campaigns.length === 0 ? (
            <p className="py-6 text-center text-sm text-dark-4 dark:text-dark-6">
              No campaigns yet. Click <strong>New campaign</strong> to send your first one.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-stroke dark:border-dark-3">
                    <th className={th}>Name</th>
                    <th className={th}>Template</th>
                    <th className={th}>Status</th>
                    <th className={`${th} text-right`}>Recipients</th>
                    <th className={`${th} text-right`}>Delivered</th>
                    <th className={`${th} text-right`}>Read</th>
                    <th className={`${th} text-right`}>Clicked</th>
                    <th className={`${th} text-right`}>Replied</th>
                    <th className={`${th} text-right`}>Orders</th>
                    <th className={`${th} text-right`}>Revenue</th>
                    <th className={th}>When</th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => {
                    const s = c.stats;
                    const total = s?.recipients ?? c.recipients_count;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className="cursor-pointer border-b border-stroke/50 transition hover:bg-gray-1 dark:border-dark-3/50 dark:hover:bg-dark-2"
                      >
                        <td className={`${td} font-semibold text-dark dark:text-white`}>{c.name}</td>
                        <td className={`${td} font-mono text-xs`}>{c.template_name}</td>
                        <td className={td}>
                          <StatusPill status={c.status} />
                        </td>
                        <td className={`${td} text-right`}>{total.toLocaleString("en-IN")}</td>
                        <td className={`${td} text-right`}>{s ? pct(s.delivered, total) : "—"}</td>
                        <td className={`${td} text-right`}>{s ? pct(s.read, total) : "—"}</td>
                        <td className={`${td} text-right`}>{s && (c.link_url || s.clicked > 0) ? s.clicked : "—"}</td>
                        <td className={`${td} text-right`}>{s?.replied ?? "—"}</td>
                        <td className={`${td} text-right`}>{s?.orders ?? "—"}</td>
                        <td className={`${td} text-right`}>{s ? rupees(s.revenue) : "—"}</td>
                        <td className={`${td} whitespace-nowrap text-xs`}>
                          {c.status === "scheduled" ? `Scheduled ${fmtDate(c.scheduled_at)}` : fmtDate(c.started_at ?? c.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {hasLive && <p className="mt-3 text-xs text-dark-4 dark:text-dark-6">Updating every 10 seconds while a campaign is sending or scheduled.</p>}
        </div>
      )}
    </div>
  );
}

// ── Campaign detail ─────────────────────────────────────────────────────────

function CampaignDetail({ id, onBack }: { id: number; onBack: () => void }) {
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await marketingApi.campaign(id);
      setCampaign(res.data);
      setError("");
    } catch (e) {
      setError(errorText(e, "Could not load this campaign."));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const live = campaign?.status === "sending" || campaign?.status === "scheduled";
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [live, load]);

  const handleCancel = async () => {
    if (!campaign) return;
    if (!window.confirm(`Cancel "${campaign.name}"? Messages that haven't gone out yet will not be sent.`)) return;
    setCancelling(true);
    try {
      const res = await marketingApi.cancelCampaign(campaign.id);
      setCampaign((prev) => (prev ? { ...prev, ...res.data } : res.data));
      load();
    } catch (e) {
      setError(errorText(e, "Could not cancel the campaign."));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm font-semibold text-primary hover:underline dark:text-green-light">
        ← All campaigns
      </button>

      {error && <NoticeBar notice={{ ok: false, text: error }} />}

      {!campaign ? (
        !error && <Spinner />
      ) : (
        <>
          <div className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-dark dark:text-white">{campaign.name}</h2>
                  <StatusPill status={campaign.status} />
                </div>
                <p className="mt-1 text-sm text-dark-4 dark:text-dark-6">
                  Template <span className="font-mono">{campaign.template_name}</span> ({campaign.template_language})
                </p>
                {campaign.link_url && (
                  <p className="mt-1 text-sm text-dark-4 dark:text-dark-6">
                    Button opens{" "}
                    <a href={campaign.link_url} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-primary hover:underline dark:text-green-light">
                      {campaign.link_url}
                    </a>
                  </p>
                )}
                <p className="mt-1 text-xs text-dark-4 dark:text-dark-6">
                  {campaign.scheduled_at && <>Scheduled: {fmtDate(campaign.scheduled_at)} · </>}
                  Started: {fmtDate(campaign.started_at)} · Finished: {fmtDate(campaign.finished_at)}
                </p>
              </div>
              {live && (
                <button
                  onClick={handleCancel}
                  disabled={cancelling}
                  className="rounded-lg border border-red px-4 py-2 text-sm font-semibold text-red transition hover:bg-red/10 disabled:opacity-50"
                >
                  {cancelling ? "Cancelling…" : "Cancel campaign"}
                </button>
              )}
            </div>

            {campaign.error && (
              <div className="mt-4 rounded-lg bg-red-100 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-300">
                <strong>Problem:</strong> {campaign.error}
              </div>
            )}
          </div>

          {campaign.stats && <Funnel stats={campaign.stats} tracked={!!campaign.link_url || campaign.stats.clicked > 0} />}

          <div className={card}>
            <h3 className="mb-1 text-lg font-bold text-dark dark:text-white">Recipients</h3>
            <p className="mb-4 text-xs text-dark-4 dark:text-dark-6">Click a name to open that chat in the inbox.</p>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-stroke dark:border-dark-3">
                    <th className={th}>Name</th>
                    <th className={th}>Status</th>
                    <th className={th}>Error</th>
                    <th className={th}>Sent</th>
                    <th className={th}>Read</th>
                  </tr>
                </thead>
                <tbody>
                  {(campaign.recipients ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-sm text-dark-4 dark:text-dark-6">
                        {campaign.status === "scheduled" ? "Recipients are picked when the campaign starts." : "No recipients yet."}
                      </td>
                    </tr>
                  ) : (
                    campaign.recipients!.map((r, i) => (
                      <tr key={`${r.contact_id}-${i}`} className="border-b border-stroke/50 dark:border-dark-3/50">
                        <td className={td}>
                          <Link
                            href={`/dashboards/whatsapp/inbox?contact=${r.contact_id}`}
                            className="font-medium text-primary hover:underline dark:text-green-light"
                          >
                            {r.name || `Contact #${r.contact_id}`}
                          </Link>
                        </td>
                        <td className={`${td} capitalize ${r.status === "failed" ? "text-red" : ""}`}>{r.status}</td>
                        <td className={`${td} max-w-xs text-xs text-red-700 dark:text-red-300`}>{r.error || ""}</td>
                        <td className={`${td} whitespace-nowrap text-xs`}>{fmtDate(r.sent_at)}</td>
                        <td className={`${td} whitespace-nowrap text-xs`}>{fmtDate(r.read_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {(campaign.recipients?.length ?? 0) < campaign.recipients_count && (
              <p className="mt-3 text-xs text-dark-4 dark:text-dark-6">
                Showing the latest {campaign.recipients?.length ?? 0} of {campaign.recipients_count.toLocaleString("en-IN")} recipients.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Funnel({ stats, tracked }: { stats: CampaignStats; tracked: boolean }) {
  // [label, value, rate shown in brackets]; click rate is measured against delivered messages
  const steps: [string, number, string][] = [
    ["Recipients", stats.recipients, pct(stats.recipients, stats.recipients)],
    ["Sent", stats.sent, pct(stats.sent, stats.recipients)],
    ["Delivered", stats.delivered, pct(stats.delivered, stats.recipients)],
    ["Read", stats.read, pct(stats.read, stats.recipients)],
    ...(tracked ? [["Clicked", stats.clicked, `${pct(stats.clicked, stats.delivered)} of delivered`] as [string, number, string]] : []),
    ["Replied", stats.replied, pct(stats.replied, stats.recipients)],
    ["Orders", stats.orders, pct(stats.orders, stats.recipients)],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className={`${card} lg:col-span-2`}>
        <h3 className="mb-4 text-lg font-bold text-dark dark:text-white">How it went</h3>
        <div className="space-y-3">
          {steps.map(([label, value, rate]) => {
            const share = stats.recipients > 0 ? Math.min(100, (value / stats.recipients) * 100) : 0;
            return (
              <div key={label}>
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span className="font-medium text-dark dark:text-white">{label}</span>
                  <span className="text-dark-4 dark:text-dark-6">
                    {value.toLocaleString("en-IN")} <span className="text-xs">({rate})</span>
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-gray-2 dark:bg-dark-2">
                  <div className="h-2.5 rounded-full bg-primary dark:bg-green" style={{ width: `${share}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-dark-4 dark:text-dark-6">
          {tracked && "Clicks count each person who tapped the button at least once. "}
          Replies count if the person wrote back within 3 days; orders count paid orders within 7 days.
          {stats.queued > 0 && ` ${stats.queued.toLocaleString("en-IN")} still waiting to send.`}
          {stats.failed > 0 && ` ${stats.failed.toLocaleString("en-IN")} could not be delivered.`}
        </p>
      </div>
      <div className={card}>
        <h3 className="text-sm font-medium text-dark-4 dark:text-dark-6">Revenue from this campaign</h3>
        <p className="mt-2 text-3xl font-bold text-dark dark:text-white">{rupees(stats.revenue)}</p>
        <p className="mt-1 text-sm text-dark-4 dark:text-dark-6">
          from {stats.orders.toLocaleString("en-IN")} order{stats.orders === 1 ? "" : "s"}
        </p>
      </div>
    </div>
  );
}

// ── New campaign form ───────────────────────────────────────────────────────

function ParamInputs({ count, values, onChange }: { count: number; values: string[]; onChange: (values: string[]) => void }) {
  const set = (i: number, value: string) => onChange(values.map((v, j) => (j === i ? value : v)));
  return (
    <div className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <label className={labelCls}>Value for {`{{${i + 1}}}`}</label>
          <div className="flex flex-wrap items-center gap-2">
            <input value={values[i] ?? ""} onChange={(e) => set(i, e.target.value)} className={`${inputCls} min-w-[12rem] flex-1`} />
            <button type="button" onClick={() => set(i, (values[i] ?? "") + "{first_name}")} className={chipCls} title="Insert the person's first name">
              + {"{first_name}"}
            </button>
            <button type="button" onClick={() => set(i, (values[i] ?? "") + "{name}")} className={chipCls} title="Insert the person's full name">
              + {"{name}"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function NewCampaignForm({
  templates,
  onCancel,
  onCreated,
}: {
  templates: Template[];
  onCancel: () => void;
  onCreated: (message: string) => void;
}) {
  const [name, setName] = useState("");
  const [chosenKey, setChosenKey] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [headerUrl, setHeaderUrl] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const [stages, setStages] = useState<Stage[]>(DEFAULT_STAGES);
  const [sources, setSources] = useState<string[]>([]);
  const [tags, setTags] = useState("");
  const [excludeTags, setExcludeTags] = useState("");
  const [minScore, setMinScore] = useState("");
  const [activeDays, setActiveDays] = useState("");

  const [preview, setPreview] = useState<{ count: number; sample: string[] } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState("");

  const [when, setWhen] = useState<"now" | "schedule">("now");
  const [sendAt, setSendAt] = useState("");

  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<Notice>(null);

  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState("");

  // Approved templates first, then the rest (shown but not selectable)
  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => Number(b.status === "APPROVED") - Number(a.status === "APPROVED") || a.name.localeCompare(b.name)),
    [templates],
  );
  const template = templates.find((t) => templateKey(t) === chosenKey && t.status === "APPROVED") ?? null;
  const needsImage = template?.header_format === "IMAGE";
  const tracked = !!template?.has_tracked_button;
  const hasApproved = templates.some((t) => t.status === "APPROVED");

  const chooseTemplate = (key: string) => {
    setChosenKey(key);
    const t = templates.find((x) => templateKey(x) === key);
    setParams(Array.from({ length: t?.param_count ?? 0 }, () => ""));
    setHeaderUrl("");
  };

  const audience = useMemo<Audience>(() => {
    const score = parseInt(minScore, 10);
    const days = parseInt(activeDays, 10);
    return {
      stages,
      sources,
      tags: splitList(tags),
      exclude_tags: splitList(excludeTags),
      min_score: Number.isNaN(score) ? null : Math.max(0, score),
      active_within_days: Number.isNaN(days) || days < 1 ? null : days,
    };
  }, [stages, sources, tags, excludeTags, minScore, activeDays]);

  // Live audience count, debounced so typing in the tag boxes doesn't spam the server
  useEffect(() => {
    let stale = false;
    setPreviewing(true);
    const timer = setTimeout(async () => {
      try {
        const res = await marketingApi.previewAudience(audience);
        if (!stale) {
          setPreview(res.data);
          setPreviewError("");
        }
      } catch (e) {
        if (!stale) setPreviewError(errorText(e, "Could not count the audience."));
      } finally {
        if (!stale) setPreviewing(false);
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [audience]);

  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const messageProblem = !template
    ? "Pick an approved template."
    : params.some((p) => !p.trim())
      ? "Fill in every template value."
      : needsImage && !headerUrl.trim()
        ? "Add the header image link."
        : null;

  // Only campaigns send the button link (the test endpoint doesn't take one)
  const linkProblem = !tracked
    ? null
    : !linkUrl.trim()
      ? "Add the page the button opens."
      : !URL_PATTERN.test(linkUrl.trim())
        ? "The button link must be a full web address starting with https://"
        : null;

  const launchProblem = !name.trim()
    ? "Give the campaign a name."
    : messageProblem || linkProblem
      ? messageProblem || linkProblem
      : when === "schedule" && (!sendAt || new Date(sendAt) <= new Date())
        ? "Pick a date and time in the future."
        : previewing || !preview
          ? "Counting the audience…"
          : preview.count === 0
            ? "Nobody matches this audience."
            : null;

  const messageFields = () => ({
    template_name: template!.name,
    template_language: template!.language,
    body_params: params.map((p) => p.trim()),
    header_media_url: needsImage ? headerUrl.trim() : null,
  });

  const handleTest = async () => {
    if (messageProblem || !testPhone.trim()) return;
    setTesting(true);
    setTestNotice(null);
    try {
      // The tracked button falls back to the shop home page if no link is entered yet
      const res = await marketingApi.testCampaign({ phone: testPhone.trim(), ...messageFields(), link_url: tracked && URL_PATTERN.test(linkUrl.trim()) ? linkUrl.trim() : null });
      setTestNotice({ ok: res.success, text: res.message });
    } catch (e) {
      setTestNotice({ ok: false, text: errorText(e, "Could not send the test message.") });
    } finally {
      setTesting(false);
    }
  };

  const handleLaunch = async () => {
    if (launchProblem || !preview) return;
    const people = `${preview.count.toLocaleString("en-IN")} ${preview.count === 1 ? "person" : "people"}`;
    const question =
      when === "now"
        ? `Send to ${people} now?`
        : `Schedule for ${fmtDate(new Date(sendAt).toISOString())}? It will go to about ${people}.`;
    if (!window.confirm(question)) return;

    setLaunching(true);
    setError("");
    try {
      await marketingApi.createCampaign({
        name: name.trim(),
        ...messageFields(),
        link_url: tracked ? linkUrl.trim() : null,
        audience,
        // datetime-local is the browser's local time; toISOString converts it to UTC for the server
        send_at: when === "schedule" ? new Date(sendAt).toISOString() : null,
      });
      onCreated(when === "now" ? `"${name.trim()}" is sending now.` : `"${name.trim()}" is scheduled.`);
    } catch (e) {
      setError(errorText(e, "Could not create the campaign."));
      setLaunching(false);
    }
  };

  const sectionTitle = "mb-3 text-base font-bold text-dark dark:text-white";

  return (
    <div className={card}>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-dark dark:text-white">New campaign</h2>
          <p className="text-sm text-dark-4 dark:text-dark-6">Four quick steps: message, people, timing, then send.</p>
        </div>
        <button onClick={onCancel} className="text-2xl leading-none text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white" aria-label="Close">
          ×
        </button>
      </div>

      <div className="space-y-8">
        {/* 1. Message */}
        <section>
          <h3 className={sectionTitle}>1. The message</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className={labelCls}>Campaign name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali offer 2026" className={inputCls} />
              <p className={hintCls}>Only you see this name.</p>
            </div>
            <div>
              <label className={labelCls}>WhatsApp template</label>
              {templates.length === 0 ? (
                <p className="rounded-lg bg-yellow-light-4 p-3 text-sm text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
                  No templates yet. Create and get templates approved in WhatsApp Manager, then click <strong>Sync templates</strong>.
                </p>
              ) : (
                <>
                  <select value={chosenKey} onChange={(e) => chooseTemplate(e.target.value)} className={selectCls}>
                    <option value="">Choose a template…</option>
                    {sortedTemplates.map((t) => (
                      <option key={templateKey(t)} value={templateKey(t)} disabled={t.status !== "APPROVED"}>
                        {t.name} ({t.language}){t.status === "APPROVED" ? "" : ` — ${t.status ?? "not approved"}`}
                      </option>
                    ))}
                  </select>
                  <p className={hintCls}>
                    {hasApproved
                      ? "Only templates approved by WhatsApp can be sent."
                      : "None of your templates is approved yet. Once WhatsApp approves one, click Sync templates."}
                  </p>
                </>
              )}
            </div>
          </div>

          {template && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="space-y-4">
                <div className="rounded-lg border border-stroke p-3 dark:border-dark-3">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-dark-4 dark:text-dark-6">
                    Template text {template.category && `· ${template.category.toLowerCase()}`}
                  </p>
                  <div className="text-dark dark:text-white">
                    <TemplateText text={template.body} />
                  </div>
                </div>
                {template.param_count > 0 && (
                  <>
                    <p className="text-xs text-dark-4 dark:text-dark-6">
                      Fill in each highlighted blank. Use the chips to drop in the person&apos;s name; it is filled in for each contact.
                    </p>
                    <ParamInputs count={template.param_count} values={params} onChange={setParams} />
                  </>
                )}
                {needsImage && (
                  <div>
                    <label className={labelCls}>Header image link</label>
                    <input
                      value={headerUrl}
                      onChange={(e) => setHeaderUrl(e.target.value)}
                      placeholder="https://…/offer.jpg"
                      className={inputCls}
                    />
                    <p className={hintCls}>This template starts with a picture. Paste a public link to a JPG or PNG.</p>
                  </div>
                )}
                {tracked ? (
                  <div>
                    <label className={labelCls}>Button link</label>
                    <input
                      type="url"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://www.healingourth.com/products/…"
                      className={inputCls}
                    />
                    <p className={hintCls}>
                      The page the template&apos;s button opens, e.g. a product page. Each person gets their own tracked link to it, so you
                      can see who clicked.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-dark-4 dark:text-dark-6">
                    To count clicks, add a URL button with the address{" "}
                    <span className="break-all font-mono">{TRACKED_BUTTON_URL}</span> to this template in WhatsApp Manager.
                  </p>
                )}
              </div>
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-dark-4 dark:text-dark-6">
                  Preview for {SAMPLE_FIRST_NAME}
                </p>
                <div className="rounded-lg bg-[#E7F8DA] p-3 text-dark shadow-sm dark:bg-[#025C4B] dark:text-white">
                  {needsImage && headerUrl.trim() && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={headerUrl.trim()} alt="" className="mb-2 max-h-48 w-full rounded object-cover" />
                  )}
                  <TemplateText text={template.body} values={params} />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 2. Audience */}
        <section>
          <h3 className={sectionTitle}>2. Who gets it</h3>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <p className={labelCls}>Stage</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {ALL_STAGES.map((stage) => (
                  <label key={stage} className="flex items-center gap-2 text-sm text-dark dark:text-white">
                    <input type="checkbox" checked={stages.includes(stage)} onChange={() => setStages(toggle(stages, stage))} className="h-4 w-4 accent-primary" />
                    {STAGE_LABELS[stage]}
                  </label>
                ))}
              </div>
              <p className={hintCls}>None ticked = every stage.</p>
            </div>
            <div>
              <p className={labelCls}>Where they came from</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {SOURCES.map((source) => (
                  <label key={source} className="flex items-center gap-2 text-sm text-dark dark:text-white">
                    <input
                      type="checkbox"
                      checked={sources.includes(source)}
                      onChange={() => setSources(toggle(sources, source))}
                      className="h-4 w-4 accent-primary"
                    />
                    {SOURCE_LABELS[source]}
                  </label>
                ))}
              </div>
              <p className={hintCls}>None ticked = every source.</p>
            </div>
            <div>
              <label className={labelCls}>Only people with these tags</label>
              <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="e.g. bulk, restaurant" className={inputCls} />
              <p className={hintCls}>Comma separated. Anyone with at least one of them. Leave empty for everyone.</p>
            </div>
            <div>
              <label className={labelCls}>Leave out people with these tags</label>
              <input value={excludeTags} onChange={(e) => setExcludeTags(e.target.value)} placeholder="e.g. complaint" className={inputCls} />
              <p className={hintCls}>Comma separated.</p>
            </div>
            <div>
              <label className={labelCls}>Minimum lead score</label>
              <input type="number" min={0} value={minScore} onChange={(e) => setMinScore(e.target.value)} placeholder="Any" className={inputCls} />
              <p className={hintCls}>Higher score = more interested. Leave empty for any score.</p>
            </div>
            <div>
              <label className={labelCls}>Chatted with us in the last … days</label>
              <input type="number" min={1} value={activeDays} onChange={(e) => setActiveDays(e.target.value)} placeholder="Any time" className={inputCls} />
              <p className={hintCls}>Leave empty to include everyone, however long ago.</p>
            </div>
          </div>

          <div className="mt-4 rounded-lg bg-gray-1 p-4 dark:bg-dark-2">
            {previewError ? (
              <p className="text-sm text-red-700 dark:text-red-300">{previewError}</p>
            ) : (
              <>
                <p className="text-base font-semibold text-dark dark:text-white">
                  {preview ? (
                    <>
                      {preview.count.toLocaleString("en-IN")} subscribed contact{preview.count === 1 ? "" : "s"} will receive this
                    </>
                  ) : (
                    "Counting…"
                  )}
                  {previewing && preview && <span className="ml-2 text-xs font-normal text-dark-4 dark:text-dark-6">updating…</span>}
                </p>
                {preview && preview.sample.length > 0 && (
                  <p className="mt-1 text-sm text-dark-4 dark:text-dark-6">
                    For example: {preview.sample.join(", ")}
                    {preview.count > preview.sample.length && "…"}
                  </p>
                )}
              </>
            )}
            <p className="mt-2 text-xs text-dark-4 dark:text-dark-6">Only people who opted in and never sent STOP are included.</p>
          </div>
        </section>

        {/* 3. When */}
        <section>
          <h3 className={sectionTitle}>3. When</h3>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
              <input type="radio" name="when" checked={when === "now"} onChange={() => setWhen("now")} className="h-4 w-4 accent-primary" />
              Send now
            </label>
            <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
              <input type="radio" name="when" checked={when === "schedule"} onChange={() => setWhen("schedule")} className="h-4 w-4 accent-primary" />
              Schedule for later
            </label>
            {when === "schedule" && (
              <input
                type="datetime-local"
                value={sendAt}
                min={localNow()}
                onChange={(e) => setSendAt(e.target.value)}
                className={`${inputCls} w-auto dark:[color-scheme:dark]`}
              />
            )}
          </div>
        </section>

        {/* 4. Test & launch */}
        <section>
          <h3 className={sectionTitle}>4. Test, then send</h3>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[14rem] flex-1 sm:max-w-xs">
              <label className={labelCls}>Send a test to your own WhatsApp</label>
              <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="e.g. 98XXXXXXXX" inputMode="tel" className={inputCls} />
            </div>
            <button onClick={handleTest} disabled={testing || !!messageProblem || !testPhone.trim()} className={btnOutline}>
              {testing ? "Sending…" : "Send test"}
            </button>
          </div>
          {testNotice && (
            <div className="mt-3">
              <NoticeBar notice={testNotice} />
            </div>
          )}

          {error && (
            <div className="mt-4">
              <NoticeBar notice={{ ok: false, text: error }} />
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stroke pt-5 dark:border-dark-3">
            <button onClick={handleLaunch} disabled={launching || !!launchProblem} className={btnPrimary}>
              {launching ? "Starting…" : when === "now" ? "🚀 Send campaign" : "📅 Schedule campaign"}
            </button>
            <button onClick={onCancel} className={btnOutline}>
              Cancel
            </button>
            {launchProblem && <span className="text-sm text-dark-4 dark:text-dark-6">{launchProblem}</span>}
          </div>
        </section>
      </div>
    </div>
  );
}
