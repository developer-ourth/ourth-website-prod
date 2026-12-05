"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { marketingApi, type TrackedLink } from "@/lib/marketing-api";
import { useCallback, useEffect, useState } from "react";

// ── Shared bits ─────────────────────────────────────────────────────────────

type Notice = { ok: boolean; text: string } | null;
type Draft = { id?: number; name: string; channel: string; code: string; prefill_text: string; welcome_text: string; active: boolean };

const CHANNEL_LABELS: Record<string, string> = {
  instagram_bio: "Instagram bio",
  instagram_story: "Instagram story",
  instagram_post: "Instagram post",
  instagram_ad: "Instagram ad",
  influencer: "Influencer",
  packaging: "Packaging QR",
  website_popup: "Website pop-up",
  other: "Other",
};
const DEFAULT_CHANNELS = Object.keys(CHANNEL_LABELS);
const DEFAULT_MESSAGE = "Hi OURTH! I saw your Instagram and want to know more 🌿";
const WELCOME_MAX = 1000;
const CODE_PATTERN = /^[A-Za-z0-9]{3,16}$/;
// The backend appends " (ref CODE)" to the message; strip it so it isn't edited by hand
const REF_TAG = /\s*\(ref [A-Za-z0-9]+\)\s*$/;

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
const th = "whitespace-nowrap pb-3 pr-4 text-left text-sm font-medium text-dark-4 dark:text-dark-6";
const td = "py-3 pr-4 text-sm text-dark-4 dark:text-dark-6";

function errorText(e: unknown, fallback: string): string {
  const err = e as { status?: number; message?: string; body?: { errors?: Record<string, string[]> } } | null;
  const fieldErrors = err?.status === 422 && err.body?.errors ? Object.values(err.body.errors).flat() : [];
  return fieldErrors.length ? fieldErrors.join(" ") : err?.message || fallback;
}

const channelLabel = (c: string) => CHANNEL_LABELS[c] ?? c;
const conversion = (l: TrackedLink) => (l.clicks > 0 ? `${((l.customers / l.clicks) * 100).toFixed(1)}%` : "—");
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "");

/** Starts a browser download of `href` (a data: or blob: URL). */
function downloadFile(href: string, fileName: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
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

/** QR code of the short link, with PNG and SVG downloads. */
function QrModal({ link, onClose }: { link: TrackedLink; onClose: () => void }) {
  const [png, setPng] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [makingSvg, setMakingSvg] = useState(false);
  const fileBase = `ourth-${link.code.toLowerCase()}-qr`;

  useEffect(() => {
    let stale = false;
    setPng(null);
    setError("");
    import("qrcode")
      .then((QRCode) => QRCode.toDataURL(link.share_url, { width: 1024, margin: 2 }))
      .then((url) => {
        if (!stale) setPng(url);
      })
      .catch(() => {
        if (!stale) setError("Could not make the QR code.");
      });
    return () => {
      stale = true;
    };
  }, [link.share_url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const downloadSvg = async () => {
    setMakingSvg(true);
    setError("");
    try {
      const QRCode = await import("qrcode");
      const svg = await QRCode.toString(link.share_url, { type: "svg", margin: 2 });
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      downloadFile(url, `${fileBase}.svg`);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not make the SVG file.");
    } finally {
      setMakingSvg(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`QR code for ${link.name}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-dark"
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-stroke pb-3 dark:border-dark-3">
          <h3 className="truncate text-base font-bold text-dark dark:text-white">QR code · {link.name}</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-dark-4 hover:bg-gray-100 hover:text-dark dark:hover:bg-dark-2 dark:hover:text-white"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Always on white, so it scans in dark mode too */}
        <div className="mx-auto flex aspect-square w-full max-w-[16rem] items-center justify-center rounded-lg bg-white">
          {png ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={png} alt={`QR code for ${shortUrl(link.share_url)}`} className="h-full w-full" />
          ) : (
            !error && <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          )}
        </div>
        <p className="mt-2 text-center font-mono text-sm text-dark dark:text-white">{shortUrl(link.share_url)}</p>
        {!link.active && (
          <p className="mt-2 text-center text-xs font-medium text-yellow-dark-2 dark:text-yellow-300">
            ⚠ This link is switched off: scanning it opens the shop instead of WhatsApp.
          </p>
        )}

        {error && (
          <div className="mt-4">
            <NoticeBar notice={{ ok: false, text: error }} />
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button onClick={() => png && downloadFile(png, `${fileBase}.png`)} disabled={!png} className={btnPrimary}>
            Download PNG
          </button>
          <button onClick={downloadSvg} disabled={makingSvg} className={btnOutline}>
            {makingSvg ? "Making…" : "Download SVG"}
          </button>
        </div>
        <p className={`${hintCls} text-center`}>For packaging print, use the SVG.</p>
      </div>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function WhatsAppLinksPage() {
  return (
    <DashboardGuard requiredRole={["admin", "marketing"]}>
      <LinksView />
    </DashboardGuard>
  );
}

function LinksView() {
  const [links, setLinks] = useState<TrackedLink[]>([]);
  const [channels, setChannels] = useState<string[]>(DEFAULT_CHANNELS);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<TrackedLink | null>(null);
  const closeQr = useCallback(() => setQrLink(null), []);

  const load = useCallback(async () => {
    try {
      const res = await marketingApi.links();
      setLinks(res.data);
      if (res.channels?.length) setChannels(res.channels);
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not load links.") });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 2000);
    } catch {
      setNotice({ ok: false, text: "Couldn't copy automatically. Select the link and copy it by hand." });
    }
  };

  const toggleActive = async (l: TrackedLink) => {
    setBusyId(l.id);
    setNotice(null);
    try {
      const res = await marketingApi.saveLink(
        // Every field is sent back, or the server would clear the welcome message
        { name: l.name, channel: l.channel, code: l.code, prefill_text: l.prefill_text, welcome_text: l.welcome_text, active: !l.active },
        l.id,
      );
      setLinks((list) => list.map((x) => (x.id === l.id ? { ...x, ...res.data, leads: x.leads, customers: x.customers } : x)));
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not update the link.") });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (l: TrackedLink) => {
    if (!window.confirm(`Delete "${l.name}"? Its numbers are lost, and the short link will open the shop instead of WhatsApp.`)) return;
    setBusyId(l.id);
    setNotice(null);
    try {
      await marketingApi.deleteLink(l.id);
      setLinks((list) => list.filter((x) => x.id !== l.id));
      setNotice({ ok: true, text: `Deleted "${l.name}".` });
    } catch (e) {
      setNotice({ ok: false, text: errorText(e, "Could not delete the link.") });
    } finally {
      setBusyId(null);
    }
  };

  const startNew = () => {
    setNotice(null);
    setDraft({ name: "", channel: channels[0] ?? "instagram_bio", code: "", prefill_text: "", welcome_text: "", active: true });
  };

  const startEdit = (l: TrackedLink) => {
    setNotice(null);
    setDraft({
      id: l.id,
      name: l.name,
      channel: l.channel,
      code: l.code,
      prefill_text: l.prefill_text.replace(REF_TAG, ""),
      welcome_text: l.welcome_text ?? "",
      active: l.active,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-dark dark:text-white">🔗 WhatsApp Links for Instagram</h1>
          <p className="text-sm text-dark-4 dark:text-dark-6">
            Put a short link in your Instagram bio or stories, give one to an influencer, or print its QR code on your packaging. Tapping
            it opens a WhatsApp chat with us, and every click, and every lead and customer it brings, is counted here.
          </p>
        </div>
        {!draft && (
          <button onClick={startNew} className={btnPrimary}>
            + New link
          </button>
        )}
      </div>

      <NoticeBar notice={notice} />

      {draft && (
        <LinkForm
          initial={draft}
          channels={channels}
          onCancel={() => setDraft(null)}
          onSaved={(text) => {
            setDraft(null);
            setNotice({ ok: true, text });
            load();
          }}
        />
      )}

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      ) : (
        <div className={card}>
          <h2 className="mb-4 text-lg font-bold text-dark dark:text-white">Your links</h2>
          {links.length === 0 ? (
            <p className="py-6 text-center text-sm text-dark-4 dark:text-dark-6">
              No links yet. Click <strong>New link</strong> and make one for your Instagram bio to start.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-stroke dark:border-dark-3">
                    <th className={th}>Name</th>
                    <th className={th}>Where</th>
                    <th className={th}>Link</th>
                    <th className={`${th} text-right`}>Clicks</th>
                    <th className={`${th} text-right`}>Leads</th>
                    <th className={`${th} text-right`}>Customers</th>
                    <th className={`${th} text-right`}>Conversion</th>
                    <th className={th}>Active</th>
                    <th className={`${th} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {links.map((l) => (
                    <tr key={l.id} className="border-b border-stroke/50 align-top dark:border-dark-3/50">
                      <td className={`${td} font-semibold text-dark dark:text-white`}>
                        {l.name}
                        {l.welcome_text && (
                          <p className="mt-0.5 text-[11px] font-normal text-dark-5 dark:text-dark-6" title={l.welcome_text}>
                            + welcome message
                          </p>
                        )}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{channelLabel(l.channel)}</td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <span className="whitespace-nowrap font-mono text-sm text-dark dark:text-white">{shortUrl(l.share_url)}</span>
                          <button type="button" onClick={() => copy(l.share_url, `share-${l.id}`)} className={btnSmall}>
                            {copied === `share-${l.id}` ? "✓ Copied" : "Copy"}
                          </button>
                        </div>
                        {l.whatsapp_url && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="max-w-[14rem] truncate font-mono text-[11px] text-dark-5 dark:text-dark-6" title={l.whatsapp_url}>
                              {l.whatsapp_url}
                            </span>
                            <button
                              type="button"
                              onClick={() => copy(l.whatsapp_url!, `wa-${l.id}`)}
                              className="whitespace-nowrap text-[11px] font-semibold text-primary hover:underline dark:text-green-light"
                            >
                              {copied === `wa-${l.id}` ? "✓ Copied" : "Copy full link"}
                            </button>
                          </div>
                        )}
                      </td>
                      <td className={`${td} text-right`}>{l.clicks.toLocaleString("en-IN")}</td>
                      <td className={`${td} text-right`}>{l.leads.toLocaleString("en-IN")}</td>
                      <td className={`${td} text-right`}>{l.customers.toLocaleString("en-IN")}</td>
                      <td className={`${td} text-right font-semibold text-dark dark:text-white`}>{conversion(l)}</td>
                      <td className={td}>
                        <Toggle on={l.active} onChange={() => toggleActive(l)} disabled={busyId === l.id} label={`Turn ${l.name} on or off`} />
                      </td>
                      <td className={`${td} whitespace-nowrap text-right`}>
                        <div className="inline-flex gap-2">
                          <button onClick={() => setQrLink(l)} className={btnSmall} title="QR code for print and packaging">
                            QR
                          </button>
                          <button onClick={() => startEdit(l)} className={btnSmall}>
                            Edit
                          </button>
                          <button
                            onClick={() => remove(l)}
                            disabled={busyId === l.id}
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
          <p className="mt-4 text-xs text-dark-4 dark:text-dark-6">
            Conversion = customers ÷ clicks. Use the short link wherever you can. The full WhatsApp link (small, under it) is for places
            that don&apos;t accept our short link. Switched-off links open the shop instead of WhatsApp.
          </p>
        </div>
      )}

      {qrLink && <QrModal link={qrLink} onClose={closeQr} />}
    </div>
  );
}

// ── Form ────────────────────────────────────────────────────────────────────

function LinkForm({
  initial,
  channels,
  onCancel,
  onSaved,
}: {
  initial: Draft;
  channels: string[];
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const code = draft.code.trim();
  const codeChanged = !!initial.id && code.toUpperCase() !== initial.code.toUpperCase();
  const problem = !draft.name.trim()
    ? "Give the link a name."
    : code && !CODE_PATTERN.test(code)
      ? "The code must be 3 to 16 letters or digits, no spaces."
      : null;

  const save = async () => {
    if (problem) return;
    setSaving(true);
    setError("");
    try {
      await marketingApi.saveLink(
        {
          name: draft.name.trim(),
          channel: draft.channel,
          code: code || undefined,
          prefill_text: draft.prefill_text.trim() || undefined,
          welcome_text: draft.welcome_text.trim() || null,
          active: draft.active,
        },
        draft.id,
      );
      onSaved(draft.id ? "Link saved." : "Link created. Copy it from the list below.");
    } catch (e) {
      setError(errorText(e, "Could not save the link."));
      setSaving(false);
    }
  };

  return (
    <div className={card}>
      <div className="mb-5 flex items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-dark dark:text-white">{draft.id ? "Edit link" : "New link"}</h2>
        <button onClick={onCancel} className="text-2xl leading-none text-dark-4 hover:text-dark dark:text-dark-6 dark:hover:text-white" aria-label="Close">
          ×
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className={labelCls}>Name</label>
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. Instagram bio, or @influencer_name"
            className={inputCls}
          />
          <p className={hintCls}>Only you see this name.</p>
        </div>
        <div>
          <label className={labelCls}>Where you&apos;ll post it</label>
          <select value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value })} className={selectCls}>
            {channels.map((c) => (
              <option key={c} value={c}>
                {channelLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Custom code (optional)</label>
          <input
            value={draft.code}
            onChange={(e) => setDraft({ ...draft, code: e.target.value.replace(/\s/g, "") })}
            placeholder="e.g. igbio"
            maxLength={16}
            className={`${inputCls} font-mono`}
          />
          <p className={hintCls}>
            3–16 letters or digits. Your link becomes{" "}
            <span className="font-mono font-semibold text-dark dark:text-white">healingourth.com/wa/{(code || "…").toLowerCase()}</span>
            {!initial.id && !code && ". Leave empty and we'll pick one from the name."}
          </p>
          {codeChanged && (
            <p className="mt-1 text-xs font-medium text-yellow-dark-2 dark:text-yellow-300">
              ⚠ The old link stops opening WhatsApp wherever you already posted it.
            </p>
          )}
        </div>
        <label className="flex items-center gap-2 self-start text-sm text-dark dark:text-white md:mt-7">
          <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} className="h-4 w-4 accent-primary" />
          Active
        </label>
        <div className="md:col-span-2">
          <label className={labelCls}>Message they&apos;ll send us (optional)</label>
          <textarea
            rows={3}
            maxLength={370}
            value={draft.prefill_text}
            onChange={(e) => setDraft({ ...draft, prefill_text: e.target.value })}
            placeholder={DEFAULT_MESSAGE}
            className={inputCls}
          />
          <p className={hintCls}>
            This text is already typed in WhatsApp when they tap the link. A short tag like{" "}
            <span className="font-mono">(ref {(code || "CODE").toUpperCase()})</span> is added at the end automatically; it&apos;s how we
            know which link they came from, so it must stay in the message.
          </p>
        </div>
        <div className="md:col-span-2">
          <label className={labelCls}>Welcome message (optional)</label>
          <textarea
            rows={3}
            maxLength={WELCOME_MAX}
            value={draft.welcome_text}
            onChange={(e) => setDraft({ ...draft, welcome_text: e.target.value })}
            placeholder="Thanks for scanning! Use GREEN10 for 10% off 🌿"
            className={inputCls}
          />
          <p className={hintCls}>
            Sent on their first message through this link, e.g. &lsquo;Thanks for scanning! Use GREEN10 for 10% off&rsquo;.{" "}
            <span className="font-mono">{"{first_name}"}</span> works.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4">
          <NoticeBar notice={{ ok: false, text: error }} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-stroke pt-5 dark:border-dark-3">
        <button onClick={save} disabled={saving || !!problem} className={btnPrimary}>
          {saving ? "Saving…" : "Save link"}
        </button>
        <button onClick={onCancel} className={btnOutline}>
          Cancel
        </button>
        {problem && <span className="text-sm text-dark-4 dark:text-dark-6">{problem}</span>}
      </div>
    </div>
  );
}
