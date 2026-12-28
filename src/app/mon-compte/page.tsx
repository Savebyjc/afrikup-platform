"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { countries } from "@/lib/countries";

type Profile = {
  full_name: string | null;
  phone: string | null;
  role: string;
  country: string;
  currency: string;
};

export default function MonCompte() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("CM");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadAccount() {
      const { data: { user }, error } = await supabase.auth.getUser();

      if (error || !user) {
        router.replace("/connexion");
        return;
      }

      setEmail(user.email ?? "");

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, phone, role, country, currency")
        .eq("id", user.id)
        .single();

      if (profileError) {
        console.error("Erreur de chargement du profil :", profileError.message);
      } else {
        setProfile(data);
        setFullName(data.full_name ?? "");
        setPhone(data.phone ?? "");
        setCountry(data.country ?? "CM");
      }

      setLoading(false);
    }

    loadAccount();
  }, [router]);

  async function handleSaveProfile() {
    setMessage("");
    setErrorMessage("");

    if (!fullName.trim()) {
      setErrorMessage("Veuillez renseigner votre nom.");
      return;
    }

    const selectedCountry = countries.find((item) => item.code === country);

    if (!selectedCountry) {
      setErrorMessage("Veuillez sélectionner un pays valide.");
      return;
    }

    setSaving(true);

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setErrorMessage("Votre session a expiré. Veuillez vous reconnecter.");
      setSaving(false);
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        country: selectedCountry.code,
        currency: selectedCountry.currency,
      })
      .eq("id", user.id);

    setSaving(false);

    if (error) {
      setErrorMessage(
        error.code === "23505"
          ? "Ce numéro de téléphone est déjà utilisé."
          : "Impossible d'enregistrer les modifications. Réessayez."
      );
      return;
    }

    setProfile({
      ...profile!,
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      country: selectedCountry.code,
      currency: selectedCountry.currency,
    });

    setMessage("Vos informations ont été mises à jour.");
    setEditing(false);
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error("Erreur de déconnexion :", error.message);
      }
    } catch (err) {
      console.error("Erreur de déconnexion :", err);
    } finally {
      router.replace("/connexion");
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F7FA]">
        <p className="text-[#101D35]">Chargement de votre espace...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F5F7FA]">
      <header className="bg-[#101D35] px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/" className="text-2xl font-black">
            AFRIK<span className="text-yellow-400">'UP</span>
          </Link>

          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="rounded-lg border border-white/30 px-4 py-2 text-sm hover:bg-white/10"
          >
            {loggingOut ? "Déconnexion..." : "Déconnexion"}
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-8">
          <p className="text-sm text-gray-500">Mon espace personnel</p>
          <h1 className="mt-2 text-3xl font-bold text-[#101D35]">
            Bonjour {profile?.full_name || "Bienvenue"} !
          </h1>
          <p className="mt-2 text-gray-600">
            {profile?.role === "seller"
              ? "Bienvenue dans votre espace vendeur AFRIK'UP."
              : "Bienvenue dans votre espace acheteur AFRIK'UP."}
          </p>
        </div>

        <section className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="font-bold text-[#101D35]">Mes informations</h2>
            <p className="mt-4 text-sm text-gray-600">Nom : {profile?.full_name || "Non renseigné"}</p>
            <p className="mt-2 text-sm text-gray-600">E-mail : {email}</p>
            <p className="mt-2 text-sm text-gray-600">Téléphone : {profile?.phone || "Non renseigné"}</p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="font-bold text-[#101D35]">Mon profil</h2>
            <p className="mt-4 text-sm text-gray-600">
              Statut : {profile?.role === "seller" ? "Vendeur" : "Acheteur"}
            </p>
            {profile?.role === "seller" && (
              <Link
                href="/espace-vendeur"
                className="mt-4 inline-block rounded-lg bg-[#101D35] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1c3155]"
              >
                Gérer mes boutiques
              </Link>
            )}
            <p className="mt-2 text-sm text-gray-600">Pays : {profile?.country || "CM"}</p>
            <p className="mt-2 text-sm text-gray-600">Devise : {profile?.currency || "XAF"}</p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="font-bold text-[#101D35]">Mes commandes</h2>
            <p className="mt-4 text-sm text-gray-600">
              Retrouvez ici vos achats sur AFRIK'UP.
            </p>
            <p className="mt-3 text-xs text-gray-400">
              Fonctionnalité en cours de développement.
            </p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="font-bold text-[#101D35]">Mes produits numériques</h2>
            <p className="mt-4 text-sm text-gray-600">
              Accédez à vos livres numériques et autres achats dématérialisés.
            </p>
            <p className="mt-3 text-xs text-gray-400">
              Fonctionnalité en cours de développement.
            </p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="font-bold text-[#101D35]">Mes paramètres</h2>
            <p className="mt-4 text-sm text-gray-600">
              Gérez vos informations personnelles.
            </p>
            <button
              onClick={() => {
                setEditing(!editing);
                setMessage("");
                setErrorMessage("");
              }}
              className="mt-4 rounded-lg bg-[#101D35] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1c3155]"
            >
              Modifier mes informations
            </button>
          </div>
        </section>

        {editing && (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <h2 className="mb-5 text-xl font-bold text-[#101D35]">
              Modifier mes informations
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveProfile();
              }}
              className="grid gap-4 md:grid-cols-2"
            >
              <div>
                <label className="mb-1 block text-sm font-medium">Nom complet</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="w-full rounded-lg border p-3"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Adresse e-mail</label>
                <input
                  type="email"
                  value={email}
                  disabled
                  className="w-full rounded-lg border bg-gray-100 p-3"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Téléphone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Votre numéro de téléphone"
                  className="w-full rounded-lg border p-3"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Pays</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-lg border bg-white p-3"
                >
                  {countries.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Devise</label>
                <input
                  type="text"
                  value={countries.find((item) => item.code === country)?.currency ?? ""}
                  disabled
                  className="w-full rounded-lg border bg-gray-100 p-3"
                />
              </div>

              {errorMessage && (
                <p className="text-sm text-red-600 md:col-span-2">
                  {errorMessage}
                </p>
              )}

              <div className="flex flex-wrap gap-3 md:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#101D35] px-5 py-3 font-semibold text-white hover:bg-[#1c3155] disabled:opacity-50"
                >
                  {saving ? "Enregistrement..." : "Enregistrer"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFullName(profile?.full_name ?? "");
                    setPhone(profile?.phone ?? "");
                    setCountry(profile?.country ?? "CM");
                    setEditing(false);
                    setErrorMessage("");
                  }}
                  className="rounded-lg border px-5 py-3 font-semibold text-gray-700"
                >
                  Annuler
                </button>
              </div>
            </form>
          </section>
        )}

        {message && (
          <p className="mt-4 text-sm font-medium text-green-700">{message}</p>
        )}

        <div className="mt-8">
          <Link href="/" className="font-semibold text-[#101D35] hover:text-yellow-600">
            ← Retour à la marketplace
          </Link>
        </div>
      </div>
    </main>
  );
}
