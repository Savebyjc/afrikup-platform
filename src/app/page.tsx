"use client";

import { useState } from "react";
import Link from "next/link";

const categories = [
  { icon: "📱", name: "Électronique" },
  { icon: "👗", name: "Mode & Beauté" },
  { icon: "🏠", name: "Maison" },
  { icon: "📚", name: "Livres numériques" },
  { icon: "💻", name: "Formations" },
  { icon: "🛠️", name: "Services" },
  { icon: "🌾", name: "Agriculture" },
  { icon: "🚗", name: "Automobile" },
];

const products = [
  {
    name: "Smartphone Android",
    category: "Électronique",
    price: "85 000",
    location: "Douala",
    icon: "📱",
    tag: "Populaire",
  },
  {
    name: "La Bible des mécanismes de l'argent",
    category: "Livre numérique",
    price: "5 000",
    location: "Numérique",
    icon: "📘",
    tag: "Digital",
  },
  {
    name: "Formation en marketing digital",
    category: "Formation",
    price: "15 000",
    location: "Numérique",
    icon: "🎓",
    tag: "Formation",
  },
  {
    name: "Ordinateur portable",
    category: "Informatique",
    price: "180 000",
    location: "Yaoundé",
    icon: "💻",
    tag: "Offre",
  },
];

export default function Home() {
  const [search, setSearch] = useState("");

  const filteredProducts = products.filter((product) =>
    product.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">

      {/* HEADER */}
      <header className="bg-[#101D35] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5">

          <a href="/" className="text-2xl font-black tracking-wide">
            AFRIK<span className="text-yellow-400">'UP</span>
          </a>

          <nav className="hidden items-center gap-8 text-sm md:flex">
            <a href="#categories" className="hover:text-yellow-400">
              Catégories
            </a>
            <a href="#produits" className="hover:text-yellow-400">
              Produits
            </a>
            <a href="#vendeurs" className="hover:text-yellow-400">
              Vendre
            </a>
            <a href="#ia" className="hover:text-yellow-400">
              Intelligence IA
            </a>
          </nav>

          <div className="flex gap-2">
            <Link href="/connexion" className="rounded-lg px-3 py-2 text-sm hover:bg-white/10">
              Connexion
            </Link>
            <Link href="/inscription" className="rounded-lg bg-yellow-400 px-3 py-2 text-sm font-bold text-[#101D35]">
              Inscription
            </Link>
          </div>

        </div>
      </header>

      {/* HERO */}
      <section className="bg-[#101D35] px-5 pb-20 pt-12 text-center text-white">

        <div className="mx-auto max-w-4xl">

          <span className="inline-block rounded-full border border-yellow-400/40 px-4 py-2 text-sm text-yellow-300">
            🌍 La marketplace nouvelle génération
          </span>

          <h1 className="mt-8 text-4xl font-black leading-tight md:text-6xl">
            Tout ce que vous cherchez,
            <span className="block text-yellow-400">
              au même endroit.
            </span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-gray-300 md:text-lg">
            Achetez, vendez et développez votre activité.
            AFRIK’UP connecte les vendeurs et les acheteurs
            grâce à une marketplace intelligente.
          </p>

          {/* SEARCH */}
          <div className="mx-auto mt-10 flex max-w-2xl flex-col gap-2 rounded-xl bg-white p-2 sm:flex-row">

            <input
              type="search"
              placeholder="Que recherchez-vous aujourd'hui ?"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-w-0 flex-1 px-4 py-3 text-gray-900 outline-none"
            />

            <button
              onClick={() =>
                document.getElementById("produits")?.scrollIntoView({
                  behavior: "smooth",
                })
              }
              className="rounded-lg bg-yellow-400 px-8 py-3 font-bold text-[#101D35] hover:bg-yellow-300"
            >
              Rechercher
            </button>

          </div>

          <p className="mt-5 text-sm text-gray-400">
            Produits physiques • Produits numériques • Services • Formations
          </p>

        </div>
      </section>

      {/* CATEGORIES */}
      <section id="categories" className="mx-auto max-w-7xl px-5 py-16">

        <div className="mb-8">
          <h2 className="text-2xl font-black text-[#101D35] md:text-3xl">
            Explorez nos catégories
          </h2>
          <p className="mt-2 text-gray-500">
            Découvrez des milliers de possibilités.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">

          {categories.map((category) => (
            <button
              key={category.name}
              className="rounded-xl border border-gray-200 bg-white p-6 text-center transition hover:-translate-y-1 hover:border-yellow-400 hover:shadow-lg"
            >
              <span className="text-4xl">{category.icon}</span>
              <p className="mt-3 font-bold text-[#101D35]">
                {category.name}
              </p>
            </button>
          ))}

        </div>
      </section>

      {/* PRODUCTS */}
      <section id="produits" className="bg-white px-5 py-16">

        <div className="mx-auto max-w-7xl">

          <div className="mb-8 flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-black text-[#101D35] md:text-3xl">
                Découvrez nos produits
              </h2>
              <p className="mt-2 text-gray-500">
                Des offres à découvrir sur AFRIK’UP.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">

            {filteredProducts.map((product) => (

              <article
                key={product.name}
                className="overflow-hidden rounded-xl border border-gray-200 transition hover:shadow-xl"
              >

                <div className="relative flex h-48 items-center justify-center bg-gray-100">
                  <span className="text-7xl">{product.icon}</span>

                  <span className="absolute left-3 top-3 rounded-full bg-yellow-400 px-3 py-1 text-xs font-bold text-[#101D35]">
                    {product.tag}
                  </span>
                </div>

                <div className="p-5">

                  <p className="text-xs text-gray-500">
                    {product.category}
                  </p>

                  <h3 className="mt-2 min-h-12 font-bold text-[#101D35]">
                    {product.name}
                  </h3>

                  <p className="mt-3 text-xl font-black text-[#101D35]">
                    {product.price} FCFA
                  </p>

                  <p className="mt-2 text-sm text-gray-500">
                    📍 {product.location}
                  </p>

                  <button className="mt-5 w-full rounded-lg bg-[#101D35] py-3 font-bold text-white hover:bg-yellow-500 hover:text-[#101D35]">
                    Découvrir
                  </button>

                </div>
              </article>

            ))}

          </div>

          {filteredProducts.length === 0 && (
            <p className="py-10 text-center text-gray-500">
              Aucun produit trouvé.
            </p>
          )}

        </div>
      </section>

      {/* SELLERS */}
      <section id="vendeurs" className="bg-gray-100 px-5 py-16">

        <div className="mx-auto max-w-5xl rounded-2xl bg-[#101D35] p-8 text-center text-white md:p-14">

          <span className="text-5xl">🏪</span>

          <h2 className="mt-5 text-3xl font-black">
            Développez votre activité avec AFRIK’UP
          </h2>

          <p className="mx-auto mt-5 max-w-2xl text-gray-300">
            Créez votre boutique, commercialisez vos produits et
            bénéficiez d'outils intelligents pour trouver davantage
            de clients.
          </p>

          <button className="mt-8 rounded-lg bg-yellow-400 px-8 py-4 font-bold text-[#101D35]">
            Devenir vendeur
          </button>

        </div>
      </section>

      {/* AI */}
      <section id="ia" className="px-5 py-16">

        <div className="mx-auto max-w-5xl text-center">

          <span className="text-5xl">🤖</span>

          <h2 className="mt-5 text-3xl font-black text-[#101D35]">
            Le commerce entre dans une nouvelle ère.
          </h2>

          <p className="mx-auto mt-5 max-w-2xl leading-relaxed text-gray-600">
            Grâce à ses futurs agents commerciaux IA, AFRIK’UP
            aidera les vendeurs à identifier des prospects,
            promouvoir leurs produits et développer leurs ventes.
          </p>

          <span className="mt-6 inline-block rounded-full bg-green-100 px-5 py-2 text-sm font-bold text-green-800">
            Intelligence artificielle au cœur du commerce
          </span>

        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-[#101D35] px-5 py-10 text-center text-white">

        <h2 className="text-2xl font-black">
          AFRIK<span className="text-yellow-400">'UP</span>
        </h2>

        <p className="mt-3 text-sm text-gray-400">
          Une marketplace. Des opportunités. Un continent.
        </p>

        <p className="mt-8 border-t border-white/10 pt-6 text-xs text-gray-500">
          © 2026 AFRIK’UP. Tous droits réservés.
        </p>

      </footer>

    </main>
  );
}