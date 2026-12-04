"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, type AutoReply } from "@/lib/marketing-api";
import { useCallback, useEffect, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;
type RuleChannel = AutoReply["channel"];
type Action = AutoReply["action"];
type Draft = {
  id?: number;
  channel: RuleChannel;
  keywords: string;
  reply_text: string;
  action: Action;
  public_reply: string;
  add_tag: string;
  priority: string;
  active: boolean;
};

const TABS: { id: RuleChannel; label: string; icon: string }[] = [
  { id: "whatsapp", label: "WhatsApp", icon: "💬" },
  { id: "instagram_dm", label: "Instagram DMs", icon: "📩" },
  { id: "instagram_comment", label: "Instagram comments", icon: "🗨️" },
];

// Which actions the backend actually performs on each channel. On Instagram every
// reply already carries the WhatsApp button, and comments can't be handed off.
const ACTIONS: Record<Action, { label: string; help: string; channels: RuleChannel[] }> = {
  text: { label: "Reply with this text", help: "Sends your reply and nothing else.", channels: ["whatsapp", "instagram_dm", "instagram_comment"] },
  menu: {
    label: "Reply + show the menu buttons",
    help: "Sends your reply with the Shop products / Bulk order / Talk to us buttons.",
    channels: ["whatsapp"],
  },
  catalog: {
    label: "Reply + send the product list",
    help: "Sends your reply, then the product list so they can browse and order inside WhatsApp.",
    channels: ["whatsapp"],
  },
  handoff: {
    label: "Reply + flag for a team member",
    help: "Sends your reply and marks the chat “needs a person” in the inbox. The bot then stays quiet in that chat.",
    channels: ["whatsapp", "instagram_dm"],
  },
  wa_link: {
    label: "Reply with WhatsApp link",
    help: "Sends your reply with a “Chat on WhatsApp” button, so the conversation moves to WhatsApp.",
    channels: ["instagram_dm", "instagram_comment"],
  },
};
const actionsFor = (channel: RuleChannel) => (Object.keys(ACTIONS) as Action[]).filter((a) => ACTIONS[a].channels.includes(channel));

const EXAMPLES: Record<RuleChannel, Omit<Draft, "channel" | "active" | "priority" | "add_tag">> = {
  whatsapp: { keywords: "price, rate, cost", reply_text: "Here are our products and prices 🌿", action: "catalog", public_reply: "" },
  instagram_dm: {
    keywords: "price, order, bulk",
    reply_text: "Hi {first_name}! 🌿 Tap below to chat with us on WhatsApp for prices and orders.",
    action: "wa_link",
    public_reply: "",
  },
  instagram_comment: {
    keywords: "price, details, link, info",
    reply_text: "Hi {first_name}! Sending you prices and details 🌿",
    action: "wa_link",
    public_reply: "Sent you a DM! 📩",
  },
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
const btnSmall =
  "whitespace-nowrap rounded-md border border-stroke px-2.5 py-1 text-xs font-semibold text-dark transition hover:bg-gray-2 disabled:opacity-40 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2";
const chipCls =
  "rounded-full border border-stroke px-2.5 py-1 text-xs font-medium text-dark-4 transition hover:border-primary hover:text-primary dark:border-dark-3 dark:text-dark-6 dark:hover:text-white";
const th = "whitespace-nowrap pb-3 pr-4 text-left text-sm font-medium text-dark-4 dark:text-dark-6";
const td = "py-3 pr-4 text-sm text-dark-4 dark:text-dark-6";

function errorText(e: unknown, fallback: string): string {
  const err = e as { status?: number; message?: string; body?: { errors?: Record<string, string[]> } } | null;
  const fieldErrors = err?.status === 422 && err.body?.errors ? Object.values(err.body.errors).flat() : [];
  return fieldErrors.length ? fieldErrors.join(" ") : err?.message || fallback;
}

const toBody = (d: Draft): Omit<AutoReply, "id" | "hits"> => ({
  channel: d.channel,
  keywords: d.keywords
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean),
  reply_text: d.reply_text.trim(),
  action: d.action,
  public_reply: d.channel === "instagram_comment" && d.public_reply.trim() ? d.public_reply.trim() : null,
  add_tag: d.add_tag.trim() || null,
  priority: parseInt(d.priority, 10) || 100,
  active: d.active,
});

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

// ── Page ────────────────────────────────────────────────────────────────────

export default function WhatsAppAutomationPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <AutomationView />
    </DashboardGuard>
  );
}

function AutomationView() {
  const [rules, setRules] = useState<AutoReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [tab, setTab] = useState<RuleChannel>("whatsapp");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await marketingApi.autoReplies();
      setRules(res.data);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load auto-replies.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tabRules = rules.filter((r) => r.channel === tab).sort((a, b) => a.priority - b.priority || a.id - b.id);

  const switchTab = (id: RuleChannel) => {
    setTab(id);
    setDraft(null);
    setNotice(null);
  };

  const startNew = () => {
    setNotice(null);
    setDraft({
      channel: tab,
      keywords: "",
      reply_text: "",
      action: tab === "whatsapp" ? "text" : "wa_link",
      public_reply: "",
      add_tag: "",
      priority: "100",
      active: true,
    });
  };

  const startExample = () => {
    setNotice(null);
    setDraft({ ...EXAMPLES[tab], channel: tab, add_tag: "", priority: "100", active: true });
  };

  const startEdit = (r: AutoReply) => {
    setNotice(null);
    setDraft({
      id: r.id,
      channel: r.channel,
      keywords: r.keywords.join(", "),
      reply_text: r.reply_text,
      action: r.action,
      public_reply: r.public_reply ?? "",
      add_tag: r.add_tag ?? "",
      priority: String(r.priority),
      active: r.active,
    });
  };

  const toggleActive = async (r: AutoReply) => {
    setBusyId(r.id);
    setNotice(null);
    try {
      const { channel, keywords, reply_text, action, public_reply, add_tag, priority } = r;
      await marketingApi.saveAutoReply({ channel, keywords, reply_text, action, public_reply, add_tag, priority, active: !r.active }, r.id);
      setRules((list) => list.map((x) => (x.id === r.id ? { ...x, active: !r.active } : x)));
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not update the rule.") });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (r: AutoReply) => {
    if (!window.confirm(`Delete the rule for "${r.keywords.join(", ")}"? This can't be undone.`)) return;
    setBusyId(r.id);
    setNotice(null);
    try {
      await marketingApi.deleteAutoReply(r.id);
      setRules((list) => list.filter((x) => x.id !== r.id));
      setNotice({ ok: true, text: "Rule deleted." });
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not delete the rule.") });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="max-w-3xl">
        <h1 className="text-2xl font-bold text-dark dark:text-white">🤖 Auto-replies</h1>
        <p className="text-sm text-dark-4 dark:text-dark-6">
          Answer common questions instantly, day or night. When a message contains one of your keywords, the matching rule replies for
          you.
        </p>
      </div>

      <div className="rounded-[10px] border border-blue-200 bg-blue-50 p-5 dark:border-blue-800 dark:bg-blue-900/10">
        <p className="font-semibold text-blue-700 dark:text-blue-400">💡 What already happens without any rules</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-blue-700 dark:text-blue-300">
          <li>
            <strong>WhatsApp:</strong> anyone who starts a new chat automatically gets a welcome message with three buttons: Shop products,
            Bulk order and Talk to us.
          </li>
          <li>
            <strong>Instagram DMs:</strong> the first message someone sends gets a friendly reply with a &ldquo;Chat on WhatsApp&rdquo; button.
          </li>
          <li>
            <strong>Instagram comments:</strong> nothing is sent unless a rule below matches. Example: someone comments &ldquo;price&rdquo;
            and gets a private DM with the WhatsApp link, plus an optional public reply under the post.
          </li>
        </ul>
        <p className="mt-2 text-sm text-blue-700 dark:text-blue-300">
          The rules below add keyword answers on top. The bot stays quiet in chats a team member is handling, and only runs while it is
          switched on in Settings.
        </p>
      </div>

      <NoticeBar notice={notice} />

      <div className={card}>
        <div className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-stroke dark:border-dark-3">
          {TABS.map((t) => {
            const count = rules.filter((r) => r.channel === t.id).length;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => switchTab(t.id)}
                className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-3 text-sm font-semibold transition ${
                  active
                    ? "border-primary text-primary dark:border-green-light dark:text-green-light"
                    : "border-transparent text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white"
                }`}
              >
                <span>{t.icon}</span>
                {t.label}
                <span className="rounded-full bg-gray-2 px-1.5 text-xs text-dark-4 dark:bg-dark-2 dark:text-dark-6">{count}</span>
              </button>
            );
          })}
        </div>

        {tab !== "whatsapp" && (
          <p className="mb-4 rounded-lg bg-yellow-light-4 p-3 text-xs text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
            Instagram replies only go out once Meta has approved our app for Instagram messages and comments (see the checklist in
            Settings). Until then you can set rules up here, but nothing is sent.
          </p>
        )}

        {draft ? (
          <RuleForm
            initial={draft}
            onCancel={() => setDraft(null)}
            onSaved={(text) => {
              setDraft(null);
              setNotice({ ok: true, text });
              load();
            }}
          />
        ) : (
          <div className="mb-5 flex flex-wrap gap-2">
            <button onClick={startNew} className={btnPrimary}>
              + New rule
            </button>
            <button onClick={startExample} className={btnOutline}>
              ✨ Start from example
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : tabRules.length === 0 ? (
          <p className="py-6 text-center text-sm text-dark-4 dark:text-dark-6">
            No rules here yet. <strong>Start from example</strong> sets up a common one in a click.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-stroke dark:border-dark-3">
                  <th className={th}>Keywords</th>
                  <th className={th}>Reply</th>
                  <th className={th}>Then</th>
                  <th className={th}>Tag</th>
                  <th className={`${th} text-right`}>Order</th>
                  <th className={`${th} text-right`}>Used</th>
                  <th className={th}>Active</th>
                  <th className={`${th} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tabRules.map((r) => (
                  <tr key={r.id} className="border-b border-stroke/50 align-top dark:border-dark-3/50">
                    <td className={`${td} min-w-[10rem]`}>
                      <div className="flex flex-wrap gap-1">
                        {r.keywords.map((k) => (
                          <span key={k} className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary dark:bg-green/20 dark:text-green-light">
                            {k}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className={`${td} min-w-[14rem] max-w-sm`}>
                      <p className="line-clamp-3 whitespace-pre-wrap text-dark dark:text-white">{r.reply_text}</p>
                      {r.public_reply && <p className="mt-1 text-xs italic">Public: {r.public_reply}</p>}
                    </td>
                    <td className={`${td} min-w-[9rem] text-xs`}>{ACTIONS[r.action]?.label ?? r.action}</td>
                    <td className={`${td} text-xs`}>{r.add_tag || "—"}</td>
                    <td className={`${td} text-right`}>{r.priority}</td>
                    <td className={`${td} text-right`}>{r.hits.toLocaleString("en-IN")}</td>
                    <td className={td}>
                      <Toggle on={r.active} onChange={() => toggleActive(r)} disabled={busyId === r.id} label="Turn this rule on or off" />
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <div className="inline-flex gap-2">
                        <button onClick={() => startEdit(r)} className={btnSmall}>
                          Edit
                        </button>
                        <button
                          onClick={() => remove(r)}
                          disabled={busyId === r.id}
                          className="rounded-md border border-red px-2.5 py-1 text-xs font-semibold text-red transition hover:bg-red/10 disabled:opacity-40"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tabRules.length > 1 && (
          <p className="mt-3 text-xs text-dark-4 dark:text-dark-6">When a message matches more than one rule, the one with the lowest order number wins.</p>
        )}
      </div>
    </div>
  );
}

// ── Form ────────────────────────────────────────────────────────────────────

function RuleForm({ initial, onCancel, onSaved }: { initial: Draft; onCancel: () => void; onSaved: (message: string) => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const allowed = actionsFor(draft.channel);
  // A rule saved with an action this channel doesn't use still shows up, so it can be changed
  const options = allowed.includes(draft.action) ? allowed : [draft.action, ...allowed];
  const isComment = draft.channel === "instagram_comment";
  const priority = parseInt(draft.priority, 10);

  const problem =
    toBody(draft).keywords.length === 0
      ? "Add at least one keyword."
      : !draft.reply_text.trim()
        ? "Write the reply."
        : draft.priority.trim() && (Number.isNaN(priority) || priority < 1 || priority > 1000)
          ? "Order must be a number from 1 to 1000."
          : null;

  const save = async () => {
    if (problem) return;
    setSaving(true);
    setError("");
    try {
      await marketingApi.saveAutoReply(toBody(draft), draft.id);
      onSaved(draft.id ? "Rule saved." : "Rule created.");
    } catch (e) {
      setError(errorText(e, "Could not save the rule."));
      setSaving(false);
    }
  };

  const insert = (token: string) => setDraft((d) => ({ ...d, reply_text: d.reply_text + token }));
  const channelLabel = TABS.find((t) => t.id === draft.channel)?.label ?? draft.channel;

  return (
    <div className="mb-6 rounded-lg border border-stroke p-4 dark:border-dark-3 sm:p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="text-base font-bold text-dark dark:text-white">
          {draft.id ? "Edit rule" : "New rule"} <span className="font-normal text-dark-4 dark:text-dark-6">· {channelLabel}</span>
        </h2>
        <button onClick={onCancel} className="text-2xl leading-none text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white" aria-label="Close">
          ×
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className={labelCls}>Keywords</label>
          <input
            value={draft.keywords}
            onChange={(e) => setDraft({ ...draft, keywords: e.target.value })}
            placeholder="e.g. price, rate, cost"
            className={inputCls}
          />
          <p className={hintCls}>Comma separated. The rule replies when the message contains any of these words (capital letters don&apos;t matter).</p>
        </div>

        <div className="md:col-span-2">
          <label className={labelCls}>{isComment ? "Private reply (sent as a DM)" : "Reply"}</label>
          <textarea
            rows={3}
            maxLength={1000}
            value={draft.reply_text}
            onChange={(e) => setDraft({ ...draft, reply_text: e.target.value })}
            className={inputCls}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => insert("{first_name}")} className={chipCls} title="Insert the person's first name">
              + {"{first_name}"}
            </button>
            <button type="button" onClick={() => insert("{name}")} className={chipCls} title="Insert the person's full name">
              + {"{name}"}
            </button>
            <span className="text-xs text-dark-4 dark:text-dark-6">are replaced with the person&apos;s name.</span>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className={labelCls}>What to send</label>
          <select value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value as Action })} className={selectCls}>
            {options.map((a) => (
              <option key={a} value={a}>
                {ACTIONS[a].label}
              </option>
            ))}
          </select>
          <p className={hintCls}>{ACTIONS[draft.action]?.help}</p>
        </div>

        {isComment && (
          <div className="md:col-span-2">
            <label className={labelCls}>Public reply under the post (optional)</label>
            <textarea
              rows={2}
              maxLength={300}
              value={draft.public_reply}
              onChange={(e) => setDraft({ ...draft, public_reply: e.target.value })}
              placeholder="e.g. Sent you a DM! 📩"
              className={inputCls}
            />
            <p className={hintCls}>Everyone can see this. Keep it short. Leave empty to reply privately only.</p>
          </div>
        )}

        <div>
          <label className={labelCls}>Add a tag (optional)</label>
          <input
            value={draft.add_tag}
            onChange={(e) => setDraft({ ...draft, add_tag: e.target.value })}
            maxLength={40}
            placeholder="e.g. asked-price"
            className={inputCls}
          />
          <p className={hintCls}>Tags the person so you can find them or send them a campaign later.</p>
        </div>
        <div>
          <label className={labelCls}>Order</label>
          <input
            type="number"
            min={1}
            max={1000}
            value={draft.priority}
            onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
            placeholder="100"
            className={inputCls}
          />
          <p className={hintCls}>Lower numbers are checked first. Leave 100 unless two rules share a keyword.</p>
        </div>

        <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
          <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="h-4 w-4 accent-primary" />
          Active
        </label>
      </div>

      {error && (
        <div className="mt-4">
          <NoticeBar notice={{ ok: false, text: error }} />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={saving || !!problem} className={btnPrimary}>
          {saving ? "Saving…" : "Save rule"}
        </button>
        <button onClick={onCancel} className={btnOutline}>
          Cancel
        </button>
        {problem && <span className="text-sm text-dark-4 dark:text-dark-6">{problem}</span>}
      </div>
    </div>
  );
}
