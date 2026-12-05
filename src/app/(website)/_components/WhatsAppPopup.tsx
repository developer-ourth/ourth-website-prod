"use client";

import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { getWebsiteSettingsApi } from "@/lib/api";

// Small "Chat on WhatsApp" card for the public site. Driven by the
// website_whatsapp_popup_* settings; the button goes through /wa/<code> so the
// click is counted and the lead is attributed to the link.

const DISMISSED_AT_KEY = "ourth_wa_popup_dismissed_at";
const CLICKED_AT_KEY = "ourth_wa_popup_clicked_at";
const DAY_MS = 24 * 60 * 60 * 1000;
const DISMISS_SNOOZE_MS = 7 * DAY_MS;
const CLICK_SNOOZE_MS = 30 * DAY_MS;
const DEFAULT_DELAY_SECONDS = 15;

const DEFAULT_TITLE = "Questions? Chat with us";
const DEFAULT_TEXT = "Ask about sizes, bulk pricing or your order. Message the OURTH team on WhatsApp.";

// Never shown on these sections (or anything under them).
const EXCLUDED_PATHS = [
  "/dashboards",
  "/auth",
  "/login",
  "/register",
  "/client",
  "/complete-profile",
  "/forgot-password",
  "/reset-password",
  "/wa",
  "/r",
  "/cart",
];

function isExcludedPath(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/$/, "");
  return EXCLUDED_PATHS.some((path) => normalized === path || normalized.startsWith(`${path}/`));
}

function readTimestamp(key: string): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // storage unavailable (private mode etc.): the card just shows again next visit
  }
}

function isSnoozed(): boolean {
  const now = Date.now();
  return now - readTimestamp(DISMISSED_AT_KEY) < DISMISS_SNOOZE_MS || now - readTimestamp(CLICKED_AT_KEY) < CLICK_SNOOZE_MS;
}

interface PopupConfig {
  code: string;
  title: string;
  text: string;
  delayMs: number;
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

export default function WhatsAppPopup() {
  const pathname = usePathname();
  const excluded = isExcludedPath(pathname ?? "");
  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const textId = useId();

  const [config, setConfig] = useState<PopupConfig | null>(null);
  const [status, setStatus] = useState<"waiting" | "open" | "closed">("waiting");
  const [isDesktop, setIsDesktop] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  // Load the pop-up settings once (skipped entirely while snoozed).
  useEffect(() => {
    if (isSnoozed()) return;
    let cancelled = false;
    getWebsiteSettingsApi()
      .then((res) => {
        const settings = res?.data;
        if (cancelled || !settings) return;
        if ((settings.website_whatsapp_popup_enabled ?? "").trim().toLowerCase() !== "true") return;
        const code = (settings.website_whatsapp_popup_link_code ?? "").trim();
        if (!/^[A-Za-z0-9]{3,16}$/.test(code)) return;
        const delaySeconds = Number.parseFloat(settings.website_whatsapp_popup_delay ?? "");
        setConfig({
          code: code.toLowerCase(),
          title: settings.website_whatsapp_popup_title?.trim() || DEFAULT_TITLE,
          text: settings.website_whatsapp_popup_text?.trim() || DEFAULT_TEXT,
          delayMs: (Number.isFinite(delaySeconds) && delaySeconds >= 0 ? delaySeconds : DEFAULT_DELAY_SECONDS) * 1000,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Show after the delay, counted on pages where the card is allowed.
  useEffect(() => {
    if (!config || excluded || status !== "waiting") return;
    const timer = window.setTimeout(() => {
      if (!isSnoozed()) setStatus("open");
    }, config.delayMs);
    return () => window.clearTimeout(timer);
  }, [config, excluded, status]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // QR code for desktop visitors, so they can continue the chat on their phone.
  useEffect(() => {
    if (status !== "open" || !isDesktop || !config || qrDataUrl) return;
    let cancelled = false;
    const url = `${window.location.origin}/wa/${config.code}`;
    import("qrcode")
      .then((QRCode) =>
        QRCode.toDataURL(url, { width: 192, margin: 1, color: { dark: "#2B4D0E", light: "#FFFFFF" } }),
      )
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status, isDesktop, config, qrDataUrl]);

  const visible = status === "open" && !excluded && config !== null;

  const dismiss = () => {
    writeTimestamp(DISMISSED_AT_KEY);
    setStatus("closed");
  };

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        writeTimestamp(DISMISSED_AT_KEY);
        setStatus("closed");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [visible]);

  const handleChatClick = () => {
    writeTimestamp(CLICKED_AT_KEY);
    setStatus("closed");
  };

  return (
    <AnimatePresence>
      {visible && config && (
        <motion.div
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          aria-describedby={textId}
          initial={{ opacity: 0, y: reduceMotion ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : 24 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed inset-x-3 bottom-3 z-40 rounded-2xl border-[1.5px] border-black bg-[#FAF8F3] p-5 shadow-2xl font-['IBM_Plex_Sans'] md:inset-x-auto md:bottom-6 md:right-6 md:w-[380px]"
        >
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close WhatsApp chat pop-up"
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-700 transition-colors hover:bg-gray-100 hover:text-black"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className="flex items-start gap-3 pr-8">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white">
              <WhatsAppIcon className="h-6 w-6" />
            </span>
            <div>
              <span className="inline-block rounded bg-[#E8A33A] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-black">
                OURTH on WhatsApp
              </span>
              <h2 id={titleId} className="mt-1.5 text-[17px] font-bold leading-snug text-[#2B4D0E]">
                {config.title}
              </h2>
              <p id={textId} className="mt-1 text-sm leading-relaxed text-[#444444]">
                {config.text}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-4">
            {isDesktop && qrDataUrl && (
              <figure className="shrink-0 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt="QR code to chat with OURTH on WhatsApp"
                  width={96}
                  height={96}
                  className="h-24 w-24 rounded-lg border border-black/10 bg-white p-1"
                />
                <figcaption className="mt-1 text-[11px] font-semibold text-[#444444]">Scan with your phone</figcaption>
              </figure>
            )}
            <a
              href={`/wa/${config.code}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleChatClick}
              className="flex flex-1 items-center justify-center gap-2 rounded-[30px] border-[1.5px] border-black bg-[#25D366] px-5 py-3 text-[15px] font-bold text-black transition hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#000000] active:translate-y-[1px]"
            >
              <WhatsAppIcon className="h-5 w-5" />
              Chat on WhatsApp
            </a>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
