"use client";

// The signed-in user's own profile: details from /me/profile, editable, plus password change.
import Breadcrumb from "@/components/Breadcrumbs/Breadcrumb";
import { useAuth } from "@/contexts/auth-context";
import { changePasswordApi, getProfileApi, updateProfileApi } from "@/lib/api";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

interface Profile {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string | null;
  business_name: string | null;
  gstin: string | null;
  created_at: string | null;
}

const card = "rounded-[10px] bg-white p-6 shadow-1 dark:bg-gray-dark dark:shadow-card";
const inputCls =
  "w-full rounded-lg border border-stroke bg-transparent px-3 py-2 text-sm text-dark outline-none focus:border-primary disabled:cursor-default disabled:border-transparent disabled:px-0 dark:border-dark-3 dark:text-white";
const labelCls = "mb-1 block text-sm font-medium text-dark-4 dark:text-dark-6";
const btnPrimary =
  "rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary/90 disabled:opacity-50";
const btnSecondary =
  "rounded-lg border border-stroke px-4 py-2 text-sm font-semibold text-dark transition hover:bg-gray-2 dark:border-dark-3 dark:text-white dark:hover:bg-dark-2";

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  marketing: "Marketing",
  vendor: "Business customer",
  consumer: "Customer",
  developer: "Developer",
};

function errorText(e: unknown, fallback: string): string {
  const err = e as { message?: string; body?: { errors?: Record<string, string[]>; message?: string } };
  const first = err?.body?.errors && Object.values(err.body.errors)[0]?.[0];
  return first || err?.body?.message || err?.message || fallback;
}

function Notice({ ok, text }: { ok: boolean; text: string }) {
  return (
    <p className={`mt-4 rounded-lg px-3 py-2 text-sm ${ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`} role="status">
      {text}
    </p>
  );
}

export default function Page() {
  const { user, isLoading, updateUser } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwNotice, setPwNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    getProfileApi()
      .then((res) => {
        setProfile(res.data);
        setForm({ name: res.data.name ?? "", email: res.data.email ?? "", phone: res.data.phone ?? "" });
      })
      .catch((e) => setLoadError(errorText(e, "Could not load your profile.")));
  }, [isLoading, user, router]);

  const startEdit = () => {
    if (!profile) return;
    setForm({ name: profile.name ?? "", email: profile.email ?? "", phone: profile.phone ?? "" });
    setNotice(null);
    setEditing(true);
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      setNotice({ ok: false, text: "Name and email are required." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateProfileApi({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() });
      setProfile(res.data);
      updateUser({ name: res.data.name, email: res.data.email });
      setEditing(false);
      setNotice({ ok: true, text: "Profile saved." });
    } catch (err) {
      setNotice({ ok: false, text: errorText(err, "Could not save your profile.") });
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.next.length < 8) {
      setPwNotice({ ok: false, text: "The new password must be at least 8 characters." });
      return;
    }
    if (pw.next !== pw.confirm) {
      setPwNotice({ ok: false, text: "The new passwords don't match." });
      return;
    }
    setPwSaving(true);
    setPwNotice(null);
    try {
      const res = await changePasswordApi(pw.current, pw.next, pw.confirm);
      setPw({ current: "", next: "", confirm: "" });
      setPwNotice({ ok: true, text: res.message || "Password changed." });
    } catch (err) {
      setPwNotice({ ok: false, text: errorText(err, "Could not change your password.") });
    } finally {
      setPwSaving(false);
    }
  };

  const initials = (profile?.name || user?.name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className="mx-auto w-full max-w-[970px]">
      <Breadcrumb pageName="Profile" />

      {loadError && <Notice ok={false} text={loadError} />}

      {!profile && !loadError && <div className={`${card} text-sm text-dark-4 dark:text-dark-6`}>Loading your profile…</div>}

      {profile && (
        <div className="space-y-6">
          <form onSubmit={saveProfile} className={card}>
            <div className="mb-6 flex flex-wrap items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold text-white" aria-hidden="true">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl font-bold text-dark dark:text-white">{profile.name}</h2>
                <p className="text-sm text-dark-4 dark:text-dark-6">
                  {ROLE_LABELS[profile.role] ?? profile.role}
                  {profile.created_at && ` · member since ${new Date(profile.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}`}
                </p>
              </div>
              {!editing && (
                <button type="button" onClick={startEdit} className={btnPrimary}>
                  Edit details
                </button>
              )}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="name" className={labelCls}>Full name</label>
                <input id="name" className={inputCls} value={form.name} disabled={!editing} maxLength={255}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label htmlFor="email" className={labelCls}>Email</label>
                <input id="email" type="email" className={inputCls} value={form.email} disabled={!editing} maxLength={255}
                  onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div>
                <label htmlFor="phone" className={labelCls}>Phone</label>
                <input id="phone" type="tel" className={inputCls} value={editing ? form.phone : form.phone || "—"} disabled={!editing} maxLength={20}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div>
                <span className={labelCls}>Role</span>
                <p className="py-2 text-sm text-dark dark:text-white">{ROLE_LABELS[profile.role] ?? profile.role}</p>
              </div>
              {profile.business_name && (
                <div>
                  <span className={labelCls}>Business</span>
                  <p className="py-2 text-sm text-dark dark:text-white">{profile.business_name}</p>
                </div>
              )}
              {profile.gstin && (
                <div>
                  <span className={labelCls}>GSTIN</span>
                  <p className="py-2 text-sm text-dark dark:text-white">{profile.gstin}</p>
                </div>
              )}
            </div>

            {editing && (
              <div className="mt-6 flex gap-3">
                <button type="submit" disabled={saving} className={btnPrimary}>
                  {saving ? "Saving…" : "Save changes"}
                </button>
                <button type="button" disabled={saving} onClick={() => { setEditing(false); setNotice(null); }} className={btnSecondary}>
                  Cancel
                </button>
              </div>
            )}
            {notice && <Notice ok={notice.ok} text={notice.text} />}
          </form>

          <form onSubmit={savePassword} className={card}>
            <h3 className="mb-1 text-lg font-bold text-dark dark:text-white">Change password</h3>
            <p className="mb-5 text-sm text-dark-4 dark:text-dark-6">
              At least 8 characters. Other devices where you're signed in will be signed out.
            </p>
            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label htmlFor="current_password" className={labelCls}>Current password</label>
                <input id="current_password" type="password" autoComplete="current-password" className={inputCls} value={pw.current}
                  onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
              </div>
              <div>
                <label htmlFor="new_password" className={labelCls}>New password</label>
                <input id="new_password" type="password" autoComplete="new-password" className={inputCls} value={pw.next}
                  onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={8} />
              </div>
              <div>
                <label htmlFor="confirm_password" className={labelCls}>Repeat new password</label>
                <input id="confirm_password" type="password" autoComplete="new-password" className={inputCls} value={pw.confirm}
                  onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required minLength={8} />
              </div>
            </div>
            <div className="mt-6">
              <button type="submit" disabled={pwSaving || !pw.current || !pw.next} className={btnPrimary}>
                {pwSaving ? "Changing…" : "Change password"}
              </button>
            </div>
            {pwNotice && <Notice ok={pwNotice.ok} text={pwNotice.text} />}
          </form>
        </div>
      )}
    </div>
  );
}
