"use client";

import { DashboardGuard } from "@/components/ui/dashboard-guard";
import { useState, useEffect } from "react";
import { ImageUpload } from "@/components/ui/image-upload";
import { getToken } from "@/lib/api";

export default function AdminWebsiteSettings() {
  const [settings, setSettings] = useState({
    website_home_banner_url: "",
    website_home_banner_title: "100% Compostable Areca Leaf Tableware",
    website_home_banner_subtitle: "Directly from nature to your table. Zero plastics, zero chemicals.",
    website_marketplace_banner_url: "",
    website_marketplace_tagline: "Explore Eco-Friendly Sustainable Products",
    website_campaign_banner_url: "",
    website_campaign_tagline: "🎁 Special Offer: Earn ₹5 Cashback per ₹100 spent!",
    website_announcement_bar_text: "🌱 Earn 5 Green Points (₹5 Cashback) per ₹100 spent on all orders!",
    website_announcement_bar_enabled: "true",
    website_primary_color: "#2B4D0E",
    website_accent_color: "#E8A33A",
    website_announcement_bg: "#25784C",

    // Shadowfax Pickup & Return Store Settings
    pickup_name: "Healing Ourth (Ashish Kumar)",
    pickup_phone: "8700209752",
    pickup_address_1: "WZ-24 1011, Dash Gara - Todapur",
    pickup_address_2: "Near Holi Chowk, Nr. Pusa Institute",
    pickup_city: "New Delhi",
    pickup_state: "Delhi",
    pickup_pincode: "110012",

    // Meta & WhatsApp API Credentials
    whatsapp_phone_number_id: "1324153160783991",
    whatsapp_access_token: "",
    meta_pixel_id: "",
    meta_capi_token: "",
    google_places_api_key: "",
  });

  const [loading, setLoading] = useState(true);
  // Which credentials are saved on the server (their values are never sent to the browser)
  const [secretsSet, setSecretsSet] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await fetch(
        process.env.NEXT_PUBLIC_API_URL
          ? `${process.env.NEXT_PUBLIC_API_URL}/website-settings`
          : "http://localhost:8000/api/v1/website-settings"
      );
      const token = getToken();
      const secretsRes = await fetch(
        process.env.NEXT_PUBLIC_API_URL
          ? `${process.env.NEXT_PUBLIC_API_URL}/admin/settings/secrets-status`
          : "http://localhost:8000/api/v1/admin/settings/secrets-status",
        { headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } }
      );
      if (secretsRes.ok) setSecretsSet((await secretsRes.json()).data ?? {});

      if (res.ok) {
        const data = await res.json();
        setSettings({
          website_home_banner_url: data.website_home_banner_url ?? "",
          website_home_banner_title: data.website_home_banner_title ?? "100% Compostable Areca Leaf Tableware",
          website_home_banner_subtitle: data.website_home_banner_subtitle ?? "Directly from nature to your table. Zero plastics, zero chemicals.",
          website_marketplace_banner_url: data.website_marketplace_banner_url ?? "",
          website_marketplace_tagline: data.website_marketplace_tagline ?? "Explore Eco-Friendly Sustainable Products",
          website_campaign_banner_url: data.website_campaign_banner_url ?? "",
          website_campaign_tagline: data.website_campaign_tagline ?? "🎁 Special Offer: Earn ₹5 Cashback per ₹100 spent!",
          website_announcement_bar_text: data.website_announcement_bar_text ?? "🌱 Earn 5 Green Points (₹5 Cashback) per ₹100 spent on all orders!",
          website_announcement_bar_enabled: data.website_announcement_bar_enabled ?? "true",
          website_primary_color: data.website_primary_color ?? "#2B4D0E",
          website_accent_color: data.website_accent_color ?? "#E8A33A",
          website_announcement_bg: data.website_announcement_bg ?? "#25784C",

          pickup_name: data.pickup_name ?? "Healing Ourth (Ashish Kumar)",
          pickup_phone: data.pickup_phone ?? "8700209752",
          pickup_address_1: data.pickup_address_1 ?? "WZ-24 1011, Dash Gara - Todapur",
          pickup_address_2: data.pickup_address_2 ?? "Near Holi Chowk, Nr. Pusa Institute",
          pickup_city: data.pickup_city ?? "New Delhi",
          pickup_state: data.pickup_state ?? "Delhi",
          pickup_pincode: data.pickup_pincode ?? "110012",

          whatsapp_phone_number_id: data.whatsapp_phone_number_id ?? "1324153160783991",
          // Secrets are never returned; typing a new value replaces the saved one, empty keeps it
          whatsapp_access_token: "",
          meta_pixel_id: data.meta_pixel_id ?? "",
          meta_capi_token: "",
          google_places_api_key: "",
        });
      }
    } catch (e) {
      console.error("Error fetching website settings:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const token = getToken();
      const res = await fetch(
        process.env.NEXT_PUBLIC_API_URL
          ? `${process.env.NEXT_PUBLIC_API_URL}/admin/website-settings`
          : "http://localhost:8000/api/v1/admin/website-settings",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(settings),
        }
      );

      if (!res.ok) throw new Error("Failed to save website settings");
      const saved = await res.json();
      if (saved.secrets_set) setSecretsSet(saved.secrets_set);
      setSettings((s) => ({ ...s, whatsapp_access_token: "", meta_capi_token: "", google_places_api_key: "" }));
      setMessage("Website settings updated successfully!");
    } catch (e) {
      console.error("Error saving website settings:", e);
      setMessage("Failed to save website settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-gray-700 font-semibold">Loading Website Settings...</div>;

  return (
    <DashboardGuard requiredRole="admin">
      <div className="p-8 max-w-4xl mx-auto font-['IBM_Plex_Sans']">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Website Customization Settings</h1>
            <p className="text-gray-600 text-sm mt-1">
              Manage website hero banners, marketplace banners, promotional campaigns, and brand colors.
            </p>
          </div>
        </div>

        {message && (
          <div
            className={`mb-6 p-4 rounded-[8px] font-bold text-sm border ${
              message.includes("successfully")
                ? "bg-green-50 border-green-400 text-green-800"
                : "bg-red-50 border-red-400 text-red-800"
            }`}
          >
            {message}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-8">
          {/* Section 1: Home Page Hero Banner */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-3">1. Home Page Hero Banner</h2>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Hero Banner Custom Image</label>
              <p className="text-xs text-gray-500 mb-3">Recommended size: 1920x600 px (Landscape WEBP/PNG/JPG)</p>
              <ImageUpload
                value={settings.website_home_banner_url}
                onChange={(url) => setSettings({ ...settings, website_home_banner_url: url })}
                aspectHint="1920x600 WEBP, PNG, JPG (max 3 MB)"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Hero Main Title</label>
                <input
                  type="text"
                  value={settings.website_home_banner_title}
                  onChange={(e) => setSettings({ ...settings, website_home_banner_title: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Hero Subtitle</label>
                <input
                  type="text"
                  value={settings.website_home_banner_subtitle}
                  onChange={(e) => setSettings({ ...settings, website_home_banner_subtitle: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Marketplace Banner */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-3">2. Marketplace & Products Banner</h2>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Marketplace Banner Image</label>
              <p className="text-xs text-gray-500 mb-3">Recommended size: 1400x400 px</p>
              <ImageUpload
                value={settings.website_marketplace_banner_url}
                onChange={(url) => setSettings({ ...settings, website_marketplace_banner_url: url })}
                aspectHint="1400x400 WEBP, PNG, JPG (max 3 MB)"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Marketplace Promo Tagline</label>
              <input
                type="text"
                value={settings.website_marketplace_tagline}
                onChange={(e) => setSettings({ ...settings, website_marketplace_tagline: e.target.value })}
                className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
              />
            </div>
          </div>

          {/* Section 3: Campaigns & Announcements */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-3">3. Active Campaigns & Announcement Bar</h2>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Campaign Offer Banner Image</label>
              <p className="text-xs text-gray-500 mb-3">Recommended size: 1200x350 px</p>
              <ImageUpload
                value={settings.website_campaign_banner_url}
                onChange={(url) => setSettings({ ...settings, website_campaign_banner_url: url })}
                aspectHint="1200x350 WEBP, PNG, JPG (max 3 MB)"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Campaign Tagline</label>
                <input
                  type="text"
                  value={settings.website_campaign_tagline}
                  onChange={(e) => setSettings({ ...settings, website_campaign_tagline: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Top Announcement Bar Text</label>
                <input
                  type="text"
                  value={settings.website_announcement_bar_text}
                  onChange={(e) => setSettings({ ...settings, website_announcement_bar_text: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                />
              </div>
            </div>

            <div className="flex items-center space-x-3 pt-2">
              <input
                type="checkbox"
                id="announcement_toggle"
                checked={settings.website_announcement_bar_enabled === "true"}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    website_announcement_bar_enabled: e.target.checked ? "true" : "false",
                  })
                }
                className="w-4 h-4 accent-[#2B4D0E] cursor-pointer"
              />
              <label htmlFor="announcement_toggle" className="text-sm font-bold text-gray-800 cursor-pointer select-none">
                Enable Top Announcement Bar on Website
              </label>
            </div>
          </div>

          {/* Section 4: Brand Theme & Colors */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <h2 className="text-xl font-bold text-gray-900 border-b pb-3">4. Website Theme & Brand Colors</h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Primary Color</label>
                <div className="flex items-center space-x-2">
                  <input
                    type="color"
                    value={
                      settings.website_primary_color.startsWith("#")
                        ? settings.website_primary_color.slice(0, 7)
                        : "#2B4D0E"
                    }
                    onChange={(e) => setSettings({ ...settings, website_primary_color: e.target.value })}
                    className="w-12 h-10 p-0 border-0 rounded cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings.website_primary_color}
                    onChange={(e) => setSettings({ ...settings, website_primary_color: e.target.value })}
                    className="flex-1 rounded-md border-gray-300 p-2 border text-sm"
                    placeholder="#2B4D0E"
                  />
                </div>
                <p className="text-xs text-gray-500 mt-1">Default: #2B4D0E (Forest Green)</p>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Accent / Button Color</label>
                <div className="flex items-center space-x-2">
                  <input
                    type="color"
                    value={
                      settings.website_accent_color.startsWith("#")
                        ? settings.website_accent_color.slice(0, 7)
                        : "#E8A33A"
                    }
                    onChange={(e) => setSettings({ ...settings, website_accent_color: e.target.value })}
                    className="w-12 h-10 p-0 border-0 rounded cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings.website_accent_color}
                    onChange={(e) => setSettings({ ...settings, website_accent_color: e.target.value })}
                    className="flex-1 rounded-md border-gray-300 p-2 border text-sm"
                    placeholder="#E8A33A"
                  />
                </div>
                <p className="text-xs text-gray-500 mt-1">Default: #E8A33A (Warm Gold/Amber)</p>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Announcement Bar BG</label>
                <div className="flex items-center space-x-2">
                  <input
                    type="color"
                    value={
                      settings.website_announcement_bg.startsWith("#")
                        ? settings.website_announcement_bg.slice(0, 7)
                        : "#25784C"
                    }
                    onChange={(e) => setSettings({ ...settings, website_announcement_bg: e.target.value })}
                    className="w-12 h-10 p-0 border-0 rounded cursor-pointer"
                  />
                  <input
                    type="text"
                    value={settings.website_announcement_bg}
                    onChange={(e) => setSettings({ ...settings, website_announcement_bg: e.target.value })}
                    className="flex-1 rounded-md border-gray-300 p-2 border text-sm"
                    placeholder="#25784C"
                  />
                </div>
                <p className="text-xs text-gray-500 mt-1">Default: #25784C (Leaf Green)</p>
              </div>
            </div>
          </div>

          {/* Section 5: Shadowfax Logistics Pickup & Return Store Address */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-gray-900 border-b pb-2">5. Shadowfax Pickup & Return Store Address</h2>
              <p className="text-xs text-gray-500 mt-1">This address and contact details will be automatically sent to Shadowfax when rider pickup is dispatched.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Pickup Store / Contact Name</label>
                <input
                  type="text"
                  value={settings.pickup_name}
                  onChange={(e) => setSettings({ ...settings, pickup_name: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="Healing Ourth (Ashish Kumar)"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Pickup Contact Phone</label>
                <input
                  type="text"
                  value={settings.pickup_phone}
                  onChange={(e) => setSettings({ ...settings, pickup_phone: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="8700209752"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Address Line 1</label>
                <input
                  type="text"
                  value={settings.pickup_address_1}
                  onChange={(e) => setSettings({ ...settings, pickup_address_1: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="WZ-24 1011, Dash Gara - Todapur"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Address Line 2 / Landmark</label>
                <input
                  type="text"
                  value={settings.pickup_address_2}
                  onChange={(e) => setSettings({ ...settings, pickup_address_2: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="Near Holi Chowk, Nr. Pusa Institute"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">City</label>
                <input
                  type="text"
                  value={settings.pickup_city}
                  onChange={(e) => setSettings({ ...settings, pickup_city: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="New Delhi"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">State</label>
                <input
                  type="text"
                  value={settings.pickup_state}
                  onChange={(e) => setSettings({ ...settings, pickup_state: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm"
                  placeholder="Delhi"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Pincode</label>
                <input
                  type="text"
                  value={settings.pickup_pincode}
                  onChange={(e) => setSettings({ ...settings, pickup_pincode: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm font-mono"
                  placeholder="110012"
                />
              </div>
            </div>
          </div>

          {/* Section 6: Meta WhatsApp, Conversions API (CAPI) & Google Places Integration */}
          <div className="bg-white p-6 rounded-[12px] shadow-sm border border-gray-200 space-y-5">
            <div>
              <h2 className="text-xl font-bold text-gray-900 border-b pb-2">6. Meta WhatsApp, Conversions API (CAPI) & Google Places</h2>
              <p className="text-xs text-gray-500 mt-1">
                Configure your active Meta Access Token, WhatsApp Phone Number ID, Pixel ID, and Google Places API Key.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">WhatsApp Phone Number ID</label>
                <input
                  type="text"
                  value={settings.whatsapp_phone_number_id}
                  onChange={(e) => setSettings({ ...settings, whatsapp_phone_number_id: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm font-mono"
                  placeholder="1324153160783991"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">Meta Pixel / Dataset ID</label>
                <input
                  type="text"
                  value={settings.meta_pixel_id}
                  onChange={(e) => setSettings({ ...settings, meta_pixel_id: e.target.value })}
                  className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm font-mono"
                  placeholder="e.g. 10982347109283"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">WhatsApp & Meta Access Token (EAA...)</label>
              <textarea
                rows={2}
                value={settings.whatsapp_access_token}
                onChange={(e) => setSettings({ ...settings, whatsapp_access_token: e.target.value, meta_capi_token: e.target.value })}
                className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-xs font-mono"
                placeholder={secretsSet.whatsapp_access_token ? "Saved and hidden. Paste a new token only to replace it." : "EAAgcT1zUx8ABSqBiSKss0..."}
              />
              <p className="text-[11px] text-gray-500 mt-0.5">
                Applies to both Meta Cloud WhatsApp API & Conversions API (CAPI). {secretsSet.whatsapp_access_token ? "✅ A token is saved." : "⚠️ No token saved."}
              </p>
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Google Places API Key (B2B Lead Discovery)</label>
              <input
                type="text"
                value={settings.google_places_api_key}
                onChange={(e) => setSettings({ ...settings, google_places_api_key: e.target.value })}
                className="w-full rounded-md border-gray-300 shadow-sm p-2.5 border text-sm font-mono"
                placeholder={secretsSet.google_places_api_key ? "Saved and hidden. Paste a new key only to replace it." : "AIzaSy..."}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-[#2B4D0E] hover:bg-[#203b0a] text-white text-lg font-bold rounded-[8px] py-3.5 shadow-md transition disabled:opacity-50"
          >
            {saving ? "Saving Website Settings..." : "Save Website Settings"}
          </button>
        </form>
      </div>
    </DashboardGuard>
  );
}
