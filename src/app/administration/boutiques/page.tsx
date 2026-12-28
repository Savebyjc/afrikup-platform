"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Application = {
  id: string;
  seller_id: string;
  name: string;
  slug: string;
  description: string | null;
  country: string;
  city: string | null;
  status: string;
  created_at: string;
};

export default function GestionBoutiques() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [processing, setProcessing] = useState("");

  async function loadApplications() {
    setLoading(true);
    setError("");

    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
      setError("Tu dois être connecté pour accéder à cette page.");
      setLoading(false);
      return;
    }

    const { data: permission, error: permissionError } = await supabase.rpc(
      "has_admin_permission",
      { p_permission_key: "view_store_applications" }
    );

    if (permissionError || permission !== true) {
      setError("Tu ne disposes pas des autorisations nécessaires.");
      setLoading(false);
      return;
    }

    const { data, error: fetchError } = await supabase.rpc(
      "get_store_applications"
    );

    if (fetchError) {
      setError("Impossible de charger les demandes de boutiques.");
      setLoading(false);
      return;
    }

    setApplications((data || []) as Application[]);
    setLoading(false);
  }

  async function approveApplication(id: string) {
    const confirmed = window.confirm(
      "Confirmer l'approbation de cette demande ? La boutique sera créée et activée."
    );

    if (!confirmed) return;

    setProcessing(id);
    setError("");
    setMessage("");

    const { error } = await supabase.rpc("approve_store_application", {
      p_application_id: id,
    });

    setProcessing("");

    if (error) {
      setError(error.message);
      return;
    }

    setMessage("Demande approuvée. La boutique a été créée et activée.");
    await loadApplications();
  }

  async function rejectApplication(id: string) {
    const reason = window.prompt(
      "Indique le motif du rejet de cette demande :"
    );

    if (!reason || !reason.trim()) return;

    setProcessing(id);
    setError("");
    setMessage("");

    const { error } = await supabase.rpc("reject_store_application", {
      p_application_id: id,
      p_rejection_reason: reason.trim(),
    });

    setProcessing("");

    if (error) {
      setError(error.message);
      return;
    }

    setMessage("La demande a été rejetée.");
    await loadApplications();
  }

  useEffect(() => {
    loadApplications();
  }, []);

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <a href="/administration" className="text-sm font-semibold text-yellow-700">
            ← Retour à l'administration
          </a>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            Demandes d'ouverture de boutiques
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Consulte et traite les candidatures des futurs vendeurs AFRIK'UP.
          </p>
        </header>

        {error && (
          <div className="mb-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-5 rounded-lg bg-green-50 p-4 text-sm text-green-700">
            {message}
          </div>
        )}

        {loading ? (
          <p className="rounded-xl bg-white p-6">Chargement des demandes...</p>
        ) : applications.length === 0 && !error ? (
          <div className="rounded-xl bg-white p-8 text-center shadow">
            <h2 className="font-bold text-slate-800">
              Aucune demande en attente
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Les nouvelles candidatures apparaîtront ici.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {applications.map((application) => (
              <article
                key={application.id}
                className="rounded-xl bg-white p-6 shadow"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      {application.name}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Identifiant vendeur : {application.seller_id}
                    </p>
                  </div>

                  <span className="rounded-full bg-yellow-100 px-3 py-1 text-sm font-semibold text-yellow-800">
                    {application.status}
                  </span>
                </div>

                <div className="mt-5 grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
                  <p><strong>Adresse de boutique :</strong> {application.slug}</p>
                  <p><strong>Pays :</strong> {application.country}</p>
                  <p><strong>Ville :</strong> {application.city || "Non précisée"}</p>
                  <p>
                    <strong>Date :</strong>{" "}
                    {new Date(application.created_at).toLocaleDateString("fr-FR")}
                  </p>
                </div>

                <div className="mt-4">
                  <h3 className="font-semibold text-slate-800">Description</h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">
                    {application.description || "Aucune description fournie."}
                  </p>
                </div>

                {application.status === "pending" && (
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      onClick={() => approveApplication(application.id)}
                      disabled={processing === application.id}
                      className="rounded-lg bg-green-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Approuver
                    </button>

                    <button
                      onClick={() => rejectApplication(application.id)}
                      disabled={processing === application.id}
                      className="rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Rejeter
                    </button>
                  </div>
                )}

                {processing === application.id && (
                  <p className="mt-3 text-sm text-slate-500">
                    Traitement en cours...
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
