"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, SOURCE_LABELS, type Sequence, type SequenceStep, type Template } from "@/lib/marketing-api";
import { useCallback, useEffect, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;

type StepDraft = { delay: string; key: string; body_params: string[]; header_media_url: string; link_url: string };
type Draft = { id?: number; name: string; trigger_source: string; active: boolean; steps: StepDraft[] };

const MAX_STEPS = 10;
const MAX_DELAY_HOURS = 720;
const URL_PATTERN = /^https?:\/\/\S+\.\S+$/i;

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
  "rounded-md border border-stroke px-2.5 py-1 text-xs font-semibold text-dark transition hover:bg-gray-2 disabled:opacity-40 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2";
const chipCls =
  "rounded-full border border-stroke px-2.5 py-1 text-xs font-medium text-dark-4 transition hover:border-primary hover:text-primary dark:border-dark-3 dark:text-dark-6 dark:hover:text-white";
const th = "whitespace-nowrap pb-3 pr-4 text-left text-sm font-medium text-dark-4 dark:text-dark-6";
const td = "py-3 pr-4 text-sm text-dark-4 dark:text-dark-6";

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
const triggerLabel = (source: string) => SOURCE_LABELS[source] ?? source;

/** "Day 0 · 2h", "Day 2", … for a step sent `hours` after the contact joined. */
function dayLabel(hours: number): string {
  if (hours === 0) return "Day 0 · right away";
  const days = Math.floor(hours / 24);
  const rest = Math.round((hours % 24) * 10) / 10;
  return rest ? `Day ${days} · ${rest}h` : `Day ${days}`;
}

const emptyStep = (delay = "24"): StepDraft => ({ delay, key: "", body_params: [], header_media_url: "", link_url: "" });

const toDraft = (s: Sequence): Draft => ({
  id: s.id,
  name: s.name,
  trigger_source: s.trigger_source,
  active: s.active,
  steps: s.steps.map((step) => ({
    delay: String(step.delay_hours),
    key: templateKey({ name: step.template_name, language: step.template_language }),
    body_params: step.body_params ?? [],
    header_media_url: step.header_media_url ?? "",
    link_url: step.link_url ?? "",
  })),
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

/** Template text with {{1}}, {{2}}… highlighted. */
function TemplateText({ text }: { text: string }) {
  const parts = text.split(/(\{\{\d+\}\})/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-dark dark:text-white">
      {parts.map((part, i) =>
        // split() with a capture group puts the placeholders at odd indexes
        i % 2 === 0 ? (
          <span key={i}>{part}</span>
        ) : (
          <mark key={i} className="rounded bg-yellow-light-4 px-0.5 font-semibold text-yellow-dark-2">
            {part}
          </mark>
        ),
      )}
    </p>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function WhatsAppSequencesPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <SequencesView />
    </DashboardGuard>
  );
}

function SequencesView() {
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [triggers, setTriggers] = useState<string[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await marketingApi.sequences();
      setSequences(res.data);
      setTriggers(res.triggers);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load follow-ups.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    marketingApi
      .templates()
      .then((res) => setTemplates(res.data))
      .catch((e) => setNotice({ ok: false, text: errorText(e, "Could not load message templates.") }));
  }, [load]);

  const startNew = () => {
    setNotice(null);
    setDraft({ name: "", trigger_source: triggers[0] ?? "any", active: true, steps: [emptyStep("0")] });
  };

  const startExample = () => {
    setNotice(null);
    setDraft({
      name: "Lead form follow-up",
      trigger_source: triggers.length === 0 || triggers.includes("meta_lead_ad") ? "meta_lead_ad" : triggers[0],
      active: true,
      steps: ["0", "48", "72"].map(emptyStep),
    });
  };

  const toggleActive = async (s: Sequence) => {
    setBusyId(s.id);
    setNotice(null);
    try {
      await marketingApi.saveSequence({ name: s.name, trigger_source: s.trigger_source, active: !s.active, steps: s.steps }, s.id);
      setSequences((list) => list.map((x) => (x.id === s.id ? { ...x, active: !s.active } : x)));
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not update the follow-up.") });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (s: Sequence) => {
    if (!window.confirm(`Delete the follow-up "${s.name}"? This can't be undone.`)) return;
    setBusyId(s.id);
    setNotice(null);
    try {
      await marketingApi.deleteSequence(s.id);
      setSequences((list) => list.filter((x) => x.id !== s.id));
      setNotice({ ok: true, text: `Deleted "${s.name}".` });
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not delete the follow-up.") });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-dark dark:text-white">⏱️ Automatic Follow-ups</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">
            New contacts who come from the source you choose automatically get these WhatsApp messages after the delays you set. It stops
            by itself as soon as they reply, buy something or unsubscribe.
          </p>
        </div>
        {!draft && (
          <div className="flex flex-wrap gap-2">
            <button onClick={startExample} className={btnOutline}>
              ✨ Start from example
            </button>
            <button onClick={startNew} className={btnPrimary}>
              + New follow-up
            </button>
          </div>
        )}
      </div>

      <NoticeBar notice={notice} />

      {draft ? (
        <SequenceEditor
          initial={draft}
          triggers={triggers}
          templates={templates}
          onCancel={() => setDraft(null)}
          onSaved={(text) => {
            setDraft(null);
            setNotice({ ok: true, text });
            load();
          }}
        />
      ) : loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <div className={card}>
          <h2 className="mb-4 text-lg font-bold text-dark dark:text-white">Your follow-ups</h2>
          {sequences.length === 0 ? (
            <p className="py-6 text-center text-sm text-dark-4 dark:text-dark-6">
              No follow-ups yet. Try <strong>Start from example</strong>: it sets up three messages for people who fill in your lead form ad.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-stroke dark:border-dark-3">
                    <th className={th}>Name</th>
                    <th className={th}>Starts for</th>
                    <th className={`${th} text-right`}>Messages</th>
                    <th className={th}>Active</th>
                    <th className={th}>People</th>
                    <th className={`${th} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sequences.map((s) => {
                    const count = (status: string) => s.enrollments?.[status] ?? 0;
                    return (
                      <tr key={s.id} className="border-b border-stroke/50 dark:border-dark-3/50">
                        <td className={`${td} font-semibold text-dark dark:text-white`}>{s.name}</td>
                        <td className={td}>{triggerLabel(s.trigger_source)}</td>
                        <td className={`${td} text-right`}>{s.steps.length}</td>
                        <td className={td}>
                          <Toggle on={s.active} onChange={() => toggleActive(s)} disabled={busyId === s.id} label={`Turn ${s.name} on or off`} />
                        </td>
                        <td className={`${td} whitespace-nowrap text-xs`}>
                          <span className="font-semibold text-dark dark:text-white">{count("active")}</span> in progress ·{" "}
                          {count("completed")} finished · {count("stopped")} stopped
                        </td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          <div className="inline-flex gap-2">
                            <button onClick={() => setDraft(toDraft(s))} className={btnSmall}>
                              Edit
                            </button>
                            <button
                              onClick={() => remove(s)}
                              disabled={busyId === s.id}
                              className="rounded-md border border-red px-2.5 py-1 text-xs font-semibold text-red transition hover:bg-red/10 disabled:opacity-40"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 text-xs text-dark-4 dark:text-dark-6">
            &ldquo;Stopped&rdquo; means the person replied, bought or unsubscribed before the last message, which is usually good news.
          </p>
        </div>
      )}
    </div>
  );
}

// ── Editor ──────────────────────────────────────────────────────────────────

function SequenceEditor({
  initial,
  triggers,
  templates,
  onCancel,
  onSaved,
}: {
  initial: Draft;
  triggers: string[];
  templates: Template[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const findTemplate = (key: string) => templates.find((t) => templateKey(t) === key);
  const approved = templates.filter((t) => t.status === "APPROVED");
  const triggerOptions = triggers.includes(draft.trigger_source) || !draft.trigger_source ? triggers : [draft.trigger_source, ...triggers];

  const updateStep = (index: number, patch: Partial<StepDraft>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));

  const moveStep = (index: number, by: -1 | 1) =>
    setDraft((d) => {
      const steps = [...d.steps];
      [steps[index], steps[index + by]] = [steps[index + by], steps[index]];
      return { ...d, steps };
    });

  const chooseTemplate = (index: number, key: string) =>
    updateStep(index, { key, body_params: Array.from({ length: findTemplate(key)?.param_count ?? 0 }, () => "") });

  // Running total of hours since joining, for the "Day 2" labels
  let elapsed = 0;
  const timeline = draft.steps.map((s) => (elapsed += Math.max(0, Number(s.delay) || 0)));

  const problem = (() => {
    if (!draft.name.trim()) return "Give the follow-up a name.";
    if (!draft.trigger_source) return "Choose who it starts for.";
    if (draft.steps.length === 0) return "Add at least one message.";
    for (const [i, s] of draft.steps.entries()) {
      const n = i + 1;
      const delay = Number(s.delay);
      if (s.delay.trim() === "" || Number.isNaN(delay) || delay < 0 || delay > MAX_DELAY_HOURS)
        return `Message ${n}: the wait must be between 0 and ${MAX_DELAY_HOURS} hours.`;
      const t = findTemplate(s.key);
      if (!t || t.status !== "APPROVED") return `Message ${n}: pick an approved template.`;
      if (Array.from({ length: t.param_count }, (_, j) => s.body_params[j] ?? "").some((p) => !p.trim()))
        return `Message ${n}: fill in every template value.`;
      if (t.header_format === "IMAGE" && !s.header_media_url.trim()) return `Message ${n}: add the header image link.`;
      if (t.has_tracked_button && !s.link_url.trim()) return `Message ${n}: add the page the button opens.`;
      if (t.has_tracked_button && !URL_PATTERN.test(s.link_url.trim()))
        return `Message ${n}: the button link must be a full web address starting with https://`;
    }
    return null;
  })();

  const save = async () => {
    if (problem) return;
    const steps: SequenceStep[] = draft.steps.map((s) => {
      const t = findTemplate(s.key)!;
      return {
        delay_hours: Number(s.delay),
        template_name: t.name,
        template_language: t.language,
        body_params: Array.from({ length: t.param_count }, (_, j) => (s.body_params[j] ?? "").trim()),
        header_media_url: t.header_format === "IMAGE" ? s.header_media_url.trim() : null,
        link_url: t.has_tracked_button ? s.link_url.trim() : null,
      };
    });

    setSaving(true);
    setError("");
    try {
      await marketingApi.saveSequence({ name: draft.name.trim(), trigger_source: draft.trigger_source, active: draft.active, steps }, draft.id);
      onSaved(draft.id ? "Follow-up saved." : "Follow-up created.");
    } catch (e) {
      setError(errorText(e, "Could not save the follow-up."));
      setSaving(false);
    }
  };

  return (
    <div className={card}>
      <div className="mb-5 flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-dark dark:text-white">{draft.id ? "Edit follow-up" : "New follow-up"}</h2>
        <button onClick={onCancel} className="text-2xl leading-none text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white" aria-label="Close">
          ×
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className={labelCls}>Name</label>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Lead form follow-up" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Starts for new contacts from</label>
          <select value={draft.trigger_source} onChange={(e) => setDraft({ ...draft, trigger_source: e.target.value })} className={selectCls}>
            {triggerOptions.map((t) => (
              <option key={t} value={t}>
                {triggerLabel(t)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm text-dark dark:text-white">
        <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="h-4 w-4 accent-primary" />
        Active (new contacts start getting these messages)
      </label>

      {templates.length > 0 && approved.length === 0 && (
        <p className="mt-4 rounded-lg bg-yellow-light-4 p-3 text-sm text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
          None of your WhatsApp templates is approved yet. Get one approved in WhatsApp Manager, then click Sync templates on the Campaigns page.
        </p>
      )}
      {templates.length === 0 && (
        <p className="mt-4 rounded-lg bg-yellow-light-4 p-3 text-sm text-yellow-dark-2 dark:bg-yellow-900/20 dark:text-yellow-300">
          No WhatsApp templates yet. Create and get templates approved in WhatsApp Manager, then click Sync templates on the Campaigns page.
        </p>
      )}

      <h3 className="mb-3 mt-6 text-base font-bold text-dark dark:text-white">Messages</h3>
      <ol className="space-y-4">
        {draft.steps.map((step, i) => {
          const t = findTemplate(step.key);
          const known = !step.key || !!t;
          return (
            <li key={i} className="rounded-lg border border-stroke p-4 dark:border-dark-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-dark dark:text-white">
                  Message {i + 1} <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary dark:bg-green/20 dark:text-green-light">{dayLabel(timeline[i])}</span>
                </p>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => moveStep(i, -1)} disabled={i === 0} className={btnSmall} aria-label="Move up">
                    ↑
                  </button>
                  <button type="button" onClick={() => moveStep(i, 1)} disabled={i === draft.steps.length - 1} className={btnSmall} aria-label="Move down">
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) })}
                    disabled={draft.steps.length === 1}
                    className={btnSmall}
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                <div>
                  <label className={labelCls}>Send after</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={MAX_DELAY_HOURS}
                      value={step.delay}
                      onChange={(e) => updateStep(i, { delay: e.target.value })}
                      className={`${inputCls} w-24`}
                    />
                    <span className="text-sm text-dark-4 dark:text-dark-6">hours</span>
                  </div>
                  <p className={hintCls}>{i === 0 ? "Counted from when they become a contact. 0 = right away." : "Counted from the previous message."}</p>
                </div>
                <div>
                  <label className={labelCls}>WhatsApp template</label>
                  <select value={step.key} onChange={(e) => chooseTemplate(i, e.target.value)} className={selectCls}>
                    <option value="">Choose a template…</option>
                    {!known && <option value={step.key}>{splitKey(step.key).name} (not in your synced templates)</option>}
                    {templates.map((tpl) => (
                      <option key={templateKey(tpl)} value={templateKey(tpl)} disabled={tpl.status !== "APPROVED"}>
                        {tpl.name} ({tpl.language}){tpl.status === "APPROVED" ? "" : ` — ${tpl.status ?? "not approved"}`}
                      </option>
                    ))}
                  </select>
                  {t && (
                    <div className="mt-2 rounded-lg bg-gray-1 p-3 dark:bg-dark-2">
                      <TemplateText text={t.body} />
                    </div>
                  )}
                </div>
              </div>

              {t && t.param_count > 0 && (
                <div className="mt-4 space-y-3">
                  {Array.from({ length: t.param_count }, (_, j) => {
                    const value = step.body_params[j] ?? "";
                    const setParam = (v: string) => {
                      const params = Array.from({ length: t.param_count }, (_, k) => step.body_params[k] ?? "");
                      params[j] = v;
                      updateStep(i, { body_params: params });
                    };
                    return (
                      <div key={j}>
                        <label className={labelCls}>Value for {`{{${j + 1}}}`}</label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input value={value} onChange={(e) => setParam(e.target.value)} className={`${inputCls} min-w-[12rem] flex-1`} />
                          <button type="button" onClick={() => setParam(value + "{first_name}")} className={chipCls} title="Insert the person's first name">
                            + {"{first_name}"}
                          </button>
                          <button type="button" onClick={() => setParam(value + "{name}")} className={chipCls} title="Insert the person's full name">
                            + {"{name}"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {t?.header_format === "IMAGE" && (
                <div className="mt-4">
                  <label className={labelCls}>Header image link</label>
                  <input
                    value={step.header_media_url}
                    onChange={(e) => updateStep(i, { header_media_url: e.target.value })}
                    placeholder="https://…/image.jpg"
                    className={inputCls}
                  />
                  <p className={hintCls}>This template starts with a picture. Paste a public link to a JPG or PNG.</p>
                </div>
              )}

              {t?.has_tracked_button && (
                <div className="mt-4">
                  <label className={labelCls}>Button link</label>
                  <input
                    type="url"
                    value={step.link_url}
                    onChange={(e) => updateStep(i, { link_url: e.target.value })}
                    placeholder="https://www.healingourth.com/products/…"
                    className={inputCls}
                  />
                  <p className={hintCls}>
                    The page the template&apos;s button opens, e.g. a product page. Each person gets their own tracked link to it, so you can
                    see who clicked.
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={() => setDraft({ ...draft, steps: [...draft.steps, emptyStep()] })}
        disabled={draft.steps.length >= MAX_STEPS}
        className={`${btnOutline} mt-4`}
      >
        + Add message
      </button>
      {draft.steps.length >= MAX_STEPS && <p className={hintCls}>Up to {MAX_STEPS} messages per follow-up.</p>}

      {error && (
        <div className="mt-4">
          <NoticeBar notice={{ ok: false, text: error }} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stroke pt-5 dark:border-dark-3">
        <button onClick={save} disabled={saving || !!problem} className={btnPrimary}>
          {saving ? "Saving…" : "Save follow-up"}
        </button>
        <button onClick={onCancel} className={btnOutline}>
          Cancel
        </button>
        {problem && <span className="text-sm text-dark-4 dark:text-dark-6">{problem}</span>}
      </div>
    </div>
  );
}
