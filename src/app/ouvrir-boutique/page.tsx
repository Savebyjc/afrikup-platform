"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function OuvrirBoutique() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("CM");
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function generateSlug(value: string) {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError || !userData.user) {
      router.replace("/connexion");
      return;
    }

    const cleanSlug = generateSlug(slug);

    if (!cleanSlug) {
      setError("Choisis une adresse valide pour ta boutique.");
      return;
    }

    setLoading(true);

    const { error: insertError } = await supabase
      .from("store_applications")
      .insert({
        seller_id: userData.user.id,
        name: name.trim(),
        slug: cleanSlug,
        description: description.trim() || null,
        country,
        city: city.trim() || null,
        status: "pending",
      });

    setLoading(false);

    if (insertError) {
      if (insertError.code === "23505") {
        setError("Une demande est déjà en attente ou cette adresse est déjà utilisée.");
      } else {
        setError("Impossible d'envoyer la demande. Vérifie les informations et réessaie.");
      }
      return;
    }

    setSuccess("Ta demande a été envoyée. Elle sera examinée par AFRIK'UP.");
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-8 shadow-lg">
        <Link href="/mon-compte" className="text-sm font-semibold text-yellow-700">
          ← Retour à mon compte
        </Link>

        <h1 className="mt-6 text-2xl font-bold text-slate-900">
          Ouvrir ma boutique AFRIK'UP
        </h1>

        <p className="mt-3 text-sm text-slate-600">
          Présente ton projet de boutique. Ta demande sera examinée avant
          l'activation de ton espace vendeur.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Nom de la boutique *
            </label>
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSlug(generateSlug(e.target.value));
              }}
              className="w-full rounded-lg border border-slate-300 px-4 py-3"
              placeholder="Exemple : Ma boutique"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Adresse de la boutique *
            </label>
            <input
              required
              maxLength={100}
              value={slug}
              onChange={(e) => setSlug(generateSlug(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-4 py-3"
              placeholder="ma-boutique"
            />
            <p className="mt-1 text-xs text-slate-500">
              Cette adresse servira à retrouver ta boutique sur AFRIK'UP.
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Description de l'activité
            </label>
            <textarea
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-4 py-3"
              placeholder="Présente les produits ou services que tu souhaites proposer."
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Pays *
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-4 py-3"
            >
              <option value="CM">Cameroun</option>
              <option value="CF">République centrafricaine</option>
              <option value="CG">Congo</option>
              <option value="GA">Gabon</option>
              <option value="GQ">Guinée équatoriale</option>
              <option value="TD">Tchad</option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Ville
            </label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              maxLength={100}
              className="w-full rounded-lg border border-slate-300 px-4 py-3"
              placeholder="Exemple : Yaoundé"
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {success && (
            <div className="rounded-lg bg-green-50 p-4 text-sm text-green-700">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !!success}
            className="w-full rounded-lg bg-slate-950 px-5 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Envoi en cours..." : "Soumettre ma demande"}
          </button>
        </form>
      </div>
    </main>
  );
}
