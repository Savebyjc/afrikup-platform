"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  store_id: string;
  store_name: string;
  store_slug: string;
  store_city: string | null;
  seller_name: string | null;
  seller_phone: string | null;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  product_type: string;
  price: number;
  currency: string;
  stock_quantity: number | null;
  image_urls: string[] | null;
  status: string;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const statuses = ["all", "pending", "active", "rejected", "suspended", "draft"];

export default function AdministrationProduits() {
  const [products, setProducts] = useState<Product[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    async function loadProducts() {
      const { data: sessionData } = await supabase.auth.getSession();

      if (!sessionData.session) {
        window.location.href = "/connexion";
        return;
      }

      const { data: allowed, error: permissionError } = await supabase.rpc(
        "has_admin_permission",
        { p_permission_key: "view_products" }
      );

      if (permissionError || !allowed) {
        setError("Accès réservé aux administrateurs autorisés.");
        setLoading(false);
        return;
      }

      const { data, error: productsError } = await supabase.rpc(
        "get_products_moderation_details"
      );

      if (productsError) {
        setError(productsError.message);
      } else {
        setProducts((data || []) as Product[]);
      }

      setLoading(false);
    }

    loadProducts();
  }, []);

  async function moderateProduct(
    productId: string,
    action: "approve" | "reject" | "suspend"
  ) {
    let rejectionReason = "";
    let suspensionReason = "";

    if (action === "reject") {
      rejectionReason = window.prompt("Indiquez le motif du rejet :")?.trim() || "";
      if (!rejectionReason) {
        setMessage("Le rejet a été annulé : un motif est obligatoire.");
        return;
      }
    } else if (action === "suspend") {
      suspensionReason = window.prompt("Indiquez le motif obligatoire de la suspension :")?.trim() || "";
      if (!suspensionReason) {
        setMessage("La suspension a été annulée : un motif est obligatoire.");
        return;
      }
      if (!window.confirm("Confirmer la suspension de ce produit ?")) return;
    } else {
      if (!window.confirm("Confirmer la publication de ce produit ?")) return;
    }

    setBusyId(productId);
    setMessage("");
    setError("");

    const rpcName =
      action === "approve"
        ? "approve_product"
        : action === "reject"
          ? "reject_product"
          : "suspend_product";

    const args =
      action === "reject"
        ? { p_product_id: productId, p_rejection_reason: rejectionReason }
        : action === "suspend"
          ? { p_product_id: productId, p_suspension_reason: suspensionReason }
          : { p_product_id: productId };

    const { error: actionError } = await supabase.rpc(rpcName, args);

    if (actionError) {
      setError(actionError.message);
      setBusyId("");
      return;
    }

    const { data, error: refreshError } = await supabase.rpc(
      "get_products_moderation_details"
    );

    if (refreshError) {
      setError("Action effectuée, mais actualisation impossible : " + refreshError.message);
    } else {
      setProducts((data || []) as Product[]);
      setMessage("La décision a été enregistrée avec succès.");
    }

    setBusyId("");
  }

  const filteredProducts =
    filter === "all"
      ? products
      : products.filter((product) => product.status === filter);

  const formatPrice = (price: number, currency: string) =>
    new Intl.NumberFormat("fr-FR").format(price) + " " + currency;

  const statusLabels: Record<string, string> = {
    pending: "En attente",
    active: "Actif",
    rejected: "Rejeté",
    suspended: "Suspendu",
    draft: "Brouillon",
  };

  return (
    <main style={{ padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <Link href="/administration">← Retour à l'administration</Link>

      <h1 style={{ fontSize: 28, fontWeight: "bold", marginTop: 24 }}>
        Gestion des produits
      </h1>

      <p style={{ color: "#64748b", marginTop: 8 }}>
        Consultez et modérez les produits des boutiques AFRIK'UP.
      </p>

      {message && <p style={{ marginTop: 16, color: "#15803d" }}>{message}</p>}

      {loading ? (
        <p style={{ marginTop: 24 }}>Chargement des produits...</p>
      ) : error ? (
        <p style={{ marginTop: 24, color: "red" }}>{error}</p>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 24 }}>
            {statuses.map((status) => (
              <button
                key={status}
                onClick={() => setFilter(status)}
                style={{
                  padding: "9px 14px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  background: filter === status ? "#172554" : "white",
                  color: filter === status ? "white" : "#172554",
                  cursor: "pointer",
                }}
              >
                {status === "all" ? "Tous" : statusLabels[status]}
                {status === "all"
                  ? ` (${products.length})`
                  : ` (${products.filter((p) => p.status === status).length})`}
              </button>
            ))}
          </div>

          <div style={{ marginTop: 24 }}>
            {filteredProducts.length === 0 ? (
              <p>Aucun produit dans cette catégorie.</p>
            ) : (
              filteredProducts.map((product) => (
                <article
                  key={product.id}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    padding: 16,
                    marginBottom: 14,
                    background: "white",
                  }}
                >
                  <h2 style={{ fontSize: 19, fontWeight: "bold" }}>
                    {product.name}
                  </h2>

                  <p style={{ marginTop: 6 }}>
                    Prix : {formatPrice(product.price, product.currency)}
                  </p>

                  <p>Catégorie : {product.category || "Non renseignée"}</p>
                  <p>Type : {product.product_type}</p>
                  <p>Boutique : {product.store_name}</p>
                  <p>Ville : {product.store_city || "Non renseignée"}</p>
                  <p>Vendeur : {product.seller_name || "Non renseigné"}</p>
                  <p>Téléphone : {product.seller_phone || "Non renseigné"}</p>
                  <p>
                    Statut : <strong>{statusLabels[product.status] || product.status}</strong>
                  </p>

                  {product.status === "pending" && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "approve")}
                        style={{ padding: "9px 14px", background: "#15803d", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Approuver
                      </button>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "reject")}
                        style={{ padding: "9px 14px", background: "#b91c1c", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Rejeter
                      </button>
                    </div>
                  )}

                  {product.status === "active" && (
                    <div style={{ marginTop: 16 }}>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "suspend")}
                        style={{ padding: "9px 14px", background: "#b45309", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Suspendre
                      </button>
                    </div>
                  )}

                  {product.status === "pending" && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "approve")}
                        style={{ padding: "9px 14px", background: "#15803d", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Approuver
                      </button>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "reject")}
                        style={{ padding: "9px 14px", background: "#b91c1c", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Rejeter
                      </button>
                    </div>
                  )}

                  {product.status === "active" && (
                    <div style={{ marginTop: 16 }}>
                      <button
                        disabled={busyId === product.id}
                        onClick={() => moderateProduct(product.id, "suspend")}
                        style={{ padding: "9px 14px", background: "#b45309", color: "white", border: 0, borderRadius: 8 }}
                      >
                        Suspendre
                      </button>
                    </div>
                  )}

                  {product.description && (
                    <p style={{ marginTop: 8 }}>{product.description}</p>
                  )}

                  {product.rejection_reason && (
                    <p style={{ color: "#b91c1c", marginTop: 8 }}>
                      Motif du rejet : {product.rejection_reason}
                    </p>
                  )}

                  <p style={{ color: "#64748b", fontSize: 13, marginTop: 8 }}>
                    Créé le : {new Date(product.created_at).toLocaleDateString("fr-FR")}
                  </p>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </main>
  );
}
