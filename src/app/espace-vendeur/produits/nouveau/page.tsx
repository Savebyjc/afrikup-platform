"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { categories } from "@/lib/categories";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

type ProductType = "physical" | "digital" | "service" | "subscription";

function NouveauProduitContent() {
  const searchParams = useSearchParams();
  const storeId = searchParams.get("store");
  const [productType, setProductType] =
    useState<ProductType>("physical");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSubcategory, setSelectedSubcategory] = useState("");
  const [stock, setStock] = useState(1);

  const [subscriptionMode, setSubscriptionMode] =
    useState("fixed");

  const [duration, setDuration] = useState("30");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");


  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    setMessage("");
    setSaving(true);

    try {
      const name = String(form.get("name") || "").trim();
      const description = String(form.get("description") || "").trim();
      const category =
        selectedCategory && selectedSubcategory
          ? `${selectedCategory} > ${selectedSubcategory}`
          : "";
      const price = Number(form.get("price"));


      const imageFiles = form.getAll("images").filter(
        (file): file is File => file instanceof File && file.size > 0
      );

      const digitalFile = form.get("digital_file");

      const allowedImageTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
      ];

      const digitalFormats: Record<string, string> = {
        pdf: "application/pdf",
        epub: "application/epub+zip",
        zip: "application/zip",
        docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };

      if (imageFiles.length > 5) {
        throw new Error("Vous pouvez ajouter 5 images maximum.");
      }

      for (const file of imageFiles) {
        if (!allowedImageTypes.includes(file.type)) {
          throw new Error("Format d'image non autorisé.");
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error("Chaque image doit faire 5 Mo maximum.");
        }
      }

      let digitalMimeType: string | null = null;
      let digitalExtension: string | null = null;

      if (productType === "digital") {
        if (!(digitalFile instanceof File) || digitalFile.size === 0) {
          throw new Error("Veuillez sélectionner votre fichier numérique.");
        }

        digitalExtension = digitalFile.name.split(".").pop()?.toLowerCase() || "";
        digitalMimeType = digitalFormats[digitalExtension] || null;

        if (!digitalMimeType) {
          throw new Error("Format numérique non autorisé. Formats acceptés : PDF, EPUB, ZIP et DOCX.");
        }

        if (digitalFile.size > 50 * 1024 * 1024) {
          throw new Error("Le fichier numérique ne doit pas dépasser 50 Mo.");
        }
      }

      if (!name || !description || !Number.isSafeInteger(price) || price <= 0) {
        throw new Error("Vérifiez le nom, la description et le prix.");
      }

      if (productType === "physical" &&
          (!Number.isInteger(stock) || stock < 0)) {
        throw new Error("La quantité en stock est invalide.");
      }

      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Vous devez être connecté pour ajouter un produit.");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      if (profileError || profile?.role !== "seller") {
        throw new Error("Votre compte ne possède pas le statut vendeur.");
      }

      if (!storeId) {
        throw new Error("Aucune boutique sélectionnée.");
      }

      const { data: store, error: storeError } = await supabase
        .from("stores")
        .select("id")
        .eq("id", storeId)
        .eq("seller_id", user.id)
        .eq("status", "active")
        .maybeSingle();

      if (storeError || !store) {
        throw new Error("Boutique introuvable, inactive ou non autorisée.");
      }

      const slug = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 120);

      const productData = {
        store_id: store.id,
        name,
        slug: slug || "produit",
        description,
        category: category || null,
        product_type: productType,
        price,
        currency: "XAF",
        stock_quantity: productType === "physical" ? stock : 0,
        subscription_mode: productType === "subscription" ? subscriptionMode : null,
        duration_days: productType === "subscription" ? Number(duration) : null,
      };

      const { data: product, error: insertError } = await supabase
        .from("products")
        .insert(productData)
        .select("id")
        .single();

      if (insertError || !product) {
        if (insertError?.code === "23505") {
          throw new Error("Un produit portant ce nom existe déjà dans votre boutique.");
        }
        throw insertError || new Error("Impossible de créer le produit.");
      }

      const imagePaths: string[] = [];
      const imageUrls: string[] = [];
      let digitalPath: string | null = null;

      try {
        for (let i = 0; i < imageFiles.length; i++) {
          const file = imageFiles[i];
          const extension = file.type === "image/jpeg" ? "jpg"
            : file.type === "image/png" ? "png" : "webp";

          const path = `${user.id}/${store.id}/${product.id}/image-${i + 1}.${extension}`;

          const { error: uploadError } = await supabase.storage
            .from("product-images")
            .upload(path, file, {
              contentType: file.type,
              upsert: false,
            });

          if (uploadError) throw uploadError;

          imagePaths.push(path);

          const { data: publicUrl } = supabase.storage
            .from("product-images")
            .getPublicUrl(path);

          imageUrls.push(publicUrl.publicUrl);
        }

        if (productType === "digital" && digitalFile instanceof File) {
          if (!digitalMimeType || !digitalExtension) {
            throw new Error("Le format du fichier numérique est invalide.");
          }

          digitalPath = `${user.id}/${store.id}/${product.id}/document.${digitalExtension}`;

          const { error: digitalUploadError } = await supabase.storage
            .from("digital-products")
            .upload(digitalPath, digitalFile, {
              contentType: digitalMimeType,
              upsert: false,
            });

          if (digitalUploadError) throw digitalUploadError;
        }

        const { error: updateError } = await supabase
          .from("products")
          .update({
            image_urls: imageUrls,
            digital_file_url: digitalPath,
          })
          .eq("id", product.id);

        if (updateError) throw updateError;

      } catch (uploadError) {
        if (imagePaths.length > 0) {
          await supabase.storage.from("product-images").remove(imagePaths);
        }

        if (digitalPath) {
          await supabase.storage.from("digital-products").remove([digitalPath]);
        }

        throw new Error(
          `Le produit a été créé comme brouillon, mais le transfert des fichiers a échoué : ${
            uploadError instanceof Error ? uploadError.message : "erreur inconnue"
          }`
        );
      }

      formElement.reset();
      setSelectedCategory("");
      setSelectedSubcategory("");
      setProductType("physical");
      setStock(1);
      setMessage("Produit et fichiers enregistrés comme brouillon avec succès.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Une erreur est survenue."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="bg-[#101D35] px-5 py-5 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="text-2xl font-black">
            AFRIK<span className="text-yellow-400">'UP</span>
          </Link>
          <Link href="/espace-vendeur/produits" className="text-sm">
            Retour aux produits
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-3xl font-bold text-[#101D35]">
          Ajouter un produit
        </h1>

        <p className="mt-2 text-slate-600">
          Présentez votre offre aux acheteurs sur AFRIK’UP.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#101D35]">
              1. Type de produit
            </h2>

            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value as ProductType)}
              className="mt-4 w-full rounded-lg border p-3"
            >
              <option value="physical">Produit physique</option>
              <option value="digital">Produit numérique</option>
              <option value="service">Service</option>
              <option value="subscription">Abonnement</option>
            </select>
          </section>

          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#101D35]">
              2. Informations générales
            </h2>

            <label className="mt-5 block text-sm font-semibold">
              Nom du produit *
              <input
                name="name"
                type="text"
                required
                maxLength={150}
                placeholder="Ex. Ordinateur portable HP"
                className="mt-2 w-full rounded-lg border p-3 font-normal"
              />
            </label>

            <label className="mt-5 block text-sm font-semibold">
              Description *
              <textarea
                name="description"
                required
                rows={5}
                maxLength={5000}
                placeholder="Décrivez votre produit ou votre offre..."
                className="mt-2 w-full rounded-lg border p-3 font-normal"
              />
            </label>

            <label className="mt-5 block text-sm font-semibold">
              Catégorie *
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setSelectedSubcategory("");
                }}
                required
                className="mt-2 w-full rounded-lg border p-3 font-normal"
              >
                <option value="">Choisir une catégorie</option>
                {categories.map((category) => (
                  <option key={category.name} value={category.name}>
                    {category.icon} {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="mt-5 block text-sm font-semibold">
              Sous-catégorie *
              <select
                value={selectedSubcategory}
                onChange={(e) => setSelectedSubcategory(e.target.value)}
                required
                disabled={!selectedCategory}
                className="mt-2 w-full rounded-lg border p-3 font-normal disabled:bg-slate-100"
              >
                <option value="">Choisir une sous-catégorie</option>
                {categories
                  .find((category) => category.name === selectedCategory)
                  ?.subcategories.map((subcategory) => (
                    <option key={subcategory} value={subcategory}>
                      {subcategory}
                    </option>
                  ))}
              </select>
            </label>

            <label className="mt-5 block text-sm font-semibold">
              Prix de vente (FCFA) *
              <input
                name="price"
                type="number"
                required
                min="1"
                step="1"
                placeholder="Ex. 25000"
                className="mt-2 w-full rounded-lg border p-3 font-normal"
              />
            </label>
          </section>

          <section className="rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-[#101D35]">
              3. Images du produit
            </h2>

            <p className="mt-2 text-sm text-slate-600">
              Vous pourrez sélectionner plusieurs images.
            </p>

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              name="images"
              multiple
              className="mt-4 block w-full rounded-lg border p-3 text-sm"
            />
          </section>

          {productType === "physical" && (
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-[#101D35]">
                4. Gestion du stock
              </h2>

              <label className="mt-5 block text-sm font-semibold">
                Quantité disponible *
                <div className="mt-3 flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setStock((q) => Math.max(0, q - 1))}
                    disabled={stock === 0}
                    className="h-12 w-12 rounded-lg border border-slate-300 bg-slate-100 text-2xl font-bold disabled:opacity-40"
                    aria-label="Diminuer la quantité"
                  >
                    −
                  </button>

                  <span className="min-w-12 text-center text-2xl font-bold">
                    {stock}
                  </span>

                  <button
                    type="button"
                    onClick={() => setStock((q) => q + 1)}
                    className="h-12 w-12 rounded-lg bg-[#101D35] text-2xl font-bold text-white"
                    aria-label="Augmenter la quantité"
                  >
                    +
                  </button>

                  <span className="text-sm font-normal text-slate-500">
                    unité(s) disponible(s)
                  </span>
                </div>
              </label>
            </section>
          )}

          {productType === "digital" && (
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-[#101D35]">
                4. Fichier numérique
              </h2>

              <p className="mt-2 text-sm text-slate-600">
                Le fichier sera conservé dans un espace privé.
              </p>

              <input
                type="file"
                name="digital_file"
                accept=".pdf,.epub,.zip,.docx"
                className="mt-4 block w-full rounded-lg border p-3 text-sm"
              />
            </section>
          )}

          {productType === "subscription" && (
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-[#101D35]">
                4. Configuration de l'abonnement
              </h2>

              <label className="mt-5 block text-sm font-semibold">
                Mode d'abonnement
                <select
                  value={subscriptionMode}
                  onChange={(e) => setSubscriptionMode(e.target.value)}
                  className="mt-2 w-full rounded-lg border p-3 font-normal"
                >
                  <option value="fixed">Durée fixe</option>
                  <option value="recurring">Renouvellement automatique</option>
                </select>
              </label>

              <label className="mt-5 block text-sm font-semibold">
                Durée
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="mt-2 w-full rounded-lg border p-3 font-normal"
                >
                  <option value="7">7 jours</option>
                  <option value="30">30 jours</option>
                  <option value="90">3 mois</option>
                  <option value="180">6 mois</option>
                  <option value="365">1 an</option>
                </select>
              </label>

              {subscriptionMode === "recurring" && (
                <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  Le renouvellement automatique sera activé après
                  l'intégration d'un système de paiement récurrent.
                </p>
              )}
            </section>
          )}

          <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
            <p className="font-semibold text-[#101D35]">
              Validation AFRIK’UP
            </p>
            <p className="mt-2 text-sm text-slate-600">
              Après sa création, votre produit sera enregistré comme
              brouillon. Vous pourrez ensuite le soumettre à l'équipe
              AFRIK’UP pour validation avant publication.
            </p>
          </div>

          {message && (
            <p role="status" className="rounded-lg bg-blue-50 p-4 text-sm text-[#101D35]">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-[#101D35] px-6 py-4 font-bold text-white disabled:opacity-60"
          >
            {saving ? "Enregistrement..." : "Enregistrer comme brouillon"}
          </button>
        </form>
      </div>
    </main>
  );
}


export default function NouveauProduit() {
  return (
    <Suspense fallback={<p className="p-8 text-center">Chargement du formulaire...</p>}>
      <NouveauProduitContent />
    </Suspense>
  );
}
