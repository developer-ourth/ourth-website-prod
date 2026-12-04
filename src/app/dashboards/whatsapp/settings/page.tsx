"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, type MarketingSettings } from "@/lib/marketing-api";
import Link from "next/link";
import { useEffect, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;

const FIELDS = [
  "whatsapp_phone_number_id",
  "whatsapp_business_account_id",
  "whatsapp_display_number",
  "marketing_bot_enabled",
  "marketing_welcome_text",
  "marketing_handoff_text",
  "marketing_bulk_text",
  "marketing_hot_score",
  "marketing_shop_url",
  "instagram_account_id",
  "instagram_page_id",
] as const;
type Field = (typeof FIELDS)[number];
type Form = Record<Field, string>;
type Secrets = { whatsapp_access_token: string; instagram_access_token: string };

const EMPTY_SECRETS: Secrets = { whatsapp_access_token: "", instagram_access_token: "" };

const card = "rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark";
const inputCls =
  "w-full rounded-lg border border-stroke bg-transparent px-3 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:text-white";
const labelCls = "mb-1 block text-sm font-medium text-dark dark:text-white";
const hintCls = "mt-1 text-xs text-dark-4 dark:text-dark-6";
const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-50";
const btnSmall =
  "whitespace-nowrap rounded-md border border-stroke px-3 py-2 text-xs font-semibold text-dark transition hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2";
const sectionTitle = "mb-1 text-lg font-bold text-dark dark:text-white";
const sectionIntro = "mb-5 text-sm text-dark-4 dark:text-dark-6";

function errorText(e: unknown, fallback: string): string {
  const err = e as { status?: number; message?: string; body?: { errors?: Record<string, string[]> } } | null;
  const fieldErrors = err?.status === 422 && err.body?.errors ? Object.values(err.body.errors).flat() : [];
  return fieldErrors.length ? fieldErrors.join(" ") : err?.message || fallback;
}

const toForm = (s: MarketingSettings): Form =>
  Object.fromEntries(FIELDS.map((f) => [f, String(s[f] ?? "")])) as Form;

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

function SecretInput({
  label,
  isSet,
  value,
  onChange,
}: {
  label: string;
  isSet: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={isSet ? "Saved and hidden — paste a new token only to replace it" : "Paste the permanent system-user token"}
        className={`${inputCls} font-mono`}
      />
      <p className={hintCls}>{isSet ? "✅ A token is saved." : "⚠️ No token saved yet."}</p>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function WhatsAppSettingsPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <SettingsView />
    </DashboardGuard>
  );
}

function SettingsView() {
  const [info, setInfo] = useState<MarketingSettings | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [secrets, setSecrets] = useState<Secrets>(EMPTY_SECRETS);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    marketingApi
      .settings()
      .then((res) => {
        setInfo(res.data);
        setForm(toForm(res.data));
      })
      .catch((e) => setNotice({ ok: false, text: errorText(e, "Could not load settings.") }));
  }, []);

  const set = (field: Field, value: string) => setForm((f) => (f ? { ...f, [field]: value } : f));

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 2000);
    } catch {
      setNotice({ ok: false, text: "Couldn't copy automatically. Select the address and copy it by hand." });
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setNotice(null);
    try {
      const body: Parameters<typeof marketingApi.saveSettings>[0] = { ...form };
      // Secrets are only sent when typed; an empty value would keep the saved one anyway
      if (secrets.whatsapp_access_token.trim()) body.whatsapp_access_token = secrets.whatsapp_access_token.trim();
      if (secrets.instagram_access_token.trim()) body.instagram_access_token = secrets.instagram_access_token.trim();

      const res = await marketingApi.saveSettings(body);
      setInfo(res.data);
      setForm(toForm(res.data));
      setSecrets(EMPTY_SECRETS);
      setNotice({ ok: true, text: "Saved" });
    } catch (err) {
      setNotice({ ok: false, text: errorText(err, "Could not save settings.") });
    } finally {
      setSaving(false);
    }
  };

  if (!form || !info) {
    return (
      <div className="space-y-6">
        <NoticeBar notice={notice} />
        {!notice && (
          <div className="flex h-48 items-center justify-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        )}
      </div>
    );
  }

  const whatsappReady = !!form.whatsapp_phone_number_id && info.whatsapp_access_token_set;
  const botOn = form.marketing_bot_enabled === "true";
  const webhooks: { key: keyof MarketingSettings["webhooks"]; label: string; hint: string }[] = [
    { key: "whatsapp", label: "WhatsApp", hint: "Subscribe the “messages” field." },
    { key: "instagram", label: "Instagram", hint: "Subscribe “messages”, “messaging_postbacks” and “comments”." },
    { key: "lead_ads", label: "Lead form ads (Facebook Page)", hint: "Subscribe the Page “leadgen” field." },
  ];

  return (
    <form onSubmit={save} className="space-y-6">
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold text-dark dark:text-white">⚙️ Marketing Settings</h1>
        <p className="text-sm text-dark-4 dark:text-dark-6">
          Connect your WhatsApp number and Instagram account, and choose what the automatic welcome messages say. You only need to set
          this up once.
        </p>
      </div>

      {/* Setup checklist: open by default until WhatsApp is connected */}
      <details open={!whatsappReady} className={`${card} group`}>
        <summary className="cursor-pointer list-none text-lg font-bold text-dark dark:text-white">
          🧭 Setup checklist <span className="ml-1 text-sm font-normal text-dark-4 group-open:hidden dark:text-dark-6">(show)</span>
        </summary>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-dark-4 dark:text-dark-6">
          <li>
            In Meta Business Manager, finish <strong className="text-dark dark:text-white">business verification</strong> and add your real
            (production) WhatsApp number.
          </li>
          <li>
            Paste the <strong className="text-dark dark:text-white">phone number ID</strong>,{" "}
            <strong className="text-dark dark:text-white">WhatsApp Business Account ID</strong> and{" "}
            <strong className="text-dark dark:text-white">access token</strong> in the WhatsApp section below, then press Save.
          </li>
          <li>
            In your Meta app, open <strong className="text-dark dark:text-white">Webhooks</strong> and subscribe: WhatsApp (messages) to the
            WhatsApp address; Instagram (messages, messaging_postbacks, comments) to the Instagram address; Page (leadgen) to the lead-ads
            address. All three addresses are in the Webhooks section below.
          </li>
          <li>
            Create your message templates in WhatsApp Manager and wait for them to be approved, then press{" "}
            <strong className="text-dark dark:text-white">Sync templates</strong> on the{" "}
            <Link href="/dashboards/whatsapp/campaigns" className="font-semibold text-primary hover:underline dark:text-green-light">
              Campaigns
            </Link>{" "}
            page.
          </li>
          <li>
            Instagram: link the Instagram account to the Facebook Page; in App Review, request{" "}
            <span className="font-mono text-xs">instagram_manage_messages</span> and{" "}
            <span className="font-mono text-xs">instagram_manage_comments</span>; and in the Instagram app turn on{" "}
            <strong className="text-dark dark:text-white">&ldquo;Allow access to messages&rdquo;</strong>.
          </li>
        </ol>
      </details>

      <NoticeBar notice={notice} />

      {/* WhatsApp */}
      <section className={card}>
        <h2 className={sectionTitle}>💬 WhatsApp</h2>
        <p className={sectionIntro}>Find these in Meta Business Manager → WhatsApp Manager → Phone numbers, and API Setup in your Meta app.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelCls}>Phone number ID</label>
            <input value={form.whatsapp_phone_number_id} onChange={(e) => set("whatsapp_phone_number_id", e.target.value.trim())} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className={labelCls}>WhatsApp Business Account ID</label>
            <input
              value={form.whatsapp_business_account_id}
              onChange={(e) => set("whatsapp_business_account_id", e.target.value.trim())}
              className={`${inputCls} font-mono`}
            />
            <p className={hintCls}>Needed to sync your message templates.</p>
          </div>
          <div>
            <label className={labelCls}>Business WhatsApp number (for links)</label>
            <input
              value={form.whatsapp_display_number}
              onChange={(e) => set("whatsapp_display_number", e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              placeholder="9198XXXXXXXX"
              className={`${inputCls} font-mono`}
            />
            <p className={hintCls}>Digits only, with the country code (91 for India), e.g. 9198XXXXXXXX.</p>
          </div>
          <SecretInput
            label="Access token"
            isSet={info.whatsapp_access_token_set}
            value={secrets.whatsapp_access_token}
            onChange={(v) => setSecrets((s) => ({ ...s, whatsapp_access_token: v }))}
          />
        </div>
      </section>

      {/* Bot */}
      <section className={card}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className={sectionTitle}>🤖 Automatic replies</h2>
            <p className="text-sm text-dark-4 dark:text-dark-6">
              The welcome menu and keyword auto-replies. Switch off to answer every chat by hand.
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm font-semibold text-dark dark:text-white">
            <button
              type="button"
              role="switch"
              aria-checked={botOn}
              onClick={() => set("marketing_bot_enabled", botOn ? "false" : "true")}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${botOn ? "bg-green" : "bg-gray-4 dark:bg-dark-3"}`}
            >
              <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${botOn ? "translate-x-5" : "translate-x-0.5"}`} />
            </button>
            {botOn ? "On" : "Off"}
          </label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className={labelCls}>Welcome message</label>
            <textarea rows={3} value={form.marketing_welcome_text} onChange={(e) => set("marketing_welcome_text", e.target.value)} className={inputCls} />
            <p className={hintCls}>Sent to new WhatsApp chats, followed by the Shop products / Bulk order / Talk to us buttons.</p>
          </div>
          <div>
            <label className={labelCls}>&ldquo;Talk to us&rdquo; reply</label>
            <textarea rows={3} value={form.marketing_handoff_text} onChange={(e) => set("marketing_handoff_text", e.target.value)} className={inputCls} />
            <p className={hintCls}>Sent when someone asks for a person. The chat is flagged for the team.</p>
          </div>
          <div>
            <label className={labelCls}>Bulk order reply</label>
            <textarea rows={3} value={form.marketing_bulk_text} onChange={(e) => set("marketing_bulk_text", e.target.value)} className={inputCls} />
            <p className={hintCls}>Sent when someone taps Bulk order.</p>
          </div>
          <p className="text-xs text-dark-4 dark:text-dark-6 md:col-span-2">
            In these messages, <span className="font-mono">{"{first_name}"}</span> and <span className="font-mono">{"{name}"}</span> are
            replaced with the person&apos;s first or full name.
          </p>
          <div>
            <label className={labelCls}>Hot lead score</label>
            <input
              type="number"
              min={1}
              value={form.marketing_hot_score}
              onChange={(e) => set("marketing_hot_score", e.target.value)}
              className={inputCls}
            />
            <p className={hintCls}>Contacts whose score reaches this number are shown as hot leads.</p>
          </div>
          <div>
            <label className={labelCls}>Shop website address</label>
            <input
              type="url"
              value={form.marketing_shop_url}
              onChange={(e) => set("marketing_shop_url", e.target.value.trim())}
              placeholder="https://www.healingourth.com"
              className={inputCls}
            />
            <p className={hintCls}>Used for the Shop button and for your short WhatsApp links.</p>
          </div>
        </div>
      </section>

      {/* Instagram */}
      <section className={card}>
        <h2 className={sectionTitle}>📸 Instagram</h2>
        <p className={sectionIntro}>For replying to Instagram DMs and comments. The Instagram account must be linked to the Facebook Page.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelCls}>Instagram account ID</label>
            <input value={form.instagram_account_id} onChange={(e) => set("instagram_account_id", e.target.value.trim())} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className={labelCls}>Facebook Page ID</label>
            <input value={form.instagram_page_id} onChange={(e) => set("instagram_page_id", e.target.value.trim())} className={`${inputCls} font-mono`} />
          </div>
          <SecretInput
            label="Page access token"
            isSet={info.instagram_access_token_set}
            value={secrets.instagram_access_token}
            onChange={(v) => setSecrets((s) => ({ ...s, instagram_access_token: v }))}
          />
        </div>
      </section>

      {/* Webhooks */}
      <section className={card}>
        <h2 className={sectionTitle}>🔌 Webhooks</h2>
        <p className={sectionIntro}>Paste these addresses into your Meta app (Webhooks) so new messages, comments and leads reach us.</p>
        <div className="space-y-4">
          {webhooks.map((w) => (
            <div key={w.key}>
              <label className={labelCls}>{w.label}</label>
              <div className="flex gap-2">
                <input readOnly value={info.webhooks[w.key]} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono text-xs`} />
                <button type="button" onClick={() => copy(info.webhooks[w.key], w.key)} className={btnSmall}>
                  {copied === w.key ? "✓ Copied" : "Copy"}
                </button>
              </div>
              <p className={hintCls}>{w.hint}</p>
            </div>
          ))}
        </div>
        <p
          className={`mt-5 rounded-lg p-3 text-sm font-medium ${
            info.meta_webhook_ready
              ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
              : "bg-yellow-light-4 text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300"
          }`}
        >
          {info.meta_webhook_ready
            ? "✓ Meta webhook secret configured"
            : "⚠ Set META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN on the server"}
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? "Saving…" : "Save settings"}
        </button>
        {notice?.ok && <span className="text-sm font-medium text-green-700 dark:text-green-300">{notice.text}</span>}
      </div>
    </form>
  );
}
