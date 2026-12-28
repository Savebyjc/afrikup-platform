"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function Connexion() {
  const router = useRouter();  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    setLoading(false);

    if (error) {
      setError("Adresse e-mail ou mot de passe incorrect.");
      return;
    }

router.replace("/mon-compte");    setSuccess("Connexion réussie ! Bienvenue sur AFRIK'UP.");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7FA] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-xl sm:p-9">

        <Link href="/" className="mb-8 block text-center text-3xl font-black tracking-wide text-[#101D35]">
          AFRIK<span className="text-yellow-500">'UP</span>
        </Link>

        <div className="mb-7 text-center">
          <h1 className="text-2xl font-bold text-[#101D35]">
            Connectez-vous
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Retrouvez votre espace AFRIK'UP.
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-lg bg-green-50 p-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">

          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">
              Adresse e-mail
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="exemple@email.com"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-yellow-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-gray-700">
              Mot de passe
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Votre mot de passe"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-yellow-500"
            />
          </div>

          <div className="text-right">
            <Link href="/mot-de-passe-oublie" className="text-sm font-semibold text-yellow-600 hover:text-yellow-700">
              Mot de passe oublié ?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-yellow-400 py-3 font-bold text-[#101D35] transition hover:bg-yellow-300 disabled:opacity-60"
          >
            {loading ? "Connexion en cours..." : "Se connecter"}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-gray-600">
          Vous n'avez pas encore de compte ?{" "}
          <Link href="/inscription" className="font-bold text-[#101D35] hover:text-yellow-600">
            Inscrivez-vous
          </Link>
        </p>

        <Link href="/" className="mt-5 block text-center text-sm text-gray-500 hover:text-[#101D35]">
          ← Retour à l'accueil
        </Link>
      </div>
    </main>
  );
}
