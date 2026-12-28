"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Store = {
id: string;
name: string;
slug: string;
status: string;
country: string;
city: string | null;
};

type StoreApplication = {
id: string;
name: string;
slug: string;
status: string;
country: string;
city: string | null;
rejection_reason: string | null;
created_at: string;
};

export default function EspaceVendeur() {
const router = useRouter();

const [stores, setStores] = useState<Store[]>([]);
const [applications, setApplications] = useState<StoreApplication[]>([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState("");

useEffect(() => {
async function loadSellerSpace() {
const {
data: { user },
error: authError,
} = await supabase.auth.getUser();

  if (authError || !user) {
    router.replace("/connexion");
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profileError || profile?.role !== "seller") {
    router.replace("/mon-compte");
    return;
  }

  const { data: storeData, error: storeError } = await supabase
    .from("stores")
    .select("id, name, slug, status, country, city")
    .eq("seller_id", user.id)
    .order("created_at", { ascending: false });

  if (storeError) {
    setError("Impossible de charger vos boutiques.");
  } else {
    setStores(storeData || []);
  }

  const { data: applicationData, error: applicationError } =
    await supabase
      .from("store_applications")
      .select(
        "id, name, slug, status, country, city, rejection_reason, created_at"
      )
      .eq("seller_id", user.id)
      .in("status", ["pending", "rejected"])
      .order("created_at", { ascending: false });

  if (applicationError) {
    setError(
      "Impossible de charger vos demandes de boutiques."
    );
  } else {
    setApplications(applicationData || []);
  }

  setLoading(false);
}

loadSellerSpace();

}, [router]);

const pendingApplications = applications.filter(
(application) => application.status === "pending"
);

const rejectedApplications = applications.filter(
(application) => application.status === "rejected"
);

if (loading) {
return (
<main className="flex min-h-screen items-center justify-center bg-slate-100">
<p className="text-slate-700">
Chargement de votre espace vendeur...
</p>
</main>
);
}

return (
<main className="min-h-screen bg-slate-100">
<header className="bg-[#101D35] px-6 py-5 text-white">
<div className="mx-auto flex max-w-6xl items-center justify-between">
<Link href="/" className="text-2xl font-black">
AFRIK<span className="text-yellow-400">'UP</span>
</Link>

      <button
        onClick={async () => {
          await supabase.auth.signOut();
          router.replace("/connexion");
        }}
        className="rounded-lg border border-white/30 px-4 py-2 text-sm"
      >
        Déconnexion
      </button>
    </div>
  </header>

  <div className="mx-auto max-w-6xl px-4 py-10">
    <p className="text-sm text-slate-500">
      Espace professionnel
    </p>

    <h1 className="mt-2 text-3xl font-bold text-[#101D35]">
      Tableau de bord vendeur
    </h1>

    {error && (
      <div className="mt-6 rounded-xl bg-red-50 p-5 text-red-700">
        {error}
      </div>
    )}

    {/* BOUTIQUES ACTIVES */}
    <section className="mt-8">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-[#101D35]">
          Mes boutiques actives ({stores.filter((s) => s.status === "active").length})
        </h2>

        <Link
          href="/ouvrir-boutique"
          className="rounded-lg bg-[#101D35] px-4 py-2 text-sm font-semibold text-white"
        >
          + Nouvelle boutique
        </Link>
      </div>

      {stores.filter((store) => store.status === "active").length > 0 ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {stores
            .filter((store) => store.status === "active")
            .map((store) => (
              <article
                key={store.id}
                className="rounded-2xl bg-white p-6 shadow-sm"
              >
                <h3 className="text-xl font-bold text-[#101D35]">
                  {store.name}
                </h3>

                <p className="mt-2 text-sm text-slate-600">
                  Adresse : /boutique/{store.slug}
                </p>

                <p className="mt-2 text-sm text-slate-600">
                  Localisation : {store.city || "Ville non renseignée"},{" "}
                  {store.country}
                </p>

                <span className="mt-4 inline-block rounded-full bg-green-100 px-3 py-1 text-sm font-semibold text-green-700">
                  Boutique active
                </span>

                <div className="mt-5">
                  <Link
                    href={`/espace-vendeur/produits?store=${store.id}`}
                    className="inline-block rounded-lg bg-[#101D35] px-4 py-2 text-sm font-semibold text-white"
                  >
                    Gérer les produits →
                  </Link>
                </div>
              </article>
            ))}
        </div>
      ) : (
        <div className="mt-5 rounded-xl bg-white p-6 shadow-sm">
          <p className="text-slate-600">
            Vous n'avez pas encore de boutique active.
          </p>
        </div>
      )}
    </section>

    {/* DEMANDES EN ATTENTE */}
    <section className="mt-10">
      <h2 className="text-xl font-bold text-[#101D35]">
        Demandes en attente ({pendingApplications.length})
      </h2>

      {pendingApplications.length > 0 ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {pendingApplications.map((application) => (
            <article
              key={application.id}
              className="rounded-2xl border border-yellow-200 bg-white p-6 shadow-sm"
            >
              <h3 className="text-xl font-bold text-[#101D35]">
                {application.name}
              </h3>

              <p className="mt-2 text-sm text-slate-600">
                Localisation : {application.city || "Ville non renseignée"},{" "}
                {application.country}
              </p>

              <span className="mt-4 inline-block rounded-full bg-yellow-100 px-3 py-1 text-sm font-semibold text-yellow-800">
                En attente de validation
              </span>

              <p className="mt-3 text-sm text-slate-500">
                Votre demande est en cours d'examen par AFRIK'UP.
              </p>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 rounded-xl bg-white p-6 shadow-sm">
          <p className="text-slate-600">
            Aucune demande de boutique en attente.
          </p>
        </div>
      )}
    </section>

    {/* DEMANDES REJETEES */}
    <section className="mt-10">
      <h2 className="text-xl font-bold text-[#101D35]">
        Demandes rejetées ({rejectedApplications.length})
      </h2>

      {rejectedApplications.length > 0 ? (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {rejectedApplications.map((application) => (
            <article
              key={application.id}
              className="rounded-2xl border border-red-200 bg-white p-6 shadow-sm"
            >
              <h3 className="text-xl font-bold text-[#101D35]">
                {application.name}
              </h3>

              <span className="mt-4 inline-block rounded-full bg-red-100 px-3 py-1 text-sm font-semibold text-red-700">
                Demande rejetée
              </span>

              <div className="mt-4 rounded-lg bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-800">
                  Motif du rejet :
                </p>

                <p className="mt-1 text-sm text-red-700">
                  {application.rejection_reason ||
                    "Aucun motif détaillé n'a été communiqué."}
                </p>
              </div>

              <Link
                href="/ouvrir-boutique"
                className="mt-5 inline-block rounded-lg bg-[#101D35] px-4 py-2 text-sm font-semibold text-white"
              >
                Soumettre une nouvelle demande →
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-5 rounded-xl bg-white p-6 shadow-sm">
          <p className="text-slate-600">
            Aucune demande rejetée.
          </p>
        </div>
      )}
    </section>

    <div className="mt-10">
      <Link
        href="/mon-compte"
        className="font-semibold text-[#101D35]"
      >
        ← Retour à mon compte
      </Link>
    </div>
  </div>
</main>

);
}