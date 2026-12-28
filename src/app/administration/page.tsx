"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function Administration() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    async function verifyAdmin() {
      const { data: userData } = await supabase.auth.getUser();

      if (!userData.user) {
        router.replace("/connexion");
        return;
      }

      setEmail(userData.user.email || "");

      const { data, error } = await supabase.rpc(
        "has_admin_permission",
        { p_permission_key: "view_store_applications" }
      );

      if (error || data !== true) {
        setAuthorized(false);
        setLoading(false);
        return;
      }

      setAuthorized(true);
      setLoading(false);
    }

    verifyAdmin();
  }, [router]);

  if (loading) {
    return <main className="p-8 text-center">Vérification des accès...</main>;
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="rounded-xl bg-white p-8 text-center shadow">
          <h1 className="text-xl font-bold text-red-600">Accès refusé</h1>
          <p className="mt-3 text-slate-600">
            Tu ne disposes pas des autorisations nécessaires.
          </p>
          <Link href="/mon-compte" className="mt-5 inline-block text-yellow-700">
            Retour à mon compte
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="bg-slate-950 px-6 py-6 text-white">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm text-yellow-400">AFRIK'UP</p>
          <h1 className="mt-2 text-2xl font-bold">
            Administration générale
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Connecté : {email}
          </p>
        </div>
      </header>

      <section className="mx-auto max-w-6xl p-6">
        <h2 className="mb-5 text-xl font-bold text-slate-900">
          Espace super administrateur
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link href="/administration/boutiques" className="rounded-xl bg-white p-6 shadow hover:shadow-md">
            <h3 className="font-bold text-slate-900">Demandes de boutiques</h3>
            <p className="mt-2 text-sm text-slate-600">
              Consulter, approuver ou rejeter les demandes.
            </p>
          </Link>

          <div className="rounded-xl bg-white p-6 shadow">
            <h3 className="font-bold text-slate-900">Gestion des vendeurs</h3>
            <p className="mt-2 text-sm text-slate-600">
              Espace de gestion en préparation.
            </p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow">
            <h3 className="font-bold text-slate-900">Gestion des boutiques</h3>
            <p className="mt-2 text-sm text-slate-600">
              Espace de gestion en préparation.
            </p>
          </div>

          <div className="rounded-xl bg-white p-6 shadow">
            <h3 className="font-bold text-slate-900">Administrateurs</h3>
            <p className="mt-2 text-sm text-slate-600">
              Gestion des rôles et permissions.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
