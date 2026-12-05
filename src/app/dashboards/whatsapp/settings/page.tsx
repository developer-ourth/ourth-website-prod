"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, type MarketingSettings, type TrackedLink } from "@/lib/marketing-api";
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
  "marketing_ai_enabled",
  "marketing_ai_business_info",
  "marketing_ai_daily_limit",
  "marketing_coupon_code",
  "marketing_cart_delay_minutes",
  "marketing_reorder_days",
  "website_whatsapp_popup_enabled",
  "website_whatsapp_popup_link_code",
  "website_whatsapp_popup_title",
  "website_whatsapp_popup_text",
  "website_whatsapp_popup_delay",
] as const;
type Field = (typeof FIELDS)[number];
type Form = Record<Field, string>;
type Secrets = { whatsapp_access_token: string; instagram_access_token: string };

const EMPTY_SECRETS: Secrets = { whatsapp_access_token: "", instagram_access_token: "" };
const AI_INFO_MAX = 8000;
const AI_INFO_PLACEHOLDER = [
  "Delivery areas & times: e.g. Bengaluru in 1–2 days, rest of India in 4–7 days",
  "Bulk pricing: e.g. 10% off above 1,000 pieces; bigger orders get a custom quote",
  "Return policy: …",
  "Payment options: UPI, cards, cash on delivery …",
  "GST invoice: …",
].join("\n");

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
const selectCls = `${inputCls} dark:bg-gray-dark`;
const linkCls = "font-semibold text-primary hover:underline dark:text-green-light";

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
  const [links, setLinks] = useState<TrackedLink[] | null>(null);
  const [linksError, setLinksError] = useState("");

  useEffect(() => {
    marketingApi
      .settings()
      .then((res) => {
        setInfo(res.data);
        setForm(toForm(res.data));
      })
      .catch((e) => setNotice({ ok: false, text: errorText(e, "Could not load settings.") }));
    // Only for the pop-up's link picker, so a failure here doesn't block the page
    marketingApi
      .links()
      .then((res) => setLinks(res.data))
      .catch((e) => setLinksError(errorText(e, "Could not load your links.")));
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
  const aiOn = form.marketing_ai_enabled === "true";
  const popupOn = form.website_whatsapp_popup_enabled === "true";
  // Pop-up links first, then the rest; a saved code that no longer exists stays visible
  const popupLinks = (links ?? []).filter((l) => l.channel === "website_popup");
  const otherLinks = (links ?? []).filter((l) => l.channel !== "website_popup");
  const popupCode = form.website_whatsapp_popup_link_code;
  const popupCodeMissing = !!popupCode && links !== null && !links.some((l) => l.code === popupCode);
  const linkOption = (l: TrackedLink) => (
    <option key={l.id} value={l.code}>
      {l.name} ({l.code}){l.active ? "" : " — switched off"}
    </option>
  );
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

      {/* AI sales assistant */}
      <section className={card}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className={sectionTitle}>✨ AI sales assistant</h2>
            <p className="text-sm text-dark-4 dark:text-dark-6">
              The AI answers questions that the keyword rules and the menu don&apos;t cover, using your live product catalogue and the
              business info below. It hands the chat to a person for bulk quotes, complaints, or whenever it isn&apos;t sure.
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm font-semibold text-dark dark:text-white">
            <Toggle
              on={aiOn}
              onChange={() => set("marketing_ai_enabled", aiOn ? "false" : "true")}
              disabled={!info.ai_key_set}
              label="Turn the AI sales assistant on or off"
            />
            {aiOn ? "On" : "Off"}
          </label>
        </div>
        {!info.ai_key_set && (
          <p className="mb-5 rounded-lg bg-yellow-light-4 p-3 text-sm font-medium text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
            ⚠ Set ANTHROPIC_API_KEY on the server to enable
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className={labelCls}>What the AI should know about your business</label>
            <textarea
              rows={8}
              maxLength={AI_INFO_MAX}
              value={form.marketing_ai_business_info}
              onChange={(e) => set("marketing_ai_business_info", e.target.value)}
              placeholder={AI_INFO_PLACEHOLDER}
              className={inputCls}
            />
            <p className={hintCls}>
              Products and prices come from the live catalogue; add everything else a customer might ask.{" "}
              {form.marketing_ai_business_info.length.toLocaleString("en-IN")} / {AI_INFO_MAX.toLocaleString("en-IN")} characters.
            </p>
          </div>
          <div>
            <label className={labelCls}>AI replies per contact per day</label>
            <input
              type="number"
              min={1}
              value={form.marketing_ai_daily_limit}
              onChange={(e) => set("marketing_ai_daily_limit", e.target.value)}
              className={inputCls}
            />
            <p className={hintCls}>The most AI answers one person can get in a day.</p>
          </div>
          <div>
            <label className={labelCls}>AI model</label>
            <input readOnly value={info.ai_model || "—"} className={`${inputCls} font-mono text-dark-4 dark:text-dark-6`} />
            <p className={hintCls}>Set on the server.</p>
          </div>
        </div>
      </section>

      {/* Offers & reminders */}
      <section className={card}>
        <h2 className={sectionTitle}>🎁 Offers &amp; reminders</h2>
        <p className={sectionIntro}>
          Used by the abandoned-cart and reorder messages on the{" "}
          <Link href="/dashboards/whatsapp/automated-messages" className={linkCls}>
            Automated messages
          </Link>{" "}
          page.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className={labelCls}>Coupon code</label>
            <input
              value={form.marketing_coupon_code}
              onChange={(e) => set("marketing_coupon_code", e.target.value.trim())}
              placeholder="e.g. GREEN10"
              className={`${inputCls} font-mono`}
            />
            <p className={hintCls}>
              Used as <span className="font-mono">{"{coupon}"}</span>. Make sure the coupon exists in the shop. Leave empty for none.
            </p>
          </div>
          <div>
            <label className={labelCls}>Abandoned-cart reminder after</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={15}
                value={form.marketing_cart_delay_minutes}
                onChange={(e) => set("marketing_cart_delay_minutes", e.target.value)}
                className={inputCls}
              />
              <span className="text-sm text-dark-4 dark:text-dark-6">minutes</span>
            </div>
            <p className={hintCls}>How long a cart sits untouched before the reminder. At least 15 minutes.</p>
          </div>
          <div>
            <label className={labelCls}>Reorder reminder after</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={3}
                value={form.marketing_reorder_days}
                onChange={(e) => set("marketing_reorder_days", e.target.value)}
                className={inputCls}
              />
              <span className="text-sm text-dark-4 dark:text-dark-6">days</span>
            </div>
            <p className={hintCls}>
              Days after delivery, for customers who haven&apos;t ordered again. At least 3. Used as{" "}
              <span className="font-mono">{"{days}"}</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Website pop-up */}
      <section className={card}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className={sectionTitle}>🪟 Website pop-up</h2>
            <p className="text-sm text-dark-4 dark:text-dark-6">
              A small box on the website inviting visitors to chat on WhatsApp. It opens the chat through one of your tracked links, so you
              can see how many chats and customers it brings.
            </p>
          </div>
          <label className="flex items-center gap-3 text-sm font-semibold text-dark dark:text-white">
            <Toggle
              on={popupOn}
              onChange={() => set("website_whatsapp_popup_enabled", popupOn ? "false" : "true")}
              label="Turn the website pop-up on or off"
            />
            {popupOn ? "On" : "Off"}
          </label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={labelCls}>Tracked link</label>
            <select
              value={popupCode}
              onChange={(e) => set("website_whatsapp_popup_link_code", e.target.value)}
              disabled={links === null && !linksError}
              className={selectCls}
            >
              <option value="">{links === null && !linksError ? "Loading links…" : "Choose a link…"}</option>
              {(popupCodeMissing || (!!linksError && !!popupCode)) && (
                <option value={popupCode}>
                  {popupCode}
                  {popupCodeMissing ? " — link not found" : ""}
                </option>
              )}
              {popupLinks.length > 0 && otherLinks.length > 0 ? (
                <>
                  <optgroup label="Website pop-up links">{popupLinks.map(linkOption)}</optgroup>
                  <optgroup label="Other links">{otherLinks.map(linkOption)}</optgroup>
                </>
              ) : (
                (links ?? []).map(linkOption)
              )}
            </select>
            <p className={hintCls}>
              Create a link with the channel &ldquo;Website pop-up&rdquo; on the{" "}
              <Link href="/dashboards/whatsapp/links" className={linkCls}>
                Links
              </Link>{" "}
              page, then pick it here.
            </p>
            {linksError && <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">{linksError}</p>}
            {popupOn && !popupCode && (
              <p className="mt-1 text-xs font-medium text-yellow-dark-2 dark:text-yellow-300">⚠ Pick a link, or the pop-up won&apos;t show.</p>
            )}
          </div>
          <div>
            <label className={labelCls}>Show after</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={form.website_whatsapp_popup_delay}
                onChange={(e) => set("website_whatsapp_popup_delay", e.target.value)}
                className={inputCls}
              />
              <span className="text-sm text-dark-4 dark:text-dark-6">seconds</span>
            </div>
            <p className={hintCls}>How long a visitor is on the page before the pop-up appears.</p>
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Title</label>
            <input
              value={form.website_whatsapp_popup_title}
              onChange={(e) => set("website_whatsapp_popup_title", e.target.value)}
              placeholder="Get 10% off on WhatsApp 🌿"
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Text</label>
            <textarea
              rows={2}
              value={form.website_whatsapp_popup_text}
              onChange={(e) => set("website_whatsapp_popup_text", e.target.value)}
              placeholder="Chat with us on WhatsApp for offers, bulk prices and order updates."
              className={inputCls}
            />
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
