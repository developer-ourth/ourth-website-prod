"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { StatCard } from "@/components/ui/stat-card";
import { marketingApi, SOURCE_LABELS, STAGE_LABELS, type Contact, type Summary } from "@/lib/marketing-api";
import Link from "next/link";
import { useEffect, useState } from "react";

const QUICK_LINKS = [
  { href: "/dashboards/whatsapp/inbox", label: "Inbox", icon: "💬" },
  { href: "/dashboards/whatsapp/leads", label: "Leads", icon: "🎯" },
  { href: "/dashboards/whatsapp/campaigns", label: "Campaigns", icon: "📣" },
  { href: "/dashboards/whatsapp/sequences", label: "Follow-ups", icon: "⏱️" },
  { href: "/dashboards/whatsapp/links", label: "Instagram Links", icon: "🔗" },
  { href: "/dashboards/whatsapp/automation", label: "Auto-replies", icon: "🤖" },
  { href: "/dashboards/whatsapp/automated-messages", label: "Automated messages", icon: "🔔" },
  { href: "/dashboards/whatsapp/settings", label: "Settings", icon: "⚙️" },
];

const STAGE_ORDER = Object.keys(STAGE_LABELS);
const stageLabel = (key: string) => (STAGE_LABELS as Record<string, string>)[key] ?? key;
const sourceLabel = (key: string | null) => (key ? SOURCE_LABELS[key] ?? key : "Unknown");
const fmt = (n: number) => n.toLocaleString("en-IN");
const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function BarList({ title, rows }: { title: string; rows: { key: string; label: string; count: number }[] }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return (
    <div className="rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark">
      <h2 className="mb-4 text-lg font-bold text-dark dark:text-white">{title}</h2>
      {total === 0 ? (
        <p className="text-sm text-dark-4 dark:text-dark-6">No leads yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-dark dark:text-white">{r.label}</span>
                <span className="shrink-0 font-semibold text-dark-4 dark:text-dark-6">
                  {fmt(r.count)} <span className="font-normal">({Math.round((r.count / total) * 100)}%)</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-2 dark:bg-dark-2">
                <div className="h-full rounded-full bg-primary dark:bg-green" style={{ width: `${(r.count / total) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function WhatsAppOverviewPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [hotLeads, setHotLeads] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([marketingApi.summary(), marketingApi.contacts({ filter: "hot", page: 1 })])
      .then(([s, hot]) => {
        setSummary(s.data);
        setHotLeads(hot.data.data.slice(0, 5));
      })
      .catch((e: { message?: string }) => setError(e?.message || "Could not load the marketing summary."))
      .finally(() => setLoading(false));
  }, []);

  const stageRows = summary
    ? [...STAGE_ORDER, ...Object.keys(summary.by_stage).filter((k) => !STAGE_ORDER.includes(k))]
        .map((key) => ({ key, label: stageLabel(key), count: summary.by_stage[key] ?? 0 }))
    : [];
  const sourceRows = summary
    ? Object.entries(summary.by_source)
        .map(([key, count]) => ({ key, label: sourceLabel(key), count }))
        .sort((a, b) => b.count - a.count)
    : [];

  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-dark dark:text-white">💬 WhatsApp &amp; Instagram</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">Leads, conversations and messaging activity across both channels.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {QUICK_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-lg border border-stroke bg-white px-3 py-2 text-sm font-medium text-dark transition hover:border-primary hover:text-primary dark:border-dark-3 dark:bg-gray-dark dark:text-white dark:hover:border-green dark:hover:text-green"
            >
              {l.icon} {l.label}
            </Link>
          ))}
        </div>

        {error && <div className="rounded-lg bg-red-100 p-3 text-sm font-medium text-red-800">{error}</div>}

        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : (
          summary && (
            <>
              {(!summary.configured.whatsapp || !summary.configured.instagram) && (
                <div className="space-y-1 rounded-[10px] border border-yellow-300 bg-yellow-50 p-4 text-sm text-yellow-800 dark:border-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-300">
                  {!summary.configured.whatsapp && <p>⚠️ WhatsApp isn&apos;t connected: add the phone number ID and access token.</p>}
                  {!summary.configured.instagram && <p>⚠️ Instagram isn&apos;t connected yet: DM and comment automation stays off.</p>}
                  <Link href="/dashboards/whatsapp/settings" className="inline-block font-semibold underline">
                    Open settings →
                  </Link>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 md:grid-cols-4 2xl:gap-7.5">
                <StatCard label="Contacts" value={fmt(summary.contacts)} icon="👥" iconBg="bg-blue-100" />
                <StatCard label="Subscribed (opted-in)" value={fmt(summary.subscribed)} icon="✅" iconBg="bg-green-100" />
                <StatCard label="Hot leads" value={fmt(summary.hot)} subValue={`Score ${summary.hot_score}+`} icon="🔥" iconBg="bg-orange-100" />
                <StatCard label="Need a reply" value={fmt(summary.needs_human)} icon="🙋" iconBg="bg-red-100" />
                <StatCard label="Unread messages" value={fmt(summary.unread)} icon="📨" iconBg="bg-purple-100" />
                <StatCard label="New today" value={fmt(summary.new_today)} icon="✨" iconBg="bg-yellow-100" />
                <StatCard
                  label="Messages today (in / out)"
                  value={`${fmt(summary.messages_today_in)} / ${fmt(summary.messages_today_out)}`}
                  icon="💬"
                  iconBg="bg-teal-100"
                  className="col-span-2"
                />
                <StatCard label="Link clicks (30 days)" value={fmt(summary.clicks_30d ?? 0)} icon="👆" iconBg="bg-blue-100" />
                <div title="Paid orders within 7 days of a WhatsApp message or link click" className="cursor-help">
                  <StatCard
                    label="Revenue from WhatsApp (30 days)"
                    value={rupees(summary.whatsapp_revenue_30d?.revenue ?? 0)}
                    subValue={`${fmt(summary.whatsapp_revenue_30d?.orders ?? 0)} order${summary.whatsapp_revenue_30d?.orders === 1 ? "" : "s"}`}
                    icon="💰"
                    iconBg="bg-green-100"
                    className="h-full"
                  />
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <BarList title="Leads by source" rows={sourceRows} />
                <BarList title="Pipeline by stage" rows={stageRows} />

                <div className="rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-dark dark:text-white">🔥 Hot leads</h2>
                    <Link href="/dashboards/whatsapp/leads" className="text-sm font-medium text-primary hover:underline dark:text-green">
                      All leads →
                    </Link>
                  </div>
                  {hotLeads.length === 0 ? (
                    <p className="text-sm text-dark-4 dark:text-dark-6">No hot leads right now.</p>
                  ) : (
                    <ul className="divide-y divide-stroke dark:divide-dark-3">
                      {hotLeads.map((c) => (
                        <li key={c.id}>
                          <Link
                            href={`/dashboards/whatsapp/inbox?contact=${c.id}`}
                            className="flex items-center justify-between gap-3 py-3 transition hover:opacity-80"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-dark dark:text-white">{c.name || "Unknown"}</p>
                              <p className="truncate text-xs text-dark-4 dark:text-dark-6">{sourceLabel(c.source)}</p>
                            </div>
                            <span className="shrink-0 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-700 dark:bg-orange-900/30 dark:text-orange-300">
                              {c.score}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )
        )}
      </div>
    </DashboardGuard>
  );
}
