(() => {
  const mediaUrl = (id) => `/api/media/${encodeURIComponent(id)}`;
  const mediaPreviewUrl = (id) => `${mediaUrl(id)}/preview`;
  const personaDisplayNames = {
    "elegant-one": "The Velvet Authority",
    "sunshine-girl": "The Quiet Paradox"
  };

  function makePreviewInteractive(image, asset) {
    image.dataset.previewId = asset.id;
    image.setAttribute("role", "button");
    image.tabIndex = 0;
    image.setAttribute("aria-haspopup", "dialog");
    image.setAttribute("aria-label", `View ${asset.title || "artwork"} preview`);
  }

  function displayPersonaName(persona) {
    return personaDisplayNames[persona.slug] || persona.name || "Untitled persona";
  }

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
      const hasMatchingFallback = fallback.dataset.personaSlug === persona.slug;
      const card = fallback.cloneNode(true);
      const image = card.querySelector(".persona-image img");
      const featuredAsset = media.find((asset) => asset.persona_id === persona.id);
      const personaName = displayPersonaName(persona);

      card.dataset.personaSlug = persona.slug || "";
      card.querySelector(".persona-number").textContent = `NO. ${String(index + 1).padStart(2, "0")}`;
      card.querySelector(".persona-type h3").textContent = personaName;
      if (persona.tagline) card.querySelector(".persona-type span").textContent = persona.tagline;
      if (persona.bio) card.querySelector(".persona-copy p").textContent = persona.bio;
      card.querySelector(".persona-copy span").textContent = "Active persona";

      if (featuredAsset) {
        image.removeAttribute("src");
        image.src = mediaUrl(featuredAsset.id);
        image.alt = featuredAsset.title || personaName;
        image.hidden = false;
        makePreviewInteractive(image, featuredAsset);
      } else if (!hasMatchingFallback) {
        image.removeAttribute("src");
        image.hidden = true;
        const placeholder = document.createElement("span");
        placeholder.className = "persona-image-placeholder";
        placeholder.textContent = "A new portrait is taking shape";
        card.querySelector(".persona-image").prepend(placeholder);
      }

      return card;
    });

    grid.replaceChildren(...cards);
  }

  function setHeroImage(asset) {
    const heroArt = document.querySelector(".hero-art");
    const image = heroArt?.querySelector(".hero-photo img");
    if (!heroArt || !image) return;

    const fallbackSrc = image.dataset.fallbackSrc || image.src;
    const fallbackAlt = image.dataset.fallbackAlt || image.alt;
    const reveal = () => {
      heroArt.classList.remove("is-loading");
      heroArt.setAttribute("aria-busy", "false");
    };
    const loadImage = (src, alt, useFallbackOnError) => {
      const target = new URL(src, location.href).href;
      image.alt = alt;

      if (image.src === target && image.complete) {
        if (image.naturalWidth || !useFallbackOnError) reveal();
        else loadImage(fallbackSrc, fallbackAlt, false);
        return;
      }

      image.onload = reveal;
      image.onerror = () => {
        if (useFallbackOnError) loadImage(fallbackSrc, fallbackAlt, false);
        else reveal();
      };
      image.src = target;
    };

    heroArt.classList.add("is-loading");
    heroArt.setAttribute("aria-busy", "true");
    if (asset) {
      makePreviewInteractive(image, asset);
      loadImage(mediaUrl(asset.id), asset.title || "Published Nocturne Studio artwork", true);
    } else {
      delete image.dataset.previewId;
      image.removeAttribute("role");
      image.removeAttribute("tabindex");
      image.removeAttribute("aria-haspopup");
      image.removeAttribute("aria-label");
      loadImage(fallbackSrc, fallbackAlt, false);
    }
  }

  function renderGallery(media) {
    setHeroImage(media[0] || null);

    const grid = document.querySelector(".gallery-grid");
    const template = grid?.querySelector(".gallery-item");
    if (!grid || !template || !media.length) return;

    const items = media.slice(0, 4).map((asset, index) => {
      const card = template.cloneNode(true);
      const image = card.querySelector("img");
      image.removeAttribute("src");
      image.src = mediaUrl(asset.id);
      image.alt = asset.description || asset.title || "Published Nocturne Studio artwork";
      image.loading = "lazy";
      makePreviewInteractive(image, asset);
      card.querySelector(".gallery-caption h3").textContent = asset.title || "Untitled study";
      card.querySelector(".gallery-caption span").textContent =
        `${asset.category || "Artwork"} / ${String(index + 1).padStart(3, "0")}`;
      return card;
    });

    grid.replaceChildren(...items);
  }

  function showPublicImages() {
    for (const selector of [".persona-grid", ".gallery-grid"]) {
      const grid = document.querySelector(selector);
      grid?.classList.remove("is-loading");
      grid?.setAttribute("aria-busy", "false");
    }
  }

  function renderCollections(collections) {
    const section = document.querySelector("#collections");
    const navLink = document.querySelector("#collections-nav-link");
    const grid = document.querySelector("#public-collections-grid");
    const template = document.querySelector("#public-collection-card-template");
    if (!section || !navLink || !grid || !template || !collections.length) return;

    const cards = collections.map((collection) => {
      const card = template.content.firstElementChild.cloneNode(true);
      const image = card.querySelector("img");
      const placeholder = card.querySelector(".public-collection-placeholder");
      card.querySelector(".public-collection-copy strong").textContent =
        collection.title || "Untitled collection";
      card.querySelector(".public-collection-description").textContent =
        collection.description || "A curated visual chapter from Nocturne Studio.";
      card.setAttribute("aria-label", `Explore ${collection.title || "collection"}`);

      if (collection.cover_media_id) {
        image.src = mediaUrl(collection.cover_media_id);
        image.alt = collection.title ? `${collection.title} collection cover` : "Collection cover";
        image.hidden = false;
        placeholder.hidden = true;
        image.addEventListener("error", () => {
          image.hidden = true;
          placeholder.hidden = false;
        }, { once: true });
      }

      card.addEventListener("click", () => void openCollection(collection));
      return card;
    });

    grid.replaceChildren(...cards);
    section.hidden = false;
    navLink.hidden = false;
  }

  function setEditorialHeading(element, title, accent) {
    if (!element || typeof title !== "string" || typeof accent !== "string") return;
    const emphasis = document.createElement("em");
    emphasis.textContent = accent;
    element.replaceChildren(document.createTextNode(`${title} `), emphasis);
  }

  function renderWebsiteContent(content) {
    if (!content || typeof content !== "object" || Array.isArray(content)) return;

    const textBindings = [
      [".hero-copy > .eyebrow", "heroEyebrow"],
      [".hero-description", "heroDescription"],
      [".hero-meta", "heroMeta"],
      [".manifesto-label", "studioLabel"],
      [".manifesto-copy > p", "studioDescription"],
      [".footer-center", "footerTagline"]
    ];
    for (const [selector, key] of textBindings) {
      const element = document.querySelector(selector);
      if (element && typeof content[key] === "string" && content[key].trim()) {
        element.textContent = content[key];
      }
    }

    setEditorialHeading(
      document.querySelector("#hero-title"),
      content.heroTitle,
      content.heroAccent
    );
    setEditorialHeading(
      document.querySelector("#studio-title"),
      content.studioTitle,
      content.studioAccent
    );
  }

  async function loadPublishedWebsiteContent() {
    try {
      const response = await fetch("/api/public/site-content", {
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (result.content !== null && (typeof result.content !== "object" || Array.isArray(result.content))) {
        throw new Error("The public website content response was invalid.");
      }
      renderWebsiteContent(result.content);
    } catch (error) {
      console.error("Could not load published website content; keeping the static page.", error);
    }
  }

  function renderCollectionItems(items) {
    const grid = document.querySelector("#public-collection-detail-grid");
    const status = document.querySelector("#public-collection-status");
    grid.replaceChildren();

    if (!items.length) {
      status.textContent = "No published work in this collection yet.";
      return;
    }

    for (const asset of items) {
      const figure = document.createElement("figure");
      figure.className = "public-collection-detail-item";
      const image = document.createElement("img");
      image.src = mediaUrl(asset.id);
      image.alt = asset.description || asset.title || "Published collection artwork";
      image.loading = "lazy";
      makePreviewInteractive(image, asset);
      const caption = document.createElement("figcaption");
      caption.textContent = asset.title || "Untitled study";
      figure.append(image, caption);
      grid.append(figure);
    }
    status.textContent = `${items.length} published work${items.length === 1 ? "" : "s"}`;
  }

  async function openCollection(collection) {
    const dialog = document.querySelector("#public-collection-dialog");
    const title = document.querySelector("#public-collection-title");
    const description = document.querySelector("#public-collection-description");
    const status = document.querySelector("#public-collection-status");
    const grid = document.querySelector("#public-collection-detail-grid");
    title.textContent = collection.title || "Collection";
    description.textContent = collection.description || "";
    status.textContent = "Loading published works…";
    grid.replaceChildren();
    dialog.showModal();

    try {
      const response = await fetch(`/api/public/collection?slug=${encodeURIComponent(collection.slug)}`, {
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (result.collection?.id !== collection.id || !Array.isArray(result.items)) {
        throw new Error("The collection response was invalid.");
      }
      description.textContent = result.collection.description || "";
      renderCollectionItems(result.items);
    } catch (error) {
      status.textContent = "This collection could not be loaded. Please try again.";
      console.error(`Could not load public collection ${collection.slug}.`, error);
    }
  }

  async function loadPublishedCollections() {
    try {
      const response = await fetch("/api/public/collections", {
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const content = await response.json();
      if (!Array.isArray(content.collections)) {
        throw new Error("The public collections response was invalid.");
      }
      renderCollections(content.collections);
    } catch (error) {
      console.error("Could not load published collections.", error);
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
      setHeroImage(null);
      console.error("Could not load published public content; keeping the static page.", error);
    } finally {
      showPublicImages();
    }
  }

  document.querySelector("#close-public-collection")?.addEventListener("click", () => {
    document.querySelector("#public-collection-dialog").close();
  });

  const previewDialog = document.querySelector("#artwork-preview-dialog");
  const previewImage = document.querySelector("#artwork-preview-image");
  const previewStatus = document.querySelector("#artwork-preview-status");
  let previewTrigger = null;

  function openArtworkPreview(image) {
    previewTrigger = image;
    previewImage.alt = image.alt;
    previewImage.onload = () => {
      previewStatus.textContent = "";
    };
    previewImage.onerror = () => {
      previewStatus.textContent = "The preview could not be loaded.";
    };
    previewStatus.textContent = "Loading watermarked preview…";
    previewImage.src = mediaPreviewUrl(image.dataset.previewId);
    previewDialog.showModal();
  }

  document.addEventListener("click", (event) => {
    const image = event.target instanceof Element
      ? event.target.closest("img[data-preview-id]")
      : null;
    if (image) openArtworkPreview(image);
  });

  document.addEventListener("keydown", (event) => {
    if (!(event.target instanceof HTMLImageElement) || !event.target.dataset.previewId) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openArtworkPreview(event.target);
    }
  });

  document.querySelector("#close-artwork-preview")?.addEventListener("click", () => {
    previewDialog.close();
  });

  previewDialog.addEventListener("click", (event) => {
    if (event.target === previewDialog) previewDialog.close();
  });

  previewDialog.addEventListener("close", () => {
    previewImage.removeAttribute("src");
    previewTrigger?.focus();
    previewTrigger = null;
  });

  void loadPublishedContent();
  void loadPublishedCollections();
  void loadPublishedWebsiteContent();
})();
