"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { useAuth } from "@/contexts/auth-context";
import {
  AUTOMATION_LABELS,
  marketingApi,
  SOURCE_LABELS,
  STAGE_LABELS,
  type Channel,
  type Contact,
  type ContactDetail,
  type ConversationFilter,
  type Message,
  type ProductOption,
  type Stage,
  type Template,
} from "@/lib/marketing-api";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

dayjs.extend(relativeTime);

type Thread = { contact: ContactDetail; messages: Message[]; has_more: boolean };
type SendBody = Parameters<typeof marketingApi.send>[1];
type ContactUpdate = Parameters<typeof marketingApi.updateContact>[1];
type TeamMember = { id: number; name: string; role: string };
/** accepted: the API took the message (input can be cleared); error: anything to show the agent. */
type SendResult = { accepted: boolean; error: string | null };

const FILTERS: { key: ConversationFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "needs_human", label: "Need reply" },
  { key: "hot", label: "Hot" },
  { key: "mine", label: "Mine" },
  { key: "subscribed", label: "Subscribed" },
];
const STAGES = Object.keys(STAGE_LABELS) as Stage[];
const XL_QUERY = "(min-width: 1280px)";

const TYPE_LABELS: Record<string, string> = {
  template: "📝 Template",
  product: "🛍️ Product",
  catalog: "📒 Catalogue",
  menu: "📋 Menu",
  image: "🖼️ Image",
  video: "🎬 Video",
  audio: "🎤 Voice note",
  document: "📄 Document",
  sticker: "Sticker",
  location: "📍 Location",
  interactive: "Button reply",
  button: "Button reply",
  reaction: "Reaction",
  order: "🛒 Order",
};

const errMsg = (e: unknown, fallback: string) => (e as { message?: string } | null)?.message || fallback;
const sourceLabel = (key: string | null) => (key ? SOURCE_LABELS[key] ?? key : "—");
const rupees = (n: number | string) => `₹${Number(n).toLocaleString("en-IN")}`;
const fmtDate = (iso: string) => dayjs(iso).format("D MMM YYYY, h:mm A");

const inputClass =
  "w-full rounded-lg border border-stroke bg-white px-3 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white";
const primaryButton =
  "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-50";

const fetchApprovedTemplates = () => marketingApi.templates().then((res) => res.data.filter((t) => t.status === "APPROVED"));
const fetchProducts = () => marketingApi.products().then((res) => res.data);

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Fetches once on first call and shares the result; a failed fetch is retried next time. */
function useLazyOnce<T>(fetcher: () => Promise<T>) {
  const request = useRef<Promise<T> | null>(null);
  return useCallback(() => {
    if (!request.current) {
      request.current = fetcher().catch((e) => {
        request.current = null;
        throw e;
      });
    }
    return request.current;
  }, [fetcher]);
}

function dayLabel(iso: string) {
  const d = dayjs(iso);
  if (d.isSame(dayjs(), "day")) return "Today";
  if (d.isSame(dayjs().subtract(1, "day"), "day")) return "Yesterday";
  return d.format(d.isSame(dayjs(), "year") ? "ddd, D MMM" : "D MMM YYYY");
}

function defaultChannel(contact: Contact, messages: Message[]): Channel {
  const lastIn = [...messages].reverse().find((m) => m.direction === "in");
  if (lastIn && (lastIn.channel === "whatsapp" ? contact.has_whatsapp : contact.has_instagram)) return lastIn.channel;
  return contact.has_whatsapp ? "whatsapp" : "instagram";
}

// ── Small pieces ────────────────────────────────────────────────────────────

function ChannelBadge({ channel }: { channel: Channel }) {
  return channel === "whatsapp" ? (
    <span className="rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-green-700 dark:bg-green-900/40 dark:text-green-300">WA</span>
  ) : (
    <span className="rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-pink-700 dark:bg-pink-900/40 dark:text-pink-300">IG</span>
  );
}

function NeedsReplyPill() {
  return (
    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-900/30 dark:text-orange-300">
      Needs reply
    </span>
  );
}

function Avatar({ name, className = "h-10 w-10 text-sm" }: { name: string; className?: string }) {
  const initials =
    (name || "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => Array.from(w)[0] ?? "")
      .join("")
      .toUpperCase() || "?";
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary dark:bg-green/20 dark:text-green ${className}`}>
      {initials}
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-10">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

function EmptyState({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 text-4xl">{icon}</div>
      <p className="font-semibold text-dark dark:text-white">{title}</p>
      <p className="mt-1 max-w-xs text-sm text-dark-4 dark:text-dark-6">{text}</p>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800 dark:border-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-300">
      {children}
    </div>
  );
}

function Toggle({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:opacity-50 ${checked ? "bg-green" : "bg-gray-4 dark:bg-dark-3"}`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition ${checked ? "translate-x-4.5" : "translate-x-0.5"}`} />
    </button>
  );
}

/** WhatsApp-style formatting: *bold*. */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\*[^*\n]+\*$/.test(p) ? <strong key={i}>{p.slice(1, -1)}</strong> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

// ── Conversation list ───────────────────────────────────────────────────────

function ConversationRow({ c, active, onSelect }: { c: Contact; active: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        onClick={onSelect}
        className={`flex w-full gap-3 border-b border-stroke/60 px-4 py-3 text-left transition dark:border-dark-3/60 ${
          active ? "bg-gray-2 dark:bg-dark-2" : "hover:bg-gray-1 dark:hover:bg-dark-2/50"
        }`}
      >
        <Avatar name={c.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`truncate text-sm text-dark dark:text-white ${c.unread_count > 0 ? "font-bold" : "font-semibold"}`}>{c.name || "Unknown"}</span>
            {c.stage === "qualified" && <span title="Hot lead">🔥</span>}
            <span className="ml-auto shrink-0 text-[11px] text-dark-5 dark:text-dark-6">
              {c.last_message_at ? dayjs(c.last_message_at).fromNow() : ""}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <p className={`min-w-0 flex-1 truncate text-xs ${c.unread_count > 0 ? "font-medium text-dark dark:text-white" : "text-dark-4 dark:text-dark-6"}`}>
              {c.last_message_preview || "No messages yet"}
            </p>
            {c.unread_count > 0 && (
              <span className="shrink-0 rounded-full bg-green px-1.5 text-[10px] font-bold leading-4 text-white">{c.unread_count}</span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {c.has_whatsapp && <ChannelBadge channel="whatsapp" />}
            {c.has_instagram && <ChannelBadge channel="instagram" />}
            {c.needs_human && <NeedsReplyPill />}
          </div>
        </div>
      </button>
    </li>
  );
}

// ── Thread ──────────────────────────────────────────────────────────────────

function StatusLine({ m }: { m: Message }) {
  switch (m.status) {
    case "queued":
      return <span>Sending…</span>;
    case "sent":
      return <span title="Sent">✓</span>;
    case "delivered":
      return <span title="Delivered">✓✓</span>;
    case "read":
      return (
        <span className="font-semibold text-blue-500" title="Read">
          ✓✓
        </span>
      );
    case "failed":
      return <span className="font-medium text-red">Failed{m.error ? `: ${m.error}` : ""}</span>;
    default:
      return null;
  }
}

function Bubble({ m, showChannel }: { m: Message; showChannel: boolean }) {
  const out = m.direction === "out";
  const color = !out
    ? "rounded-bl-sm bg-gray-2 dark:bg-dark-2"
    : m.channel === "instagram"
      ? "rounded-br-sm bg-purple-100 dark:bg-purple-900/50"
      : "rounded-br-sm bg-green-100 dark:bg-green-900/50";
  const sender = out ? m.sent_by ?? (m.campaign ? `Campaign: ${m.campaign}` : m.automated ? "Bot" : null) : null;
  const typeLabel = m.type === "text" || m.type === "comment" ? null : TYPE_LABELS[m.type] ?? m.type;
  const commentLabel = m.type === "comment" ? (out ? "replied to a comment" : "commented on a post") : null;
  const aiBadge = out && m.ai;
  const automationLabel = out && m.automation ? AUTOMATION_LABELS[m.automation] ?? m.automation : null;

  return (
    <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
      <div className={`flex max-w-[85%] flex-col sm:max-w-[70%] ${out ? "items-end" : "items-start"}`}>
        <div className={`rounded-2xl px-3.5 py-2 text-sm text-dark shadow-1 dark:text-white ${color} ${m.status === "failed" ? "ring-1 ring-red" : ""}`}>
          {(showChannel || typeLabel || commentLabel || aiBadge || automationLabel) && (
            <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-dark-4 dark:text-dark-6">
              {showChannel && <ChannelBadge channel={m.channel} />}
              {aiBadge && (
                <span
                  className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                  title="Written by the AI sales assistant"
                >
                  AI
                </span>
              )}
              {automationLabel && (
                <span
                  className="rounded bg-white/70 px-1.5 py-0.5 text-[10px] font-bold leading-none text-dark-4 dark:bg-white/10 dark:text-dark-6"
                  title="Sent automatically (Automated messages)"
                >
                  {automationLabel}
                </span>
              )}
              {commentLabel && <span>💬 {commentLabel}</span>}
              {typeLabel && <span>{typeLabel}</span>}
            </p>
          )}
          {m.body ? (
            <p className="whitespace-pre-wrap break-words">
              <RichText text={m.body} />
            </p>
          ) : (
            <p className="italic text-dark-4 dark:text-dark-6">[{typeLabel ?? m.type}]</p>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center justify-end gap-x-1.5 px-1 text-[11px] text-dark-5 dark:text-dark-6">
          <span title={fmtDate(m.created_at)}>{dayjs(m.created_at).format("h:mm A")}</span>
          {sender && <span>· {sender}</span>}
          {out && (
            <span>
              · <StatusLine m={m} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function MessageList({
  messages,
  hasMore,
  loadingEarlier,
  onLoadEarlier,
  showChannel,
}: {
  messages: Message[];
  hasMore: boolean;
  loadingEarlier: boolean;
  onLoadEarlier: () => void;
  showChannel: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prev = useRef<{ first?: number; last?: number; height: number }>({ height: 0 });

  // Keep the scroll position sensible: start at the bottom, stay put when older
  // messages are prepended, and follow new messages only if already near the bottom.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = messages[0]?.id;
    const last = messages[messages.length - 1]?.id;
    const p = prev.current;
    if (p.last === undefined) {
      el.scrollTop = el.scrollHeight;
    } else if (first !== p.first && last === p.last) {
      el.scrollTop += el.scrollHeight - p.height;
    } else if (last !== p.last && p.height - el.scrollTop - el.clientHeight < 150) {
      el.scrollTop = el.scrollHeight;
    }
    prev.current = { first, last, height: el.scrollHeight };
  }, [messages]);

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-5">
      {hasMore && (
        <div className="pb-2 text-center">
          <button
            onClick={onLoadEarlier}
            disabled={loadingEarlier}
            className="rounded-full border border-stroke px-3 py-1 text-xs font-medium text-dark-4 transition hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-dark-6 dark:hover:bg-dark-2"
          >
            {loadingEarlier ? "Loading…" : "Load earlier messages"}
          </button>
        </div>
      )}
      {messages.length === 0 && <p className="py-10 text-center text-sm text-dark-4 dark:text-dark-6">No messages yet.</p>}
      {messages.map((m, i) => {
        const newDay = i === 0 || !dayjs(messages[i - 1].created_at).isSame(m.created_at, "day");
        return (
          <Fragment key={m.id}>
            {newDay && (
              <div className="py-2 text-center">
                <span className="rounded-full bg-gray-2 px-3 py-1 text-[11px] font-medium text-dark-4 dark:bg-dark-2 dark:text-dark-6">{dayLabel(m.created_at)}</span>
              </div>
            )}
            <Bubble m={m} showChannel={showChannel} />
          </Fragment>
        );
      })}
    </div>
  );
}

// ── Composer ────────────────────────────────────────────────────────────────

function TemplateSender({
  load,
  sending,
  onSend,
}: {
  load: () => Promise<Template[]>;
  sending: boolean;
  onSend: (body: SendBody) => Promise<boolean>;
}) {
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [params, setParams] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load()
      .then(setTemplates)
      .catch((e) => setLoadError(errMsg(e, "Could not load templates.")));
  }, [load]);

  const keyOf = (t: Template) => `${t.name}|${t.language}`;
  const template = templates?.find((t) => keyOf(t) === key) ?? null;

  const choose = (k: string) => {
    setKey(k);
    setParams(Array<string>(templates?.find((t) => keyOf(t) === k)?.param_count ?? 0).fill(""));
    setError(null);
  };

  const setParam = (i: number, value: string) => setParams((prev) => prev.map((v, j) => (j === i ? value : v)));

  const preview = template ? template.body.replace(/\{\{(\d+)\}\}/g, (match, n: string) => params[Number(n) - 1]?.trim() || match) : "";

  const submit = async () => {
    if (!template) return;
    if (params.some((p) => !p.trim())) {
      setError("Fill in every variable first.");
      return;
    }
    setError(null);
    const ok = await onSend({
      channel: "whatsapp",
      kind: "template",
      template_name: template.name,
      template_language: template.language,
      body_params: params.map((p) => p.trim()),
    });
    if (ok) choose("");
  };

  return (
    <div className="mb-3 space-y-3 rounded-lg border border-stroke p-3 dark:border-dark-3">
      {loadError ? (
        <p className="text-sm text-red">{loadError}</p>
      ) : !templates ? (
        <p className="text-sm text-dark-4 dark:text-dark-6">Loading templates…</p>
      ) : templates.length === 0 ? (
        <p className="text-sm text-dark-4 dark:text-dark-6">
          No approved templates yet. Create them in WhatsApp Manager, then sync them on the{" "}
          <Link href="/dashboards/whatsapp/campaigns" className="font-semibold underline">
            Campaigns
          </Link>{" "}
          page.
        </p>
      ) : (
        <>
          <select value={key} onChange={(e) => choose(e.target.value)} className={inputClass}>
            <option value="">Choose an approved template…</option>
            {templates.map((t) => (
              <option key={keyOf(t)} value={keyOf(t)}>
                {t.name} ({t.language}){t.category ? ` · ${t.category.toLowerCase()}` : ""}
              </option>
            ))}
          </select>

          {template && (
            <>
              <div className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-green-50 p-3 text-sm text-dark dark:bg-green-900/20 dark:text-white">
                {template.header_format && (
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">{template.header_format} header</p>
                )}
                {preview}
              </div>
              {params.map((p, i) => (
                <div key={i}>
                  <label className="mb-1 block text-xs font-medium text-dark-4 dark:text-dark-6">Variable {`{{${i + 1}}}`}</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={p} onChange={(e) => setParam(i, e.target.value)} className={`${inputClass} min-w-0 flex-1`} />
                    {["{first_name}", "{name}"].map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => setParam(i, p + token)}
                        className="rounded-full bg-gray-2 px-2 py-1 font-mono text-xs text-dark-4 transition hover:bg-gray-3 dark:bg-dark-2 dark:text-dark-6 dark:hover:bg-dark-3"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-dark-4 dark:text-dark-6">
                  {params.length > 0 ? "{first_name} and {name} are filled in with this contact's name." : "This template has no variables."}
                </p>
                <button onClick={submit} disabled={sending} className={primaryButton}>
                  {sending ? "Sending…" : "Send template"}
                </button>
              </div>
            </>
          )}
          {error && <p className="text-sm text-red">{error}</p>}
        </>
      )}
    </div>
  );
}

function ProductPicker({ load, disabled, onPick }: { load: () => Promise<ProductOption[]>; disabled: boolean; onPick: (id: number) => void }) {
  const [products, setProducts] = useState<ProductOption[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    load()
      .then(setProducts)
      .catch((e) => setLoadError(errMsg(e, "Could not load products.")));
  }, [load]);

  const q = query.trim().toLowerCase();
  const shown = (products ?? []).filter((p) => p.name.toLowerCase().includes(q));

  return (
    <div className="mb-3 rounded-lg border border-stroke p-3 dark:border-dark-3">
      {loadError ? (
        <p className="text-sm text-red">{loadError}</p>
      ) : !products ? (
        <p className="text-sm text-dark-4 dark:text-dark-6">Loading products…</p>
      ) : (
        <>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" className={inputClass} />
          <ul className="mt-2 max-h-56 divide-y divide-stroke overflow-y-auto dark:divide-dark-3">
            {shown.length === 0 && <li className="py-3 text-center text-sm text-dark-4 dark:text-dark-6">No products found.</li>}
            {shown.map((p) => {
              const sale = p.discounted_price && Number(p.discounted_price) < Number(p.base_price) ? p.discounted_price : null;
              return (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  {p.primary_image_url ? (
                    <img src={p.primary_image_url} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-stroke object-cover dark:border-dark-3" />
                  ) : (
                    <div className="h-10 w-10 shrink-0 rounded-lg bg-gray-2 dark:bg-dark-2" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-dark dark:text-white">{p.name}</p>
                    <p className="text-xs text-dark-4 dark:text-dark-6">
                      {sale ? (
                        <>
                          {rupees(sale)} <s>{rupees(p.base_price)}</s>
                        </>
                      ) : (
                        rupees(p.base_price)
                      )}
                    </p>
                  </div>
                  <button
                    onClick={() => onPick(p.id)}
                    disabled={disabled}
                    className="rounded-lg border border-primary px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary/10 disabled:opacity-50 dark:border-green dark:text-green"
                  >
                    Send
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function Composer({
  contact,
  messages,
  onSend,
  loadTemplates,
  loadProducts,
}: {
  contact: ContactDetail;
  messages: Message[];
  onSend: (body: SendBody) => Promise<SendResult>;
  loadTemplates: () => Promise<Template[]>;
  loadProducts: () => Promise<ProductOption[]>;
}) {
  const [channel, setChannel] = useState<Channel>(() => defaultChannel(contact, messages));
  const [text, setText] = useState("");
  const [panel, setPanel] = useState<"template" | "product" | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const both = contact.has_whatsapp && contact.has_instagram;
  const windowOpen = channel === "whatsapp" ? contact.whatsapp_window_open : contact.instagram_window_open;

  // Grow the textarea with its content (up to ~6 lines), and shrink back after sending.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const send = async (body: SendBody) => {
    setSending(true);
    setError(null);
    const res = await onSend(body);
    setSending(false);
    setError(res.error);
    if (res.accepted) {
      if (body.kind === "text") setText("");
      setPanel(null);
    }
    return res.accepted;
  };

  const sendText = () => {
    const t = text.trim();
    if (t && !sending) send({ channel, kind: "text", text: t });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendText();
    }
  };

  const switchChannel = (next: Channel) => {
    setChannel(next);
    setPanel(null);
    setError(null);
  };

  const togglePanel = (next: "template" | "product") => setPanel((p) => (p === next ? null : next));

  const quickButton = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-medium transition disabled:opacity-50 ${
      active
        ? "border-primary bg-primary text-white"
        : "border-stroke text-dark hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
    }`;

  const textBox = (
    <div className="flex items-end gap-2">
      <textarea
        ref={textareaRef}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={`Message on ${channel === "whatsapp" ? "WhatsApp" : "Instagram"}… (Shift+Enter for a new line)`}
        className={`${inputClass} min-h-[42px] resize-none`}
      />
      <button onClick={sendText} disabled={sending || !text.trim()} className={`${primaryButton} shrink-0`}>
        {sending ? "Sending…" : "Send"}
      </button>
    </div>
  );

  return (
    <div className="max-h-[60%] shrink-0 overflow-y-auto border-t border-stroke p-3 dark:border-dark-3 sm:p-4">
      {(both || (channel === "whatsapp" && windowOpen)) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {both && (
            <div className="flex rounded-lg border border-stroke p-0.5 dark:border-dark-3">
              {(["whatsapp", "instagram"] as const).map((ch) => (
                <button
                  key={ch}
                  onClick={() => switchChannel(ch)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    channel === ch
                      ? ch === "whatsapp"
                        ? "bg-green text-white"
                        : "bg-pink-500 text-white"
                      : "text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white"
                  }`}
                >
                  {ch === "whatsapp" ? "WhatsApp" : "Instagram"}
                </button>
              ))}
            </div>
          )}
          {channel === "whatsapp" && windowOpen && (
            <>
              <button onClick={() => send({ channel: "whatsapp", kind: "catalog" })} disabled={sending} className={quickButton(false)}>
                📒 Send catalogue
              </button>
              <button onClick={() => send({ channel: "whatsapp", kind: "menu" })} disabled={sending} className={quickButton(false)}>
                📋 Send menu
              </button>
              <button onClick={() => togglePanel("product")} className={quickButton(panel === "product")}>
                🛍️ Send product
              </button>
              <button onClick={() => togglePanel("template")} className={quickButton(panel === "template")}>
                📝 Send template
              </button>
            </>
          )}
        </div>
      )}

      {channel === "whatsapp" ? (
        windowOpen ? (
          <>
            {panel === "product" && (
              <ProductPicker load={loadProducts} disabled={sending} onPick={(id) => send({ channel: "whatsapp", kind: "product", product_id: id })} />
            )}
            {panel === "template" && <TemplateSender load={loadTemplates} sending={sending} onSend={send} />}
            {textBox}
          </>
        ) : (
          <>
            <Notice>⏰ 24-hour window closed — WhatsApp only allows an approved template until they message you again.</Notice>
            <TemplateSender load={loadTemplates} sending={sending} onSend={send} />
          </>
        )
      ) : windowOpen ? (
        textBox
      ) : (
        <Notice>Instagram allows replies only within 24 hours of their last message.</Notice>
      )}

      {error && <p className="mt-2 text-sm font-medium text-red">{error}</p>}
    </div>
  );
}

// ── Contact panel ───────────────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">{label}</p>
      <div className="text-sm text-dark dark:text-white">{children}</div>
    </div>
  );
}

function ContactPanel({
  contact,
  team,
  meId,
  onUpdate,
  onClose,
}: {
  contact: ContactDetail;
  team: TeamMember[];
  meId: number | null;
  onUpdate: (body: ContactUpdate) => Promise<string | null>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");

  const save = async (body: ContactUpdate) => {
    setSaving(true);
    setError(null);
    const err = await onUpdate(body);
    setSaving(false);
    setError(err);
    return !err;
  };

  const saveName = async () => {
    const name = nameDraft?.trim();
    if (!name || name === contact.name) {
      setNameDraft(null);
      return;
    }
    if (await save({ name })) setNameDraft(null);
  };

  const addTag = async () => {
    const tag = tagInput.trim().replace(/,+$/, "").trim();
    if (!tag) return;
    if (contact.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      setTagInput("");
      return;
    }
    if (await save({ tags: [...contact.tags, tag] })) setTagInput("");
  };

  const toggleSubscribed = (next: boolean) => {
    if (!next && !window.confirm(`Unsubscribe ${contact.name || "this contact"} from WhatsApp marketing?`)) return;
    save({ subscribed: next });
  };

  const assigned = contact.assigned_to;
  const assignees = assigned && !team.some((m) => m.id === assigned.id) ? [...team, { ...assigned, role: "" }] : team;

  return (
    <>
      <div className="flex items-center justify-between border-b border-stroke px-4 py-3 dark:border-dark-3">
        <p className="font-semibold text-dark dark:text-white">Contact details</p>
        <button onClick={onClose} aria-label="Close details" className="rounded-lg px-2 py-1 text-dark-4 transition hover:bg-gray-2 dark:text-dark-6 dark:hover:bg-dark-2">
          ✕
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {error && <div className="rounded-lg bg-red-100 p-2.5 text-sm font-medium text-red-800">{error}</div>}

        <Field label="Name">
          {nameDraft === null ? (
            <div className="flex items-center gap-2">
              <span className="font-semibold">{contact.name || "Unknown"}</span>
              <button onClick={() => setNameDraft(contact.name)} className="text-xs font-medium text-primary hover:underline dark:text-green">
                Edit
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveName();
                  if (e.key === "Escape") setNameDraft(null);
                }}
                className={`${inputClass} py-1.5`}
              />
              <button onClick={saveName} disabled={saving} className="rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50">
                Save
              </button>
            </div>
          )}
        </Field>

        {(contact.wa_id || contact.ig_username) && (
          <div className="grid grid-cols-1 gap-4">
            {contact.wa_id && (
              <Field label="WhatsApp">
                <a href={`https://wa.me/${contact.wa_id}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline dark:text-green">
                  +{contact.wa_id}
                </a>
              </Field>
            )}
            {contact.ig_username && (
              <Field label="Instagram">
                <a
                  href={`https://instagram.com/${contact.ig_username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline dark:text-green"
                >
                  @{contact.ig_username}
                </a>
              </Field>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Field label="Source">
            <span>{sourceLabel(contact.source)}</span>
            {contact.source_ref && <span className="block break-all text-xs text-dark-4 dark:text-dark-6">{contact.source_ref}</span>}
          </Field>
          <Field label="Score">
            <span className="font-bold">{contact.score}</span>
          </Field>
        </div>

        <Field label="Stage">
          <select value={contact.stage} disabled={saving} onChange={(e) => save({ stage: e.target.value as Stage })} className={inputClass}>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Tags">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {contact.tags.length === 0 && <span className="text-xs text-dark-4 dark:text-dark-6">No tags yet</span>}
            {contact.tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-gray-2 py-0.5 pl-2.5 pr-1 text-xs text-dark dark:bg-dark-2 dark:text-white">
                {t}
                <button
                  onClick={() => save({ tags: contact.tags.filter((x) => x !== t) })}
                  disabled={saving}
                  aria-label={`Remove tag ${t}`}
                  className="rounded-full px-1 text-dark-5 hover:bg-gray-3 hover:text-red disabled:opacity-50 dark:hover:bg-dark-3"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              }
            }}
            disabled={saving}
            placeholder="Add a tag and press Enter"
            className={`${inputClass} py-1.5`}
          />
        </Field>

        <Field label="Assigned to">
          <select
            value={assigned?.id ?? ""}
            disabled={saving}
            onChange={(e) => save({ assigned_user_id: e.target.value ? Number(e.target.value) : null })}
            className={inputClass}
          >
            <option value="">Unassigned</option>
            {assignees.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {meId !== null && assigned?.id !== meId && (
            <button
              onClick={() => save({ assigned_user_id: meId })}
              disabled={saving}
              className="mt-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-50 dark:text-green"
            >
              Assign to me
            </button>
          )}
        </Field>

        <div className="space-y-3 rounded-lg border border-stroke p-3 dark:border-dark-3">
          <label className="flex items-center justify-between gap-3 text-sm text-dark dark:text-white">
            <span>
              Needs reply
              <span className="block text-xs text-dark-4 dark:text-dark-6">Flag for a person to answer</span>
            </span>
            <Toggle label="Needs reply" checked={contact.needs_human} disabled={saving} onChange={(v) => save({ needs_human: v })} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm text-dark dark:text-white">
            <span>
              Subscribed
              <span className="block text-xs text-dark-4 dark:text-dark-6">Receives WhatsApp marketing</span>
            </span>
            <Toggle label="Subscribed" checked={contact.subscribed} disabled={saving} onChange={toggleSubscribed} />
          </label>
          <p className="text-xs text-dark-4 dark:text-dark-6">
            {!contact.subscribed && contact.opted_out_at
              ? `Opted out ${fmtDate(contact.opted_out_at)}`
              : contact.opted_in_at
                ? `Opted in ${fmtDate(contact.opted_in_at)}${contact.opt_in_source ? ` via ${sourceLabel(contact.opt_in_source)}` : ""}`
                : "No opt-in recorded"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Orders">
            <span className="font-semibold">{contact.orders_count}</span>
            <span className="block text-xs text-dark-4 dark:text-dark-6">{rupees(contact.orders_total)} total</span>
          </Field>
          <Field label="Ref code">
            <span className="break-all font-mono text-xs">{contact.ref_code || "—"}</span>
          </Field>
        </div>

        <Field label="Follow-ups">
          {contact.sequences.length === 0 ? (
            <span className="text-xs text-dark-4 dark:text-dark-6">Not in any follow-up sequence</span>
          ) : (
            <ul className="space-y-1.5">
              {contact.sequences.map((s, i) => (
                <li key={i} className="flex items-start justify-between gap-2 text-xs">
                  <span className="min-w-0">
                    <span className="font-medium">{s.name ?? "Deleted sequence"}</span>
                    <span className="text-dark-4 dark:text-dark-6"> · step {s.step}</span>
                    {s.stop_reason && <span className="block text-dark-4 dark:text-dark-6">{s.stop_reason}</span>}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-semibold capitalize ${
                      s.status === "active"
                        ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300"
                        : "bg-gray-2 text-dark-4 dark:bg-dark-2 dark:text-dark-6"
                    }`}
                  >
                    {s.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Field>

        <p className="text-xs text-dark-5 dark:text-dark-6">First contact {fmtDate(contact.created_at)}</p>
      </div>
    </>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

function Inbox() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedId = Number(searchParams.get("contact")) || null;
  const { user } = useAuth();

  // Conversation list
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [channel, setChannel] = useState<Channel | "">("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput.trim(), 400);
  const query = useMemo(() => ({ filter, channel, search }), [filter, channel, search]);
  const queryKeyRef = useRef("");
  const pagesLoadedRef = useRef(1);

  const [list, setList] = useState<Contact[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // Open conversation
  const [thread, setThread] = useState<Thread | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const openIdRef = useRef<number | null>(null);

  const [team, setTeam] = useState<TeamMember[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const loadTemplates = useLazyOnce(fetchApprovedTemplates);
  const loadProducts = useLazyOnce(fetchProducts);

  useEffect(() => {
    marketingApi
      .team()
      .then((res) => setTeam(res.data))
      .catch(() => setTeam([]));
    setPanelOpen(window.matchMedia(XL_QUERY).matches);
  }, []);

  /** Fetches page 1. On a poll, pages already loaded via "Load more" are kept below it. */
  const loadFirstPage = useCallback(
    async (reset: boolean) => {
      const key = JSON.stringify(query);
      try {
        const res = await marketingApi.conversations({ ...query, page: 1 });
        if (key !== queryKeyRef.current) return;
        const { data } = res.data;
        if (reset) {
          pagesLoadedRef.current = 1;
          setPage(1);
        }
        setList((prev) => {
          if (pagesLoadedRef.current === 1) return data;
          const fresh = new Set(data.map((c) => c.id));
          return [...data, ...prev.filter((c) => !fresh.has(c.id))];
        });
        setLastPage(res.data.last_page);
        setTotal(res.data.total);
        setListError(null);
      } catch (e) {
        if (key === queryKeyRef.current && reset) setListError(errMsg(e, "Could not load conversations."));
      } finally {
        if (key === queryKeyRef.current) setListLoading(false);
      }
    },
    [query],
  );

  useEffect(() => {
    queryKeyRef.current = JSON.stringify(query);
    pagesLoadedRef.current = 1;
    setPage(1);
    setList([]);
    setListLoading(true);
    loadFirstPage(true);
    const timer = setInterval(() => {
      if (!document.hidden) loadFirstPage(false);
    }, 10000);
    return () => clearInterval(timer);
  }, [query, loadFirstPage]);

  const loadMore = async () => {
    const key = queryKeyRef.current;
    const next = pagesLoadedRef.current + 1;
    setLoadingMore(true);
    try {
      const res = await marketingApi.conversations({ ...query, page: next });
      if (key !== queryKeyRef.current) return;
      pagesLoadedRef.current = next;
      setPage(next);
      setLastPage(res.data.last_page);
      setList((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...res.data.data.filter((c) => !seen.has(c.id))];
      });
    } catch (e) {
      setListError(errMsg(e, "Could not load more conversations."));
    } finally {
      setLoadingMore(false);
    }
  };

  /** Fetches the latest page of a thread, keeping any earlier messages already loaded above it. */
  const refreshThread = useCallback(async (id: number, initial = false) => {
    try {
      const res = await marketingApi.conversation(id);
      if (openIdRef.current !== id) return;
      const latest = res.data;
      setThread((prev) => {
        let next: Thread = latest;
        if (prev && prev.contact.id === id && latest.messages.length > 0) {
          const oldest = latest.messages[0].id;
          const earlier = prev.messages.filter((m) => m.id < oldest);
          if (earlier.length > 0) next = { ...latest, messages: [...earlier, ...latest.messages], has_more: prev.has_more };
        }
        // Polling returns new objects every time; skip the re-render when nothing changed.
        return prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
      setThreadError(null);
      // Opening a thread marks it read, so mirror the fresh contact into the list row.
      setList((prev) => prev.map((c) => (c.id === id ? { ...c, ...latest.contact } : c)));
    } catch (e) {
      if (initial && openIdRef.current === id) setThreadError(errMsg(e, "Could not load this conversation."));
    }
  }, []);

  useEffect(() => {
    openIdRef.current = selectedId;
    setThread(null);
    setThreadError(null);
    if (!selectedId) return;
    refreshThread(selectedId, true);
    const timer = setInterval(() => {
      if (!document.hidden) refreshThread(selectedId);
    }, 5000);
    return () => clearInterval(timer);
  }, [selectedId, refreshThread]);

  // The URL can change before the effect above clears the old thread; never show a mismatched one.
  const activeThread = thread && thread.contact.id === selectedId ? thread : null;

  const loadEarlier = async () => {
    if (!activeThread || activeThread.messages.length === 0) return;
    const id = activeThread.contact.id;
    setLoadingEarlier(true);
    try {
      const res = await marketingApi.conversation(id, activeThread.messages[0].id);
      if (openIdRef.current !== id) return;
      setThread((prev) => {
        if (!prev) return prev;
        const have = new Set(prev.messages.map((m) => m.id));
        return { ...prev, messages: [...res.data.messages.filter((m) => !have.has(m.id)), ...prev.messages], has_more: res.data.has_more };
      });
    } catch (e) {
      setThreadError(errMsg(e, "Could not load earlier messages."));
    } finally {
      setLoadingEarlier(false);
    }
  };

  const selectConversation = (id: number | null) => {
    if (id && !window.matchMedia(XL_QUERY).matches) setPanelOpen(false);
    router.replace(id ? `${pathname}?contact=${id}` : pathname, { scroll: false });
  };

  const sendMessage = async (body: SendBody): Promise<SendResult> => {
    if (!selectedId) return { accepted: false, error: null };
    const id = selectedId;
    try {
      const res = await marketingApi.send(id, body);
      await refreshThread(id);
      loadFirstPage(false);
      const failed = res.data?.status === "failed";
      return { accepted: true, error: failed ? res.data.error || res.message || "The message could not be delivered." : null };
    } catch (e) {
      return { accepted: false, error: errMsg(e, "Could not send the message.") };
    }
  };

  const updateContact = async (body: ContactUpdate): Promise<string | null> => {
    if (!selectedId) return null;
    const id = selectedId;
    try {
      await marketingApi.updateContact(id, body);
      await refreshThread(id);
      loadFirstPage(false);
      return null;
    } catch (e) {
      return errMsg(e, "Could not update the contact.");
    }
  };

  const unfiltered = filter === "all" && channel === "" && search === "";
  const contact = activeThread?.contact;
  const messages = activeThread?.messages ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-dark dark:text-white">💬 Inbox</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">WhatsApp and Instagram conversations in one place.</p>
        </div>
        <Link href="/dashboards/whatsapp" className="text-sm font-medium text-primary hover:underline dark:text-green">
          ← Overview
        </Link>
      </div>

      <div className="relative flex h-[calc(100dvh-13rem)] min-h-[520px] overflow-hidden rounded-[10px] bg-white shadow-1 dark:bg-gray-dark">
        {/* Conversation list */}
        <aside className={`${selectedId ? "hidden lg:flex" : "flex"} w-full shrink-0 flex-col border-stroke dark:border-dark-3 lg:w-80 lg:border-r 2xl:w-96`}>
          <div className="space-y-3 border-b border-stroke p-4 dark:border-dark-3">
            <div className="flex gap-2">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, number, @username"
                className={`${inputClass} min-w-0 flex-1`}
              />
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as Channel | "")}
                aria-label="Channel"
                className="rounded-lg border border-stroke bg-white px-2 py-2 text-sm text-dark outline-none focus:border-primary dark:border-dark-3 dark:bg-dark-2 dark:text-white"
              >
                <option value="">All</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="instagram">Instagram</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    filter === f.key ? "bg-primary text-white" : "bg-gray-2 text-dark-4 hover:bg-gray-3 dark:bg-dark-2 dark:text-dark-6 dark:hover:bg-dark-3"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {listLoading && list.length === 0 ? (
              <Spinner />
            ) : listError && list.length === 0 ? (
              <div className="p-4 text-center">
                <p className="mb-3 text-sm text-red">{listError}</p>
                <button onClick={() => loadFirstPage(true)} className={primaryButton}>
                  Try again
                </button>
              </div>
            ) : list.length === 0 ? (
              unfiltered ? (
                <EmptyState icon="📭" title="No conversations yet" text="When people message you on WhatsApp or Instagram they appear here." />
              ) : (
                <EmptyState icon="🔍" title="Nothing here" text="No conversations match these filters." />
              )
            ) : (
              <>
                <ul>
                  {list.map((c) => (
                    <ConversationRow key={c.id} c={c} active={c.id === selectedId} onSelect={() => selectConversation(c.id)} />
                  ))}
                </ul>
                {page < lastPage && (
                  <div className="p-3 text-center">
                    <button
                      onClick={loadMore}
                      disabled={loadingMore}
                      className="rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-dark transition hover:bg-gray-2 disabled:opacity-50 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
                    >
                      {loadingMore ? "Loading…" : "Load more"}
                    </button>
                  </div>
                )}
                <p className="px-4 pb-3 text-center text-xs text-dark-5 dark:text-dark-6">
                  {list.length} of {total.toLocaleString("en-IN")} conversations
                </p>
              </>
            )}
          </div>
        </aside>

        {/* Thread */}
        <section className={`${selectedId ? "flex" : "hidden lg:flex"} min-w-0 flex-1 flex-col`}>
          {!selectedId ? (
            <EmptyState icon="💬" title="No conversation selected" text="Pick a conversation on the left to read and reply." />
          ) : !contact ? (
            <>
              <div className="border-b border-stroke p-3 dark:border-dark-3 lg:hidden">
                <button onClick={() => selectConversation(null)} className="text-sm font-medium text-primary dark:text-green">
                  ← Conversations
                </button>
              </div>
              {threadError ? <EmptyState icon="⚠️" title="Couldn't open this conversation" text={threadError} /> : <Spinner />}
            </>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-stroke px-3 py-3 dark:border-dark-3 sm:px-4">
                <button
                  onClick={() => selectConversation(null)}
                  aria-label="Back to conversations"
                  className="rounded-lg px-2 py-1 text-lg text-dark transition hover:bg-gray-2 dark:text-white dark:hover:bg-dark-2 lg:hidden"
                >
                  ←
                </button>
                <Avatar name={contact.name} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-semibold text-dark dark:text-white">
                    <span className="truncate">{contact.name || "Unknown"}</span>
                    {contact.stage === "qualified" && <span title="Hot lead">🔥</span>}
                    {contact.needs_human && <NeedsReplyPill />}
                  </p>
                  <p className="truncate text-xs text-dark-4 dark:text-dark-6">
                    {[contact.wa_id && `+${contact.wa_id}`, contact.ig_username && `@${contact.ig_username}`, STAGE_LABELS[contact.stage], `Score ${contact.score}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <button
                  onClick={() => setPanelOpen((o) => !o)}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    panelOpen
                      ? "border-primary bg-primary text-white"
                      : "border-stroke text-dark hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2"
                  }`}
                >
                  ⓘ Details
                </button>
              </div>

              {threadError && (
                <div className="flex items-center justify-between gap-3 bg-red-100 px-4 py-2 text-sm text-red-800">
                  {threadError}
                  <button onClick={() => setThreadError(null)} aria-label="Dismiss" className="font-bold">
                    ✕
                  </button>
                </div>
              )}

              <MessageList
                key={contact.id}
                messages={messages}
                hasMore={activeThread?.has_more ?? false}
                loadingEarlier={loadingEarlier}
                onLoadEarlier={loadEarlier}
                showChannel={contact.has_whatsapp && contact.has_instagram}
              />
              <Composer
                key={contact.id}
                contact={contact}
                messages={messages}
                onSend={sendMessage}
                loadTemplates={loadTemplates}
                loadProducts={loadProducts}
              />
            </>
          )}
        </section>

        {/* Contact details: a column on wide screens, an overlay below xl */}
        {contact && panelOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-stroke bg-white shadow-3 dark:border-dark-3 dark:bg-gray-dark sm:w-80 xl:static xl:z-auto xl:border-l xl:shadow-none">
            <ContactPanel key={contact.id} contact={contact} team={team} meId={user?.id ?? null} onUpdate={updateContact} onClose={() => setPanelOpen(false)} />
          </aside>
        )}
      </div>
    </div>
  );
}

export default function WhatsAppInboxPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <Suspense fallback={<Spinner />}>
        <Inbox />
      </Suspense>
    </DashboardGuard>
  );
}
