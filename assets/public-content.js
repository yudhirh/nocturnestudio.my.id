(() => {
  const mediaUrl = (id) => `/api/media/${encodeURIComponent(id)}`;

  function sortPersonas(personas) {
    const featuredOrder = ["elegant-one", "sunshine-girl", "mysterious-one"];
    return [...personas].sort((a, b) => {
      const aIndex = featuredOrder.indexOf(a.slug);
      const bIndex = featuredOrder.indexOf(b.slug);
      if (aIndex !== -1 || bIndex !== -1) {
        return (aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex)
          - (bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex);
      }
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }

  function renderPersonas(personas, media) {
    const grid = document.querySelector(".persona-grid");
    const fallbackCards = [...grid.querySelectorAll(".persona-card")];
    if (!personas.length || !fallbackCards.length) return;

    const cards = sortPersonas(personas).map((persona, index) => {
      const fallback = fallbackCards.find((card) => card.dataset.personaSlug === persona.slug)
        || fallbackCards[index % fallbackCards.length];
      const card = fallback.cloneNode(true);
      const image = card.querySelector(".persona-image img");
      const featuredAsset = media.find((asset) => asset.persona_id === persona.id);

      card.dataset.personaSlug = persona.slug || "";
      card.querySelector(".persona-number").textContent = `NO. ${String(index + 1).padStart(2, "0")}`;
      card.querySelector(".persona-type h3").textContent = persona.name || "Untitled persona";
      if (persona.tagline) card.querySelector(".persona-type span").textContent = persona.tagline;
      if (persona.bio) card.querySelector(".persona-copy p").textContent = persona.bio;
      card.querySelector(".persona-copy span").textContent = "Active persona";

      if (featuredAsset) {
        image.src = mediaUrl(featuredAsset.id);
        image.alt = featuredAsset.title || persona.name || "Published persona artwork";
      }

      return card;
    });

    grid.replaceChildren(...cards);
  }

  function renderGallery(media) {
    const grid = document.querySelector(".gallery-grid");
    const template = grid?.querySelector(".gallery-item");
    if (!grid || !template || !media.length) return;

    const items = media.slice(0, 4).map((asset, index) => {
      const card = template.cloneNode(true);
      const image = card.querySelector("img");
      image.src = mediaUrl(asset.id);
      image.alt = asset.description || asset.title || "Published Nocturne Studio artwork";
      image.loading = "lazy";
      card.querySelector(".gallery-caption h3").textContent = asset.title || "Untitled study";
      card.querySelector(".gallery-caption span").textContent =
        `${asset.category || "Artwork"} / ${String(index + 1).padStart(3, "0")}`;
      return card;
    });

    grid.replaceChildren(...items);

    const heroImage = document.querySelector(".hero-photo img");
    if (heroImage) {
      heroImage.src = mediaUrl(media[0].id);
      heroImage.alt = media[0].title || "Published Nocturne Studio artwork";
    }
  }

  async function loadPublishedContent() {
    try {
      const response = await fetch("/api/public/content", {
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const content = await response.json();
      if (!Array.isArray(content.personas) || !Array.isArray(content.media)) {
        throw new Error("The public content response was invalid.");
      }

      renderPersonas(content.personas, content.media);
      renderGallery(content.media);
    } catch (error) {
      console.error("Could not load published public content; keeping the static page.", error);
    }
  }

  void loadPublishedContent();
})();
