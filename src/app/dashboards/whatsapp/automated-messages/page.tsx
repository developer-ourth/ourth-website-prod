"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, type Automation, type AutomationEvent, type Template } from "@/lib/marketing-api";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;
type Draft = { enabled: boolean; key: string; params: string[] };

const TRACKED_BUTTON_URL = "https://www.healingourth.com/r/{{1}}";
const MEDIA_HEADERS = ["IMAGE", "VIDEO", "DOCUMENT"];

/** When each message goes out, in plain words. */
const WHEN: Record<AutomationEvent, string> = {
  order_confirmed: "Sent when an order is confirmed.",
  order_shipped: "Sent when an order is dispatched.",
  order_delivered: "Sent when an order is delivered.",
  cart_abandoned: "Sent to signed-in customers who left items in their cart and didn't order.",
  reorder: "Sent some days after delivery to customers who haven't ordered again.",
};

const PLACEHOLDER_HELP: Record<string, string> = {
  "{first_name}": "The customer's first name",
  "{name}": "The customer's full name",
  "{order_number}": "The order number",
  "{order_total}": "The order total, e.g. ₹540.00",
  "{order_url}": "Link to their orders (sent as a tracked link)",
  "{tracking_url}": "Courier tracking link (sent as a tracked link)",
  "{product_name}": "The main product in the order or cart",
  "{reorder_url}": "Link to buy the product again (sent as a tracked link)",
  "{cart_url}": "Link to their cart (sent as a tracked link)",
  "{coupon}": "Your coupon code from Settings",
  "{days}": "Days after delivery, from Settings",
};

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
const linkCls = "font-semibold text-primary hover:underline dark:text-green-light";

const CATEGORY_BADGE: Record<Automation["category"], { text: string; cls: string }> = {
  utility: {
    text: "Utility · goes to every customer",
    cls: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  },
  marketing: {
    text: "Marketing · subscribed contacts only, 10am–8pm",
    cls: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
  },
};

function errorText(e: unknown, fallback: string): string {
  const err = e as { status?: number; message?: string; body?: { errors?: Record<string, string[]> } } | null;
  const fieldErrors = err?.status === 422 && err.body?.errors ? Object.values(err.body.errors).flat() : [];
  return fieldErrors.length ? fieldErrors.join(" ") : err?.message || fallback;
}

const templateKey = (t: { name: string; language: string }) => `${t.name}|${t.language}`;
const splitKey = (key: string) => {
  const at = key.lastIndexOf("|");
  return { name: key.slice(0, at), language: key.slice(at + 1) };
};
const isUtility = (t: Template) => (t.category ?? "").toUpperCase() === "UTILITY";
const hasMediaHeader = (t: Template) => MEDIA_HEADERS.includes((t.header_format ?? "").toUpperCase());
const fmt = (n: number) => n.toLocaleString("en-IN");

const toDraft = (a: Pick<Automation, "enabled" | "template_name" | "template_language" | "body_params">): Draft => ({
  enabled: a.enabled,
  key: a.template_name ? templateKey({ name: a.template_name, language: a.template_language }) : "",
  params: a.body_params ?? [],
});
const sameDraft = (a: Draft, b: Draft) =>
  a.enabled === b.enabled && a.key === b.key && JSON.stringify(a.params.map((p) => p.trim())) === JSON.stringify(b.params.map((p) => p.trim()));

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

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${
        on ? "bg-green" : "bg-gray-4 dark:bg-dark-3"
      }`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

/** Template text with {{1}}, {{2}}… filled with `values` (shown as typed) or highlighted when still empty. */
function TemplateText({ text, values }: { text: string; values: string[] }) {
  // split() with a capture group puts the placeholders at odd indexes
  const parts = text.split(/(\{\{\d+\}\})/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm">
      {parts.map((part, i) => {
        if (i % 2 === 0) return <span key={i}>{part}</span>;
        const value = values[Number(part.slice(2, -2)) - 1]?.trim();
        return value ? (
          <mark key={i} className="rounded bg-green-light-6 px-0.5 text-dark">
            {value}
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

export default function WhatsAppAutomatedMessagesPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <AutomatedMessagesView />
    </DashboardGuard>
  );
}

function AutomatedMessagesView() {
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [syncing, setSyncing] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await marketingApi.templates();
      setTemplates(res.data);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load message templates.") });
    }
  }, []);

  useEffect(() => {
    Promise.all([
      marketingApi
        .automations()
        .then((res) => setAutomations(res.data))
        .catch((e) => setNotice({ ok: false, text: errorText(e, "Could not load automated messages.") })),
      loadTemplates(),
    ]).finally(() => setLoading(false));
  }, [loadTemplates]);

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

  const approved = templates.filter((t) => t.status === "APPROVED");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-dark dark:text-white">🔔 Automated messages</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">
            WhatsApp messages that go out by themselves when something happens in the shop: an order is confirmed, shipped or delivered,
            a cart is left behind, or it&apos;s time to reorder. Each message goes out once per order or cart, as one of your approved
            WhatsApp templates.
          </p>
        </div>
        <button onClick={handleSync} disabled={syncing} className={btnOutline}>
          {syncing ? "Syncing…" : "🔄 Sync templates"}
        </button>
      </div>

      <div className="rounded-lg bg-gray-1 p-4 text-sm text-dark-4 dark:bg-dark-2 dark:text-dark-6">
        <p>
          <strong className="text-dark dark:text-white">Count clicks:</strong> give the template a URL button with the address{" "}
          <span className="break-all font-mono text-xs text-dark dark:text-white">{TRACKED_BUTTON_URL}</span>. Each customer then gets a
          personal tracked link, so you can see who tapped it and what they bought.
        </p>
      </div>

      <NoticeBar notice={notice} />

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <>
          {templates.length > 0 && approved.length === 0 && (
            <p className="rounded-lg bg-yellow-light-4 p-3 text-sm text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
              None of your WhatsApp templates is approved yet. Once WhatsApp approves one, click <strong>Sync templates</strong>.
            </p>
          )}
          {templates.length === 0 && (
            <p className="rounded-lg bg-yellow-light-4 p-3 text-sm text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
              No WhatsApp templates yet. Create them in WhatsApp Manager, wait for approval, then click <strong>Sync templates</strong>.
            </p>
          )}
          {automations.map((a) => (
            <AutomationCard key={a.event} automation={a} templates={templates} />
          ))}
        </>
      )}
    </div>
  );
}

// ── One automated message ───────────────────────────────────────────────────

function AutomationCard({ automation, templates }: { automation: Automation; templates: Template[] }) {
  const [saved, setSaved] = useState<Draft>(() => toDraft(automation));
  const [draft, setDraft] = useState<Draft>(saved);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const event = automation.event;
  const utilityEvent = automation.category === "utility";
  const badge = CATEGORY_BADGE[automation.category];

  const approved = templates.filter((t) => t.status === "APPROVED").sort((a, b) => a.name.localeCompare(b.name));
  const recommended = utilityEvent ? approved.filter(isUtility) : approved;
  const others = utilityEvent ? approved.filter((t) => !isUtility(t)) : [];
  const t = approved.find((x) => templateKey(x) === draft.key) ?? null;
  // A saved template that's no longer approved (or not synced) stays visible so it isn't lost silently
  const unknown = !!draft.key && !t;
  const params = t ? Array.from({ length: t.param_count }, (_, j) => draft.params[j] ?? "") : draft.params;
  const dirty = !sameDraft(draft, saved);

  const problem = !draft.enabled
    ? null
    : !draft.key
      ? "Pick a template to switch this on."
      : !t
        ? "Pick an approved template."
        : hasMediaHeader(t)
          ? "This template starts with a picture or file, which automated messages can't fill in. Pick another one."
          : params.some((p) => !p.trim())
            ? "Fill in every template value."
            : null;

  const chooseTemplate = (key: string) => {
    const next = approved.find((x) => templateKey(x) === key);
    setDraft((d) => ({ ...d, key, params: Array.from({ length: next?.param_count ?? 0 }, () => "") }));
    setNotice(null);
  };

  const setParam = (index: number, value: string) => {
    const next = [...params];
    next[index] = value;
    setDraft((d) => ({ ...d, params: next }));
    setNotice(null);
  };

  const save = async () => {
    if (problem) return;
    const { name, language } = t ?? (draft.key ? splitKey(draft.key) : { name: "", language: "" });
    setSaving(true);
    setNotice(null);
    try {
      const res = await marketingApi.saveAutomation(event, {
        enabled: draft.enabled,
        template_name: name || null,
        template_language: language || null,
        body_params: params.map((p) => p.trim()),
      });
      const next = toDraft(res.data);
      setSaved(next);
      setDraft(next);
      setNotice({ ok: true, text: "✓ Saved" });
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not save this message.") });
    } finally {
      setSaving(false);
    }
  };

  const extraHint =
    event === "order_confirmed" ? (
      <>Until this is on, the old plain-text confirmation is still sent.</>
    ) : event === "cart_abandoned" ? (
      <>
        Delay and coupon are in{" "}
        <Link href="/dashboards/whatsapp/settings" className={linkCls}>
          Settings
        </Link>
        .
      </>
    ) : event === "reorder" ? (
      <>
        Days after delivery are in{" "}
        <Link href="/dashboards/whatsapp/settings" className={linkCls}>
          Settings
        </Link>
        .
      </>
    ) : null;

  const optionLabel = (tpl: Template) =>
    `${tpl.name} (${tpl.language})${tpl.category ? ` · ${tpl.category.toLowerCase()}` : ""}${
      hasMediaHeader(tpl) ? " — has a picture header" : ""
    }`;
  const option = (tpl: Template) => (
    <option key={templateKey(tpl)} value={templateKey(tpl)} disabled={hasMediaHeader(tpl)}>
      {optionLabel(tpl)}
    </option>
  );

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-dark dark:text-white">{automation.label}</h2>
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>{badge.text}</span>
          </div>
          <p className="mt-1 text-sm text-dark-4 dark:text-dark-6">{WHEN[event] ?? ""}</p>
          <p className="mt-1 text-xs text-dark-4 dark:text-dark-6">
            Sent <span className="font-semibold text-dark dark:text-white">{fmt(automation.sent_7d)}</span> in the last 7 days ·{" "}
            {fmt(automation.sent_total)} in total
          </p>
          {extraHint && <p className="mt-1 text-xs text-dark-4 dark:text-dark-6">{extraHint}</p>}
        </div>
        <label className="flex items-center gap-3 text-sm font-semibold text-dark dark:text-white">
          <Toggle
            on={draft.enabled}
            onChange={() => {
              setDraft((d) => ({ ...d, enabled: !d.enabled }));
              setNotice(null);
            }}
            label={`Turn ${automation.label} on or off`}
          />
          {draft.enabled ? "On" : "Off"}
        </label>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div>
            <label className={labelCls}>WhatsApp template</label>
            <select value={draft.key} onChange={(e) => chooseTemplate(e.target.value)} className={selectCls}>
              <option value="">Choose a template…</option>
              {unknown && <option value={draft.key}>{splitKey(draft.key).name} (not approved or not synced)</option>}
              {utilityEvent && others.length > 0 ? (
                <>
                  {recommended.length > 0 && <optgroup label="Utility templates (recommended)">{recommended.map(option)}</optgroup>}
                  <optgroup label="Other templates">{others.map(option)}</optgroup>
                </>
              ) : (
                recommended.map(option)
              )}
            </select>
            <p className={hintCls}>
              {utilityEvent
                ? "Only approved templates are listed. Use a utility template for order updates."
                : "Only approved templates are listed."}
            </p>
            {utilityEvent && t && !isUtility(t) && (
              <p className="mt-1 text-xs font-medium text-yellow-dark-2 dark:text-yellow-300">
                ⚠ This is a {t.category?.toLowerCase() ?? "non-utility"} template. Order updates should use a utility template: marketing
                templates cost more per message and WhatsApp may hold some back.
              </p>
            )}
            {unknown && (
              <p className="mt-1 text-xs font-medium text-yellow-dark-2 dark:text-yellow-300">
                ⚠ The saved template isn&apos;t among your approved templates. Sync templates or pick another one.
              </p>
            )}
          </div>

          {t && t.param_count > 0 && (
            <div className="space-y-3">
              <p className="text-xs text-dark-4 dark:text-dark-6">
                Fill in each blank. Tap a chip to drop in details that change per customer; they&apos;re filled in when the message is sent.
              </p>
              {params.map((value, j) => (
                <div key={j}>
                  <label className={labelCls}>Value for {`{{${j + 1}}}`}</label>
                  <input value={value} onChange={(e) => setParam(j, e.target.value)} className={inputCls} />
                  {automation.placeholders.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {automation.placeholders.map((ph) => (
                        <button key={ph} type="button" onClick={() => setParam(j, value + ph)} className={chipCls} title={PLACEHOLDER_HELP[ph] ?? `Insert ${ph}`}>
                          + {ph}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          {t ? (
            <>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-dark-4 dark:text-dark-6">
                Template text · {t.language}
                {t.category && ` · ${t.category.toLowerCase()}`}
              </p>
              <div className="rounded-lg bg-[#E7F8DA] p-3 text-dark shadow-sm dark:bg-[#025C4B] dark:text-white">
                <TemplateText text={t.body} values={params} />
              </div>
              {t.has_tracked_button && <p className={hintCls}>🔗 The button gets a personal tracked link.</p>}
            </>
          ) : (
            <div className="flex h-full min-h-[6rem] items-center justify-center rounded-lg border border-dashed border-stroke p-4 text-center text-sm text-dark-4 dark:border-dark-3 dark:text-dark-6">
              Pick a template to see the message here.
            </div>
          )}
        </div>
      </div>

      {notice && !notice.ok && (
        <div className="mt-4">
          <NoticeBar notice={notice} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stroke pt-5 dark:border-dark-3">
        <button onClick={save} disabled={saving || !!problem || !dirty} className={btnPrimary}>
          {saving ? "Saving…" : "Save"}
        </button>
        {problem ? (
          <span className="text-sm text-dark-4 dark:text-dark-6">{problem}</span>
        ) : dirty ? (
          <span className="text-sm text-dark-4 dark:text-dark-6">Unsaved changes</span>
        ) : (
          notice?.ok && <span className="text-sm font-medium text-green-700 dark:text-green-300">{notice.text}</span>
        )}
      </div>
    </section>
  );
}
