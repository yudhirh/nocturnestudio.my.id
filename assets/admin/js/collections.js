(() => {
  const supabase = window.nocturneSupabase;
  const grid = document.querySelector("#collection-grid");
  if (!grid || !supabase) return;

  const template = document.querySelector("#collection-card-template");
  const dialog = document.querySelector("#collection-dialog");
  const form = document.querySelector("#collection-form");
  const loadStatus = document.querySelector("#collection-load-status");
  const search = document.querySelector("#collection-search");
  const statusFilter = document.querySelector("#collection-status-filter");
  const count = document.querySelector("#collection-count");
  const emptyState = document.querySelector("#collection-empty");
  const noResults = document.querySelector("#collection-no-results");
  const mediaList = document.querySelector("#collection-media-list");
  const mediaCount = document.querySelector("#collection-media-count");
  const coverSelect = document.querySelector("#collection-cover");
  const titleInput = document.querySelector("#collection-title");
  const slugInput = document.querySelector("#collection-slug");
  const saveButton = document.querySelector("#save-collection");
  const deleteButton = document.querySelector("#delete-collection");
  const formMessage = document.querySelector("#collection-form-message");
  const toast = document.querySelector("#collection-toast");
  const coverPreview = document.querySelector("#collection-cover-preview");
  const coverPreviewImage = coverPreview.querySelector("img");
  const coverPreviewPlaceholder = coverPreview.querySelector("span");
  const previewUrls = new Map();
  const mediaOptionPreviewUrls = new Map();
  let collections = [];
  let mediaAssets = [];
  let itemsByCollection = new Map();
  let toastTimer;
  let mediaPreviewObserver = null;
  let editorCoverPreviewUrl = null;
  let editorCoverRequestId = 0;

  function setLoadStatus(message, isError = false) {
    loadStatus.textContent = message;
    loadStatus.dataset.state = isError ? "error" : "";
    loadStatus.hidden = !message;
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function selectedMediaIds() {
    return [...mediaList.querySelectorAll("input[name='collection-media']:checked")]
      .map((input) => input.value);
  }

  function updateMediaCount() {
    const selected = selectedMediaIds().length;
    mediaCount.textContent = `${selected} selected`;
  }

  function revokeMediaOptionPreviews() {
    mediaPreviewObserver?.disconnect();
    mediaPreviewObserver = null;
    for (const url of mediaOptionPreviewUrls.values()) URL.revokeObjectURL(url);
    mediaOptionPreviewUrls.clear();
  }

  function clearEditorCoverPreview() {
    editorCoverRequestId += 1;
    if (editorCoverPreviewUrl) URL.revokeObjectURL(editorCoverPreviewUrl);
    editorCoverPreviewUrl = null;
    coverPreviewImage.removeAttribute("src");
    coverPreviewImage.hidden = true;
    coverPreviewPlaceholder.hidden = false;
  }

  async function createPreviewObjectUrl(mediaId) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(`Could not read the admin session: ${error.message}`);
    if (!data.session?.access_token) throw new Error("The admin session has ended.");

    const response = await fetch(`/api/media/${encodeURIComponent(mediaId)}/preview`, {
      headers: { Authorization: `Bearer ${data.session.access_token}` }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return URL.createObjectURL(await response.blob());
  }

  async function loadMediaOptionPreview(image) {
    const assetId = image.dataset.mediaId;
    const placeholder = image.parentElement.querySelector("span");
    try {
      const objectUrl = await createPreviewObjectUrl(assetId);
      if (!image.isConnected || !dialog.open) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      mediaOptionPreviewUrls.set(image, objectUrl);
      image.src = objectUrl;
      image.hidden = false;
      placeholder.hidden = true;
    } catch (error) {
      console.error(`Could not load preview for media ${assetId}.`, error);
    }
  }

  async function loadEditorCoverPreview(mediaId) {
    clearEditorCoverPreview();
    if (!mediaId) return;
    const requestId = editorCoverRequestId;
    try {
      const objectUrl = await createPreviewObjectUrl(mediaId);
      if (requestId !== editorCoverRequestId || !dialog.open) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      editorCoverPreviewUrl = objectUrl;
      coverPreviewImage.src = objectUrl;
      coverPreviewImage.alt = coverSelect.selectedOptions[0]?.textContent || "Collection cover preview";
      coverPreviewImage.hidden = false;
      coverPreviewPlaceholder.hidden = true;
    } catch (error) {
      console.error(`Could not load collection cover preview for media ${mediaId}.`, error);
    }
  }

  function renderMediaOptions(selectedIds = new Set()) {
    revokeMediaOptionPreviews();
    const options = [new Option("No cover image", "")];
    for (const asset of mediaAssets) {
      const option = new Option(
        `${asset.title || "Untitled"} · ${asset.status}`,
        asset.id
      );
      options.push(option);
    }
    coverSelect.replaceChildren(...options);

    mediaList.replaceChildren();
    if (mediaAssets.length === 0) {
      const empty = document.createElement("p");
      empty.className = "collection-media-empty";
      empty.textContent = "No media assets are available yet. Upload artwork in Media Library first.";
      mediaList.append(empty);
      updateMediaCount();
      return;
    }

    for (const asset of mediaAssets) {
      const label = document.createElement("label");
      label.className = "collection-media-option";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "collection-media";
      checkbox.value = asset.id;
      checkbox.checked = selectedIds.has(asset.id);
      checkbox.addEventListener("change", updateMediaCount);
      const copy = document.createElement("span");
      copy.className = "collection-media-copy";
      const thumbnail = document.createElement("span");
      thumbnail.className = "collection-media-thumb";
      const preview = document.createElement("img");
      preview.alt = "";
      preview.hidden = true;
      preview.dataset.mediaId = asset.id;
      const previewPlaceholder = document.createElement("span");
      previewPlaceholder.textContent = "Preview";
      thumbnail.append(preview, previewPlaceholder);
      const title = document.createElement("strong");
      title.textContent = asset.title || "Untitled";
      const details = document.createElement("small");
      details.textContent = `${asset.category || "Artwork"} · ${asset.status}`;
      copy.append(title, details);
      label.append(checkbox, thumbnail, copy);
      mediaList.append(label);
      if ("IntersectionObserver" in window) {
        mediaPreviewObserver ||= new IntersectionObserver((entries, observer) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            void loadMediaOptionPreview(entry.target);
          }
        }, { root: mediaList, rootMargin: "48px" });
        mediaPreviewObserver.observe(preview);
      } else {
        void loadMediaOptionPreview(preview);
      }
    }
    updateMediaCount();
  }

  function revokePreviewUrls() {
    for (const url of previewUrls.values()) URL.revokeObjectURL(url);
    previewUrls.clear();
  }

  async function loadCoverPreview(collection, image, placeholder) {
    if (!collection.cover_media_id) return;
    try {
      const objectUrl = await createPreviewObjectUrl(collection.cover_media_id);
      if (!image.isConnected) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      previewUrls.set(collection.id, objectUrl);
      image.src = objectUrl;
      image.alt = collection.title || "Collection cover";
      image.hidden = false;
      placeholder.hidden = true;
    } catch (error) {
      console.error(`Could not load cover for collection ${collection.id}.`, error);
    }
  }

  function createCard(collection) {
    const card = template.content.firstElementChild.cloneNode(true);
    const cover = mediaAssets.find((asset) => asset.id === collection.cover_media_id);
    const itemCount = (itemsByCollection.get(collection.id) || []).length;
    const image = card.querySelector(".collection-card-cover img");
    const placeholder = card.querySelector(".collection-cover-placeholder");

    card.dataset.title = collection.title || "";
    card.dataset.status = collection.status;
    card.querySelector(".status-pill").textContent =
      collection.status === "published" ? "Published" : "Draft";
    card.querySelector(".status-pill").className =
      `status-pill status-${collection.status === "published" ? "published" : "draft"}`;
    card.querySelector(".collection-item-count").textContent =
      `${itemCount} item${itemCount === 1 ? "" : "s"}`;
    card.querySelector("h2").textContent = collection.title;
    card.querySelector(".collection-slug").textContent = `/${collection.slug}`;
    card.querySelector(".collection-description").textContent =
      collection.description || "No description added.";
    placeholder.textContent = cover
      ? cover.title || "Collection cover"
      : "NOCTURNE / COLLECTION";
    card.querySelector(".collection-edit").addEventListener("click", () => openEditor(collection));

    if (cover) void loadCoverPreview(collection, image, placeholder);
    return card;
  }

  function applyFilters() {
    const query = search.value.trim().toLowerCase();
    const status = statusFilter.value;
    let visible = 0;
    for (const card of grid.querySelectorAll(".collection-card")) {
      const matches = card.dataset.title.toLowerCase().includes(query)
        && (status === "all" || card.dataset.status === status);
      card.hidden = !matches;
      if (matches) visible += 1;
    }

    count.textContent = `${visible} of ${collections.length} collection${collections.length === 1 ? "" : "s"}`;
    emptyState.hidden = collections.length !== 0;
    noResults.hidden = collections.length === 0 || visible !== 0;
  }

  function renderCollections() {
    revokePreviewUrls();
    grid.replaceChildren(...collections.map(createCard));
    applyFilters();
  }

  async function loadData() {
    setLoadStatus("Loading collections and media…");
    const [collectionResult, itemResult, mediaResult] = await Promise.all([
      supabase.from("collections")
        .select("id,title,slug,description,cover_media_id,status,created_at,updated_at")
        .order("updated_at", { ascending: false }),
      supabase.from("collection_items")
        .select("id,collection_id,media_id,sort_order")
        .order("sort_order"),
      supabase.from("media_assets")
        .select("id,title,category,status,created_at")
        .order("created_at", { ascending: false })
    ]);
    if (collectionResult.error) throw new Error(`Could not load collections: ${collectionResult.error.message}`);
    if (itemResult.error) throw new Error(`Could not load collection items: ${itemResult.error.message}`);
    if (mediaResult.error) throw new Error(`Could not load media assets: ${mediaResult.error.message}`);

    collections = collectionResult.data || [];
    mediaAssets = mediaResult.data || [];
    itemsByCollection = new Map();
    for (const item of itemResult.data || []) {
      const items = itemsByCollection.get(item.collection_id) || [];
      items.push(item);
      itemsByCollection.set(item.collection_id, items);
    }
    renderCollections();
    setLoadStatus("");
  }

  function openEditor(collection = null) {
    form.reset();
    formMessage.textContent = "";
    formMessage.dataset.state = "";
    document.querySelector("#collection-id").value = collection?.id || "";
    titleInput.value = collection?.title || "";
    slugInput.value = collection?.slug || "";
    slugInput.dataset.touched = collection ? "true" : "false";
    document.querySelector("#collection-description").value = collection?.description || "";
    document.querySelector("#collection-status").value = collection?.status || "draft";
    const selectedItems = new Set(
      (itemsByCollection.get(collection?.id) || []).map((item) => item.media_id)
    );
    renderMediaOptions(selectedItems);
    coverSelect.value = collection?.cover_media_id || "";
    document.querySelector("#collection-dialog-title").textContent =
      collection ? "Edit collection." : "New collection.";
    deleteButton.hidden = !collection;
    dialog.showModal();
    void loadEditorCoverPreview(coverSelect.value);
  }

  async function checkSlugAvailable(slug, id) {
    let query = supabase.from("collections").select("id").eq("slug", slug);
    if (id) query = query.neq("id", id);
    const { data, error } = await query.limit(1);
    if (error) throw new Error(`Could not validate the collection slug: ${error.message}`);
    if (data?.length) throw new Error("That slug is already in use. Choose another one.");
  }

  async function syncItems(collectionId, selectedIds) {
    const { data: currentItems, error: loadError } = await supabase
      .from("collection_items")
      .select("id,media_id")
      .eq("collection_id", collectionId);
    if (loadError) throw new Error(`Could not read current collection items: ${loadError.message}`);

    const current = currentItems || [];
    const existingMediaIds = new Set(current.map((item) => item.media_id));
    const selectedSet = new Set(selectedIds);
    const additions = selectedIds
      .filter((id) => !existingMediaIds.has(id))
      .map((mediaId) => ({
        collection_id: collectionId,
        media_id: mediaId,
        sort_order: selectedIds.indexOf(mediaId)
      }));
    const removals = current.filter((item) => !selectedSet.has(item.media_id));

    if (additions.length) {
      const { error } = await supabase.from("collection_items").insert(additions);
      if (error) throw new Error(`Could not add selected media: ${error.message}`);
    }
    if (removals.length) {
      const { error } = await supabase.from("collection_items")
        .delete()
        .in("id", removals.map((item) => item.id));
      if (error) throw new Error(`Could not remove deselected media: ${error.message}`);
    }

    const unchanged = current.filter((item) => selectedSet.has(item.media_id));
    for (let index = 0; index < unchanged.length; index += 1) {
      const { error } = await supabase.from("collection_items")
        .update({ sort_order: selectedIds.indexOf(unchanged[index].media_id) })
        .eq("id", unchanged[index].id);
      if (error) throw new Error(`Could not update media order: ${error.message}`);
    }
  }

  async function saveCollection(event) {
    event.preventDefault();
    const id = document.querySelector("#collection-id").value;
    const title = titleInput.value.trim();
    const slug = slugify(slugInput.value || title);
    if (!title || !slug) {
      formMessage.textContent = "Enter a title and a valid slug.";
      formMessage.dataset.state = "error";
      return;
    }

    saveButton.disabled = true;
    formMessage.textContent = "Saving collection…";
    formMessage.dataset.state = "";
    try {
      await checkSlugAvailable(slug, id);
      const values = {
        title,
        slug,
        description: document.querySelector("#collection-description").value.trim() || null,
        cover_media_id: coverSelect.value || null,
        status: document.querySelector("#collection-status").value,
        updated_at: new Date().toISOString()
      };

      const result = id
        ? await supabase.from("collections").update(values).eq("id", id)
          .select("id,title,slug,description,cover_media_id,status,created_at,updated_at").single()
        : await supabase.from("collections").insert(values)
          .select("id,title,slug,description,cover_media_id,status,created_at,updated_at").single();
      if (result.error) throw new Error(`Could not save collection: ${result.error.message}`);

      const collection = result.data;
      try {
        await syncItems(collection.id, selectedMediaIds());
      } catch (error) {
        throw new Error(`Collection details were saved, but media assignments may be incomplete: ${error.message}`);
      }
      dialog.close();
      showToast("Collection saved.");
      try {
        await loadData();
      } catch (error) {
        setLoadStatus(`Collection saved, but the list could not be refreshed: ${error.message}`, true);
        console.error("Saved collection list refresh failed.", error);
      }
    } catch (error) {
      formMessage.textContent = error.message;
      formMessage.dataset.state = "error";
      console.error("Collection save failed.", error);
    } finally {
      saveButton.disabled = false;
    }
  }

  async function deleteCollection() {
    const id = document.querySelector("#collection-id").value;
    const collection = collections.find((item) => item.id === id);
    if (!id || !collection || !window.confirm(`Delete “${collection.title}” and its collection items?`)) return;

    deleteButton.disabled = true;
    formMessage.textContent = "Deleting collection…";
    formMessage.dataset.state = "";
    try {
      const { error } = await supabase.from("collections").delete().eq("id", id);
      if (error) throw new Error(`Could not delete collection: ${error.message}`);
      dialog.close();
      showToast("Collection deleted.");
      try {
        await loadData();
      } catch (refreshError) {
        setLoadStatus(`Collection deleted, but the list could not be refreshed: ${refreshError.message}`, true);
        console.error("Deleted collection list refresh failed.", refreshError);
      }
    } catch (error) {
      formMessage.textContent = error.message;
      formMessage.dataset.state = "error";
      console.error("Collection delete failed.", error);
    } finally {
      deleteButton.disabled = false;
    }
  }

  function wireEvents() {
    search.addEventListener("input", applyFilters);
    statusFilter.addEventListener("change", applyFilters);
    document.querySelector("#create-collection").addEventListener("click", () => openEditor());
    document.querySelector("#close-collection-dialog").addEventListener("click", () => dialog.close());
    document.querySelector("#cancel-collection").addEventListener("click", () => dialog.close());
    titleInput.addEventListener("input", () => {
      if (slugInput.dataset.touched !== "true") slugInput.value = slugify(titleInput.value);
    });
    slugInput.addEventListener("input", () => {
      slugInput.dataset.touched = "true";
      slugInput.value = slugify(slugInput.value);
    });
    form.addEventListener("submit", (event) => void saveCollection(event));
    deleteButton.addEventListener("click", () => void deleteCollection());
    coverSelect.addEventListener("change", () => void loadEditorCoverPreview(coverSelect.value));
    dialog.addEventListener("close", () => {
      revokeMediaOptionPreviews();
      clearEditorCoverPreview();
    });
  }

  async function start() {
    wireEvents();
    try {
      await loadData();
    } catch (error) {
      setLoadStatus(error.message, true);
      console.error("Collections initialization failed.", error);
    }
  }

  if (window.nocturneAdminAuthorized) {
    void start();
  } else {
    window.addEventListener("nocturne-admin-authorized", () => void start(), { once: true });
  }
})();
