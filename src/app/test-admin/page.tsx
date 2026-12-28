"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const permissions = [
  { key: "view_store_applications", label: "Consulter les demandes de boutiques" },
  { key: "approve_stores", label: "Approuver les boutiques" },
  { key: "reject_stores", label: "Rejeter les demandes" },
  { key: "manage_sellers", label: "Gérer les vendeurs" },
  { key: "suspend_stores", label: "Suspendre les boutiques" },
];

export default function TestAdmin() {
  const [email, setEmail] = useState("");
  const [results, setResults] = useState<{ key: string; label: string; allowed: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function checkPermissions() {
      const { data: userData, error: userError } = await supabase.auth.getUser();

      if (userError || !userData.user) {
        setError("Aucun utilisateur connecté. Connecte-toi d'abord.");
        setLoading(false);
        return;
      }

      setEmail(userData.user.email || "");

      const checks = await Promise.all(
        permissions.map(async (permission) => {
          const { data, error } = await supabase.rpc(
            "has_admin_permission",
            { p_permission_key: permission.key }
          );

          return {
            key: permission.key,
            label: permission.label,
            allowed: !error && data === true,
          };
        })
      );

      setResults(checks);
      setLoading(false);
    }

    checkPermissions();
  }, []);

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="mb-3 text-2xl font-bold text-slate-900">
          Diagnostic administrateur
        </h1>

        <p className="mb-6 text-sm text-slate-600">
          Compte connecté : <strong>{email || "Vérification..."}</strong>
        </p>

        {loading && <p>Vérification des autorisations...</p>}

        {error && (
          <p className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>
        )}

        {!loading && results.length > 0 && (
          <div className="space-y-4">
            {results.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 border-b pb-3"
              >
                <span className="text-sm text-slate-700">{item.label}</span>
                <strong className={item.allowed ? "text-green-600" : "text-red-600"}>
                  {item.allowed ? "AUTORISÉ" : "NON AUTORISÉ"}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
