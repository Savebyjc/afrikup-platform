"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const permissions = [
  "view_products",
  "approve_products",
  "reject_products",
  "suspend_products",
];

export default function TestProduitsAdmin() {
  const [results, setResults] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkPermissions() {
      const { data: sessionData } = await supabase.auth.getSession();

      if (!sessionData.session) {
        setResults({ Connexion: "Aucune session connectée" });
        setLoading(false);
        return;
      }

      const checks: Record<string, string> = {};

      for (const permission of permissions) {
        const { data, error } = await supabase.rpc(
          "has_admin_permission",
          { p_permission_key: permission }
        );

        checks[permission] = error
          ? `ERREUR : ${error.message}`
          : data
            ? "AUTORISÉ"
            : "REFUSÉ";
      }

      setResults(checks);
      setLoading(false);
    }

    checkPermissions();
  }, []);

  return (
    <main style={{ padding: 24, fontFamily: "Arial" }}>
      <h1>Vérification des droits administrateur</h1>

      {loading ? (
        <p>Vérification en cours...</p>
      ) : (
        Object.entries(results).map(([permission, result]) => (
          <p key={permission}>
            <strong>{permission} :</strong> {result}
          </p>
        ))
      )}
    </main>
  );
}
