// WhatsApp & Instagram marketing API (backend: /api/v1/admin/marketing/*).
// Every call needs an admin or marketing login. Errors throw { status, message, body }.
import { apiRequest } from "@/lib/api";

// ── Types ───────────────────────────────────────────────────────────────────

export type Stage = "new" | "engaged" | "qualified" | "customer" | "lost";
export type Channel = "whatsapp" | "instagram";

export interface Contact {
  id: number;
  name: string;
  wa_id: string | null;
  ig_username: string | null;
  has_whatsapp: boolean;
  has_instagram: boolean;
  source: string | null;
  source_ref: string | null;
  stage: Stage;
  score: number;
  tags: string[];
  subscribed: boolean;
  needs_human: boolean;
  unread_count: number;
  assigned_to: { id: number; name: string } | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  whatsapp_window_open: boolean;
  instagram_window_open: boolean;
  created_at: string;
}

export interface ContactDetail extends Contact {
  ref_code: string | null;
  opted_in_at: string | null;
  opt_in_source: string | null;
  opted_out_at: string | null;
  user_id: number | null;
  orders_count: number;
  orders_total: number;
  sequences: { name: string | null; status: string; step: number; stop_reason: string | null }[];
}

export interface Message {
  id: number;
  channel: Channel;
  direction: "in" | "out";
  type: string;
  body: string | null;
  status: "queued" | "sent" | "delivered" | "read" | "failed" | "received";
  error: string | null;
  sent_by: string | null;
  campaign: string | null;
  automated: boolean;
  /** Written by the AI sales assistant */
  ai: boolean;
  /** Sent by an automation: order_confirmed, order_shipped, order_delivered, cart_abandoned, reorder */
  automation: AutomationEvent | null;
  created_at: string;
  read_at: string | null;
}

export interface Paginated<T> {
  data: T[];
  current_page: number;
  last_page: number;
  total: number;
}

export interface Summary {
  contacts: number;
  subscribed: number;
  hot: number;
  needs_human: number;
  unread: number;
  new_today: number;
  messages_today_in: number;
  messages_today_out: number;
  by_stage: Record<string, number>;
  by_source: Record<string, number>;
  hot_score: number;
  configured: { whatsapp: boolean; instagram: boolean };
  /** People who clicked a tracked link in the last 30 days */
  clicks_30d: number;
  /** Paid orders within 7 days of a WhatsApp message or tracked click, last 30 days */
  whatsapp_revenue_30d: { orders: number; revenue: number };
}

export interface Template {
  name: string;
  language: string;
  category: string | null;
  status: string | null; // APPROVED, PENDING, REJECTED, PAUSED…
  body: string;
  param_count: number;
  header_format: string | null; // IMAGE, TEXT, VIDEO, DOCUMENT or null
  /** Has a URL button ending in /r/{{1}}: each recipient gets a personal tracked link */
  has_tracked_button: boolean;
  synced_at: string | null;
}

export interface Audience {
  stages?: Stage[];
  sources?: string[];
  tags?: string[];
  exclude_tags?: string[];
  min_score?: number | null;
  active_within_days?: number | null;
}

export interface CampaignStats {
  recipients: number;
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  replied: number;
  orders: number;
  revenue: number;
  clicked: number;
}

export interface Campaign {
  id: number;
  name: string;
  template_name: string;
  template_language: string;
  body_params: string[];
  header_media_url: string | null;
  /** Page the tracked template button opens (only for templates with has_tracked_button) */
  link_url: string | null;
  audience: Audience;
  status: "draft" | "scheduled" | "sending" | "sent" | "cancelled" | "failed";
  scheduled_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  recipients_count: number;
  error: string | null;
  created_at: string;
  stats?: CampaignStats;
  recipients?: { contact_id: number; name: string; status: string; error: string | null; sent_at: string | null; read_at: string | null }[];
}

export interface SequenceStep {
  delay_hours: number;
  template_name: string;
  template_language: string;
  body_params: string[];
  header_media_url?: string | null;
  /** Page the tracked template button opens */
  link_url?: string | null;
}

export interface Sequence {
  id: number;
  name: string;
  trigger_source: string;
  active: boolean;
  steps: SequenceStep[];
  enrollments: Record<string, number>; // active / completed / stopped
}

export interface TrackedLink {
  id: number;
  code: string;
  name: string;
  channel: string;
  prefill_text: string;
  /** Sent on the contact's first message through this link, e.g. a coupon. {first_name} allowed. */
  welcome_text: string | null;
  active: boolean;
  clicks: number;
  leads: number;
  customers: number;
  share_url: string; // e.g. https://www.healingourth.com/wa/igbio
  whatsapp_url: string | null;
  created_at: string;
}

export interface AutoReply {
  id: number;
  channel: "whatsapp" | "instagram_dm" | "instagram_comment";
  keywords: string[];
  reply_text: string;
  action: "text" | "menu" | "catalog" | "wa_link" | "handoff";
  public_reply: string | null;
  add_tag: string | null;
  priority: number;
  active: boolean;
  hits: number;
}

export interface MarketingSettings {
  whatsapp_phone_number_id: string;
  whatsapp_business_account_id: string;
  whatsapp_display_number: string;
  marketing_bot_enabled: "true" | "false";
  marketing_welcome_text: string;
  marketing_handoff_text: string;
  marketing_bulk_text: string;
  marketing_hot_score: string;
  marketing_shop_url: string;
  instagram_account_id: string;
  instagram_page_id: string;
  marketing_ai_enabled: "true" | "false";
  marketing_ai_business_info: string;
  marketing_ai_daily_limit: string;
  marketing_coupon_code: string;
  marketing_cart_delay_minutes: string;
  marketing_reorder_days: string;
  website_whatsapp_popup_enabled: "true" | "false";
  website_whatsapp_popup_link_code: string;
  website_whatsapp_popup_title: string;
  website_whatsapp_popup_text: string;
  website_whatsapp_popup_delay: string;
  whatsapp_access_token_set: boolean;
  instagram_access_token_set: boolean;
  /** ANTHROPIC_API_KEY is set on the server */
  ai_key_set: boolean;
  ai_model: string;
  webhooks: { whatsapp: string; instagram: string; lead_ads: string };
  meta_webhook_ready: boolean;
}

export type AutomationEvent = "order_confirmed" | "order_shipped" | "order_delivered" | "cart_abandoned" | "reorder";

export interface Automation {
  event: AutomationEvent;
  /** utility = order updates (no opt-in needed); marketing = subscribed contacts only, 10am–8pm */
  category: "utility" | "marketing";
  label: string;
  /** Placeholders usable in body_params, e.g. {first_name}, {order_number} */
  placeholders: string[];
  sent_total: number;
  sent_7d: number;
  enabled: boolean;
  template_name: string;
  template_language: string;
  body_params: string[];
}

export const AUTOMATION_LABELS: Record<AutomationEvent, string> = {
  order_confirmed: "Order confirmed",
  order_shipped: "Order shipped",
  order_delivered: "Order delivered",
  cart_abandoned: "Abandoned cart",
  reorder: "Reorder reminder",
};

export interface ProductOption {
  id: number;
  name: string;
  base_price: string;
  discounted_price: string | null;
  primary_image_url: string | null;
}

/** Human labels for contact sources. */
export const SOURCE_LABELS: Record<string, string> = {
  whatsapp_inbound: "WhatsApp (messaged us)",
  whatsapp_ctwa: "Click-to-WhatsApp ad",
  meta_lead_ad: "Lead form ad",
  link: "Instagram link",
  instagram_dm: "Instagram DM",
  instagram_comment: "Instagram comment",
  website_order: "Website order",
  checkout: "Opted in at checkout",
  signup: "Opted in at sign-up",
  manual: "Added manually",
  any: "Any source",
};

export const STAGE_LABELS: Record<Stage, string> = {
  new: "New",
  engaged: "Engaged",
  qualified: "Hot lead",
  customer: "Customer",
  lost: "Unsubscribed",
};

type Ok<T> = { success: boolean; data: T; message?: string };

const BASE = "/admin/marketing";
const qs = (params: Record<string, string | number | undefined | null>) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && q.set(k, String(v)));
  const s = q.toString();
  return s ? `?${s}` : "";
};
const post = <T>(path: string, body?: unknown) =>
  apiRequest<T>(`${BASE}${path}`, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const put = <T>(path: string, body: unknown) => apiRequest<T>(`${BASE}${path}`, { method: "PUT", body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => apiRequest<T>(`${BASE}${path}`, { method: "PATCH", body: JSON.stringify(body) });
const del = <T>(path: string) => apiRequest<T>(`${BASE}${path}`, { method: "DELETE" });
const get = <T>(path: string) => apiRequest<T>(`${BASE}${path}`);

// ── Inbox & leads ───────────────────────────────────────────────────────────

export type ConversationFilter = "all" | "unread" | "needs_human" | "hot" | "mine" | "subscribed";

export const marketingApi = {
  summary: () => get<Ok<Summary>>("/summary"),

  conversations: (p: { filter?: ConversationFilter; channel?: Channel | ""; search?: string; page?: number } = {}) =>
    get<Ok<Paginated<Contact>>>(`/conversations${qs(p)}`),

  conversation: (contactId: number, beforeId?: number) =>
    get<Ok<{ contact: ContactDetail; messages: Message[]; has_more: boolean }>>(`/conversations/${contactId}${qs({ before_id: beforeId })}`),

  /** kind: text | template | product | catalog | menu. WhatsApp free-form needs the 24h window; Instagram: text only. */
  send: (
    contactId: number,
    body: {
      channel: Channel;
      kind: "text" | "template" | "product" | "catalog" | "menu";
      text?: string;
      template_name?: string;
      template_language?: string;
      body_params?: string[];
      product_id?: number;
    },
  ) => post<{ success: boolean; message: string; data: { id: number; status: string; error: string | null } }>(`/conversations/${contactId}/send`, body),

  contacts: (p: { stage?: Stage | ""; source?: string; tag?: string; min_score?: number; search?: string; filter?: ConversationFilter; sort?: "score" | "recent"; page?: number } = {}) =>
    get<Ok<Paginated<Contact>>>(`/contacts${qs(p)}`),

  updateContact: (
    contactId: number,
    body: Partial<{ name: string; stage: Stage; tags: string[]; needs_human: boolean; assigned_user_id: number | null; subscribed: boolean }>,
  ) => patch<Ok<Contact>>(`/contacts/${contactId}`, body),

  team: () => get<Ok<{ id: number; name: string; role: string }[]>>("/team"),
  products: () => get<Ok<ProductOption[]>>("/products"),

  // ── Campaigns & templates ─────────────────────────────────────────────────
  campaigns: () => get<Ok<Campaign[]>>("/campaigns"),
  campaign: (id: number) => get<Ok<Campaign>>(`/campaigns/${id}`),
  /** send_at omitted or in the past = send now; in the future = scheduled. */
  createCampaign: (body: {
    name: string;
    template_name: string;
    template_language: string;
    body_params: string[];
    header_media_url?: string | null;
    link_url?: string | null;
    audience: Audience;
    send_at?: string | null;
  }) => post<Ok<Campaign>>("/campaigns", body),
  cancelCampaign: (id: number) => post<Ok<Campaign>>(`/campaigns/${id}/cancel`),
  previewAudience: (audience: Audience) => post<Ok<{ count: number; sample: string[] }>>("/audience/preview", { audience }),
  testCampaign: (body: { phone: string; template_name: string; template_language: string; body_params: string[]; header_media_url?: string | null; link_url?: string | null }) =>
    post<{ success: boolean; message: string }>("/campaigns-test", body),
  templates: () => get<Ok<Template[]>>("/templates"),
  syncTemplates: () => post<{ success: boolean; message: string }>("/templates/sync"),

  // ── Automation ────────────────────────────────────────────────────────────
  sequences: () => get<Ok<Sequence[]> & { triggers: string[] }>("/sequences"),
  saveSequence: (body: Omit<Sequence, "id" | "enrollments">, id?: number) =>
    id ? put<Ok<Sequence>>(`/sequences/${id}`, body) : post<Ok<Sequence>>("/sequences", body),
  deleteSequence: (id: number) => del<{ success: boolean }>(`/sequences/${id}`),

  links: () => get<Ok<TrackedLink[]> & { channels: string[] }>("/links"),
  saveLink: (body: { name: string; channel: string; code?: string; prefill_text?: string; welcome_text?: string | null; active?: boolean }, id?: number) =>
    id ? put<Ok<TrackedLink>>(`/links/${id}`, body) : post<Ok<TrackedLink>>("/links", body),
  deleteLink: (id: number) => del<{ success: boolean }>(`/links/${id}`),

  autoReplies: () => get<Ok<AutoReply[]> & { channels: string[]; actions: string[] }>("/auto-replies"),
  saveAutoReply: (body: Omit<AutoReply, "id" | "hits">, id?: number) =>
    id ? put<Ok<AutoReply>>(`/auto-replies/${id}`, body) : post<Ok<AutoReply>>("/auto-replies", body),
  deleteAutoReply: (id: number) => del<{ success: boolean }>(`/auto-replies/${id}`),

  automations: () => get<Ok<Automation[]>>("/automations"),
  saveAutomation: (event: AutomationEvent, body: { enabled: boolean; template_name?: string | null; template_language?: string | null; body_params?: string[] }) =>
    put<Ok<Omit<Automation, "event" | "category" | "label" | "placeholders" | "sent_total" | "sent_7d">>>(`/automations/${event}`, body),

  settings: () => get<Ok<MarketingSettings>>("/settings"),
  /** Secrets (whatsapp_access_token, instagram_access_token): send only to replace; empty keeps the saved one. */
  saveSettings: (body: Partial<Record<Exclude<keyof MarketingSettings, "webhooks" | "meta_webhook_ready" | "ai_key_set" | "ai_model" | "whatsapp_access_token_set" | "instagram_access_token_set"> | "whatsapp_access_token" | "instagram_access_token", string>>) =>
    put<Ok<MarketingSettings>>("/settings", body),
};
