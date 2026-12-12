(() => {
  const supabase = window.nocturneSupabase;
  const grid = document.querySelector("#media-grid");
  if (!grid || !supabase) return;

  const categoryLabels = {
    portrait: "Portrait",
    fashion: "Fashion",
    lifestyle: "Lifestyle",
    editorial: "Editorial",
    artwork: "Artwork"
  };
  const personaDisplayNames = {
    "elegant-one": "The Velvet Authority",
    "sunshine-girl": "The Quiet Paradox"
  };
  const personaFilter = document.querySelector("#persona-filter");
  const categoryFilter = document.querySelector("#category-filter");
  const search = document.querySelector("#media-search");
  const count = document.querySelector("#asset-count");
  const loadStatus = document.querySelector("#media-load-status");
  const emptyState = document.querySelector("#media-empty");
  const emptyFilter = document.querySelector("#empty-filter");
  const cardTemplate = document.querySelector("#media-card-template");
  const bulkToolbar = document.querySelector("#bulk-toolbar");
  const selectedCount = document.querySelector("#selected-count");
  const toast = document.querySelector("#toast");
  const uploadDialog = document.querySelector("#upload-dialog");
  const uploadQueue = document.querySelector("#upload-queue");
  const queueCount = document.querySelector("#queue-count");
  const fileInput = document.querySelector("#file-input");
  const uploadFeedback = document.querySelector("#upload-feedback");
  const reviewButton = document.querySelector("#preview-files");
  const uploadButton = document.querySelector("#upload-files");
  const clearFilesButton = document.querySelector("#clear-files");
  const personaDefault = document.querySelector("#upload-persona");
  const categoryDefault = document.querySelector("#upload-category");
  const detailDialog = document.querySelector("#asset-detail-dialog");
  const detailImage = document.querySelector("#detail-image");
  const detailForm = document.querySelector("#detail-form");
  const selectedIds = new Set();
  const previewUrls = new Map();
  let assets = [];
  let personas = [];
  let queuedFiles = [];
  let nextQueueId = 1;
  let activeAssetId = null;
  let reviewed = false;
  let uploading = false;
  let toastTimer;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function setLoadStatus(message, isError = false) {
    loadStatus.textContent = message;
    loadStatus.dataset.state = isError ? "error" : "";
    loadStatus.hidden = !message;
  }

  function categoryKey(value) {
    return String(value || "").trim().toLowerCase();
  }

  function categoryValue(value) {
    return categoryLabels[categoryKey(value)] || null;
  }

  function personaName(personaId) {
    const persona = personas.find((item) => item.id === personaId);
    return persona
      ? personaDisplayNames[persona.slug] || persona.name
      : "Unassigned";
  }

  function displayPersonaName(persona) {
    return personaDisplayNames[persona.slug] || persona.name;
  }

  function resolvePersonaId(value) {
    if (!value) return null;
    const persona = personas.find((item) => item.id === value || item.slug === value);
    return persona ? persona.id : null;
  }

  function replaceOptions(select, firstLabel, firstValue, options, includeUnassigned = false) {
    const previousValue = select.value;
    select.replaceChildren();
    const firstOption = document.createElement("option");
    firstOption.value = firstValue;
    firstOption.textContent = firstLabel;
    select.append(firstOption);

    if (includeUnassigned) {
      const option = document.createElement("option");
      option.value = "__unassigned";
      option.textContent = "Unassigned";
      select.append(option);
    }

    options.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = displayPersonaName(item);
      select.append(option);
    });

    if ([...select.options].some((option) => option.value === previousValue)) {
      select.value = previousValue;
    }
  }

  function populatePersonaOptions() {
    replaceOptions(personaFilter, "All personas", "all", personas);
    replaceOptions(document.querySelector("#bulk-persona"), "Change persona…", "", personas, true);
    replaceOptions(personaDefault, "Unassigned", "", personas);
    replaceOptions(document.querySelector("#detail-persona"), "Unassigned", "", personas);
    const currentDefault = personas.find((item) => item.id === personaDefault.value);
    const preferredDefault = personas.find((item) =>
      `${item.slug || ""} ${item.name || ""}`.toLowerCase().includes("sunshine"));
    if (!currentDefault) personaDefault.value = preferredDefault?.id || "";
    queuedFiles.forEach((item) => {
      item.personaId = resolvePersonaId(item.personaId) || resolvePersonaId(personaDefault.value);
    });
    renderQueue();
  }

  function assetFor(id) {
    return assets.find((asset) => asset.id === id);
  }

  function updateCard(card, asset) {
    card.dataset.id = asset.id;
    card.dataset.title = asset.title || "Untitled artwork";
    card.dataset.persona = asset.persona_id || "";
    card.dataset.category = categoryKey(asset.category);
    card.dataset.status = asset.status;
    card.dataset.description = asset.description || "";

    const checkbox = card.querySelector(".media-select input");
    checkbox.checked = selectedIds.has(asset.id);
    checkbox.setAttribute("aria-label", `Select ${asset.title || "untitled artwork"}`);
    card.classList.toggle("is-selected", checkbox.checked);

    const openButton = card.querySelector(".media-open");
    openButton.setAttribute("aria-label", `View ${asset.title || "artwork"} details`);
    card.querySelector(".media-card-info strong").textContent = asset.title || "Untitled artwork";
    card.querySelector(".media-card-info > span").textContent =
      `${personaName(asset.persona_id)} · ${categoryValue(asset.category) || "Uncategorised"}`;
    card.querySelector(".media-thumb img").alt = asset.title || "Media preview";

    const status = card.querySelector(".status-pill");
    status.textContent = asset.status === "published" ? "Published" : "Draft";
    status.className = `status-pill status-${asset.status === "published" ? "published" : "draft"}`;
  }

  function filterAssets() {
    const query = search.value.trim().toLowerCase();
    const personaId = personaFilter.value;
    const category = categoryFilter.value;
    let visible = 0;

    for (const card of grid.querySelectorAll(".media-card")) {
      const matches = card.dataset.title.toLowerCase().includes(query)
        && (personaId === "all" || card.dataset.persona === personaId)
        && (category === "all" || card.dataset.category === category);
      card.hidden = !matches;
      if (matches) visible += 1;
    }

    count.textContent = assets.length === visible
      ? `${assets.length} asset${assets.length === 1 ? "" : "s"}`
      : `${visible} of ${assets.length} assets`;
    emptyState.hidden = assets.length !== 0;
    emptyFilter.hidden = assets.length === 0 || visible !== 0;
  }

  async function getAccessToken() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(`Could not read the sign-in session: ${error.message}`);
    if (!data.session?.access_token) throw new Error("Your admin session has ended. Sign in again.");
    return data.session.access_token;
  }

  async function loadPreview(asset, image) {
    try {
      const token = await getAccessToken();
      const response = await fetch(`/api/media/${encodeURIComponent(asset.id)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const objectUrl = URL.createObjectURL(await response.blob());
      previewUrls.set(asset.id, objectUrl);
      image.src = objectUrl;
      image.hidden = false;
    } catch (error) {
      image.hidden = true;
      image.closest(".media-thumb").classList.add("is-image-missing");
      console.error(`Could not load preview for media asset ${asset.id}.`, error);
    }
  }

  function revokePreviewUrls() {
    for (const url of previewUrls.values()) URL.revokeObjectURL(url);
    previewUrls.clear();
  }

  function createCard(asset) {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const image = card.querySelector(".media-thumb img");
    updateCard(card, asset);

    card.querySelector(".media-select input").addEventListener("change", (event) => {
      if (event.currentTarget.checked) selectedIds.add(asset.id);
      else selectedIds.delete(asset.id);
      updateBulkToolbar();
    });
    card.querySelector(".media-open").addEventListener("click", () => openDetails(asset.id));
    image.addEventListener("error", () => {
      image.hidden = true;
      image.closest(".media-thumb").classList.add("is-image-missing");
    });
    void loadPreview(asset, image);
    return card;
  }

  function updateBulkToolbar() {
    const existingIds = new Set(assets.map((asset) => asset.id));
    for (const id of selectedIds) {
      if (!existingIds.has(id)) selectedIds.delete(id);
    }
    bulkToolbar.hidden = selectedIds.size === 0;
    selectedCount.textContent = String(selectedIds.size);
    for (const card of grid.querySelectorAll(".media-card")) {
      const asset = assetFor(card.dataset.id);
      if (asset) updateCard(card, asset);
    }
  }

  async function loadAssets() {
    setLoadStatus("Loading media library…");
    const { data, error } = await supabase
      .from("media_assets")
      .select("id,title,description,persona_id,category,status,storage_bucket,storage_key,mime_type,file_size,width,height,uploaded_by,published_at,created_at,personas(id,slug,name)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Could not load media assets: ${error.message}`);

    assets = data || [];
    revokePreviewUrls();
    grid.replaceChildren(...assets.map(createCard));
    setLoadStatus("");
    filterAssets();
  }

  async function initialize() {
    setLoadStatus("Loading personas and media…");
    const { data, error } = await supabase
      .from("personas")
      .select("id,slug,name,is_active")
      .order("name");
    if (error) throw new Error(`Could not load personas: ${error.message}`);

    personas = data || [];
    populatePersonaOptions();
    await loadAssets();
  }

  function updateAssetCard(asset) {
    const card = grid.querySelector(`[data-id="${CSS.escape(asset.id)}"]`);
    if (card) updateCard(card, asset);
    filterAssets();
  }

  async function saveAsset(id, updates) {
    const { error } = await supabase.from("media_assets").update(updates).eq("id", id);
    if (error) throw new Error(`Could not save media details: ${error.message}`);

    const asset = assetFor(id);
    if (!asset) return;
    Object.assign(asset, updates);
    asset.personas = personas.find((persona) => persona.id === asset.persona_id) || null;
    updateAssetCard(asset);
  }

  function openDetails(id) {
    const asset = assetFor(id);
    if (!asset) return;
    activeAssetId = id;
    document.querySelector("#detail-title").textContent = asset.title || "Artwork details.";
    document.querySelector("#detail-name").value = asset.title || "";
    document.querySelector("#detail-persona").value = asset.persona_id || "";
    document.querySelector("#detail-category").value = categoryKey(asset.category);
    document.querySelector("#detail-status").value = asset.status;
    document.querySelector("#detail-description").value = asset.description || "";
    document.querySelector("#detail-file-label").textContent = asset.storage_key || "R2 asset";

    const image = grid.querySelector(`[data-id="${CSS.escape(id)}"] .media-thumb img`);
    detailImage.hidden = !image || image.hidden;
    document.querySelector(".detail-preview").classList.toggle("is-image-missing", detailImage.hidden);
    if (image && !image.hidden) {
      detailImage.src = image.src;
      detailImage.alt = asset.title || "Selected artwork";
    }
    detailDialog.showModal();
  }

  async function downloadOriginal() {
    const asset = assetFor(activeAssetId);
    if (!asset) return;
    const button = document.querySelector("#detail-original-download");
    button.disabled = true;
    try {
      const token = await getAccessToken();
      const response = await fetch(`/api/media/${encodeURIComponent(asset.id)}/original`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        let result = {};
        try {
          result = await response.json();
        } catch {
          result = {};
        }
        throw new Error(result.error || `Original download failed (HTTP ${response.status}).`);
      }

      const blob = await response.blob();
      const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[asset.mime_type] || "bin";
      const filename = String(asset.title || "nocturne-original")
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
        .trim()
        .slice(0, 100) || "nocturne-original";
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${filename}.${extension}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      showToast(error.message);
      console.error("Original media download failed.", error);
    } finally {
      button.disabled = false;
    }
  }

  async function requestDelete(id) {
    const token = await getAccessToken();
    const response = await fetch(`/api/media/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    let result = {};
    try {
      result = await response.json();
    } catch (error) {
      if (response.ok) throw new Error("The server returned an invalid delete response.");
    }
    if (!response.ok) throw new Error(result.error || `Delete failed (HTTP ${response.status}).`);
    assets = assets.filter((asset) => asset.id !== id);
    selectedIds.delete(id);
    const previewUrl = previewUrls.get(id);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrls.delete(id);
    if (result.warning) showToast(result.warning);
    return result;
  }

  async function handleDetailSave(event) {
    event.preventDefault();
    if (!activeAssetId) return;

    const asset = assetFor(activeAssetId);
    const status = document.querySelector("#detail-status").value;
    const updates = {
      title: document.querySelector("#detail-name").value.trim(),
      description: document.querySelector("#detail-description").value.trim() || null,
      persona_id: document.querySelector("#detail-persona").value || null,
      category: categoryValue(document.querySelector("#detail-category").value),
      status,
      published_at: status === "published"
        ? asset.published_at || new Date().toISOString()
        : null,
      updated_at: new Date().toISOString()
    };

    if (!updates.title || !updates.category) {
      showToast("Enter a title and choose a valid category.");
      return;
    }

    const submit = detailForm.querySelector("button[type='submit']");
    submit.disabled = true;
    try {
      await saveAsset(activeAssetId, updates);
      detailDialog.close();
      showToast("Media details saved.");
    } catch (error) {
      showToast(error.message);
    } finally {
      submit.disabled = false;
    }
  }

  function formatBytes(bytes) {
    return bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async function createWatermarkedPreview(file) {
    const bitmap = await createImageBitmap(file);
    try {
      if (!bitmap.width || !bitmap.height) throw new Error("The selected image has invalid dimensions.");
      const scale = Math.min(1, 800 / bitmap.width, 800 / bitmap.height);
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("The browser could not prepare the public preview.");
      context.drawImage(bitmap, 0, 0, width, height);

      const fontSize = Math.max(12, Math.round(width * 0.03));
      const margin = Math.max(10, Math.round(width * 0.035));
      context.save();
      context.font = `500 ${fontSize}px "DM Sans", sans-serif`;
      context.textAlign = "right";
      context.textBaseline = "bottom";
      context.fillStyle = "rgba(255,255,255,.78)";
      context.shadowColor = "rgba(0,0,0,.8)";
      context.shadowBlur = Math.max(2, Math.round(fontSize * 0.3));
      context.fillText("NOCTURNE STUDIO", width - margin, height - margin);
      context.restore();

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (!result) reject(new Error("The browser could not encode the WebP preview."));
          else resolve(result);
        }, "image/webp", 0.82);
      });
      if (blob.type !== "image/webp") {
        throw new Error("This browser cannot create WebP previews. Use a current version of Chrome, Edge, or Firefox.");
      }
      return new File([blob], "preview.webp", { type: "image/webp" });
    } finally {
      bitmap.close();
    }
  }

  function assignmentSelect(label, value, options, onChange) {
    const wrapper = document.createElement("div");
    wrapper.className = "queue-assignment";
    const caption = document.createElement("label");
    caption.textContent = label;
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    for (const [optionValue, optionLabel] of Object.entries(options)) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionLabel;
      select.append(option);
    }
    select.value = value;
    select.addEventListener("change", () => onChange(select.value));
    wrapper.append(caption, select);
    return wrapper;
  }

  function renderQueue() {
    uploadQueue.replaceChildren();
    queueCount.textContent = `${queuedFiles.length} file${queuedFiles.length === 1 ? "" : "s"}`;
    reviewButton.disabled = queuedFiles.length === 0 || uploading;
    uploadButton.hidden = !reviewed || queuedFiles.length === 0;
    uploadButton.disabled = uploading || queuedFiles.length === 0;
    clearFilesButton.disabled = uploading || queuedFiles.length === 0;
    document.querySelector("#apply-defaults").disabled = uploading || queuedFiles.length === 0;

    if (queuedFiles.length === 0) {
      const empty = document.createElement("p");
      empty.className = "queue-empty";
      empty.textContent = "No files selected yet.";
      uploadQueue.append(empty);
      return;
    }

    const personaOptions = { "": "Unassigned" };
    for (const persona of personas) personaOptions[persona.id] = displayPersonaName(persona);

    for (const item of queuedFiles) {
      item.personaId = resolvePersonaId(item.personaId);
      const row = document.createElement("div");
      row.className = "queue-item";
      const image = document.createElement("img");
      image.alt = "";
      image.src = item.previewUrl;
      const details = document.createElement("span");
      details.className = "queue-file";
      const name = document.createElement("strong");
      name.textContent = item.file.name;
      const size = document.createElement("small");
      size.textContent = formatBytes(item.file.size);
      details.append(name, size);

      const personaSelect = assignmentSelect("Persona", item.personaId || "", personaOptions, (value) => {
        item.personaId = value || null;
      });
      const categorySelect = assignmentSelect("Category", item.category, categoryLabels, (value) => {
        item.category = value;
      });
      const remove = document.createElement("button");
      remove.className = "queue-remove";
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${item.file.name}`);
      remove.textContent = "×";
      remove.disabled = uploading;
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(item.previewUrl);
        queuedFiles = queuedFiles.filter((candidate) => candidate.id !== item.id);
        reviewed = false;
        renderQueue();
      });
      row.append(image, details, personaSelect, categorySelect, remove);
      uploadQueue.append(row);
    }
  }

  function addFiles(fileList) {
    const incoming = [...fileList];
    const accepted = incoming.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    const unsupportedCount = incoming.length - accepted.length;
    const oversized = accepted.filter((file) => file.size > 15 * 1024 * 1024);
    const emptyFiles = accepted.filter((file) => file.size === 0);
    const valid = accepted.filter((file) => file.size > 0 && file.size <= 15 * 1024 * 1024);
    const existing = new Set(queuedFiles.map((item) =>
      `${item.file.name}:${item.file.size}:${item.file.lastModified}`));
    let duplicateCount = 0;

    for (const file of valid) {
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existing.has(key)) {
        duplicateCount += 1;
        continue;
      }
      existing.add(key);
      queuedFiles.push({
        id: nextQueueId++,
        file,
        previewUrl: URL.createObjectURL(file),
        personaId: resolvePersonaId(personaDefault.value),
        category: categoryDefault.value || "artwork"
      });
    }

    reviewed = false;
    renderQueue();
    const messages = [];
    if (unsupportedCount) messages.push(`${unsupportedCount} unsupported file(s) skipped`);
    if (oversized.length) messages.push(`${oversized.length} file(s) exceed the 15 MB limit`);
    if (emptyFiles.length) messages.push(`${emptyFiles.length} empty file(s) skipped`);
    if (duplicateCount) messages.push(`${duplicateCount} duplicate selection(s) skipped`);
    uploadFeedback.textContent = messages.length
      ? `${messages.join(". ")}. Valid files remain in the queue.`
      : "Review the assignments before uploading. New assets are saved as Draft.";
  }

  async function uploadQueuedFiles() {
    if (uploading || queuedFiles.length === 0) return;
    uploading = true;
    renderQueue();
    const queueSnapshot = [...queuedFiles];
    const failures = [];
    let uploadedCount = 0;

    try {
      const token = await getAccessToken();
      for (let index = 0; index < queueSnapshot.length; index += 1) {
        const item = queueSnapshot[index];
        try {
          uploadFeedback.textContent = `Preparing watermarked preview ${index + 1} of ${queueSnapshot.length}: ${item.file.name}`;
          const preview = await createWatermarkedPreview(item.file);
          const form = new FormData();
          form.append("file", item.file, item.file.name);
          form.append("preview", preview, preview.name);
          form.append("title", item.file.name.replace(/\.[^.]+$/, ""));
          form.append("description", "");
          form.append("persona_id", resolvePersonaId(item.personaId) || "");
          form.append("category", item.category);
          uploadFeedback.textContent = `Uploading protected original and preview ${index + 1} of ${queueSnapshot.length}: ${item.file.name}`;
          const response = await fetch("/api/media", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: form
          });
          let result = {};
          try {
            result = await response.json();
          } catch (error) {
            if (response.ok) throw new Error("The server returned an invalid upload response.");
          }
          if (!response.ok) throw new Error(result.error || `Upload failed (HTTP ${response.status}).`);

          URL.revokeObjectURL(item.previewUrl);
          queuedFiles = queuedFiles.filter((candidate) => candidate.id !== item.id);
          uploadedCount += 1;
          renderQueue();
        } catch (error) {
          failures.push(`${item.file.name}: ${error.message}`);
        }
      }

      if (uploadedCount) await loadAssets();
      if (failures.length) {
        uploadFeedback.textContent = `${uploadedCount} uploaded. ${failures.join(" | ")}`;
      } else {
        uploadFeedback.textContent = `${uploadedCount} image(s) uploaded and saved as Draft.`;
        reviewed = false;
        uploadDialog.close();
        showToast(`${uploadedCount} image(s) added to the library.`);
      }
    } catch (error) {
      uploadFeedback.textContent = error.message;
    } finally {
      uploading = false;
      renderQueue();
    }
  }

  function wireUploadControls() {
    const openButton = document.querySelector("#open-upload");
    const dropzone = document.querySelector("#dropzone");
    const closeForm = uploadDialog.querySelector(".dialog-top");
    const applyDefaults = document.querySelector("#apply-defaults");

    openButton.addEventListener("click", () => uploadDialog.showModal());
    closeForm.addEventListener("submit", (event) => {
      if (uploading) event.preventDefault();
    });
    uploadDialog.addEventListener("cancel", (event) => {
      if (uploading) event.preventDefault();
    });
    uploadDialog.addEventListener("close", () => {
      if (uploading) return;
      for (const item of queuedFiles) URL.revokeObjectURL(item.previewUrl);
      queuedFiles = [];
      reviewed = false;
      renderQueue();
    });

    dropzone.addEventListener("click", (event) => {
      if (event.target !== fileInput && !uploading) fileInput.click();
    });
    dropzone.addEventListener("keydown", (event) => {
      if (!uploading && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener("change", () => {
      addFiles(fileInput.files);
      fileInput.value = "";
    });
    for (const eventName of ["dragenter", "dragover"]) {
      dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        if (!uploading) dropzone.classList.add("is-dragging");
      });
    }
    for (const eventName of ["dragleave", "drop"]) {
      dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        dropzone.classList.remove("is-dragging");
      });
    }
    dropzone.addEventListener("drop", (event) => {
      if (!uploading) addFiles(event.dataTransfer.files);
    });

    applyDefaults.addEventListener("click", () => {
      for (const item of queuedFiles) {
        item.personaId = resolvePersonaId(personaDefault.value);
        item.category = categoryDefault.value || "artwork";
      }
      reviewed = false;
      renderQueue();
      uploadFeedback.textContent = "Default persona and category applied. Individual assignments remain editable.";
    });
    clearFilesButton.addEventListener("click", () => {
      if (uploading) return;
      for (const item of queuedFiles) URL.revokeObjectURL(item.previewUrl);
      queuedFiles = [];
      reviewed = false;
      renderQueue();
      uploadFeedback.textContent = "Selection cleared. No files were uploaded.";
    });
    reviewButton.addEventListener("click", () => {
      reviewed = true;
      uploadButton.hidden = false;
      uploadFeedback.textContent = `${queuedFiles.length} file(s) reviewed. Upload will save them as Draft.`;
    });
    uploadButton.addEventListener("click", uploadQueuedFiles);
  }

  function wireAssetActions() {
    search.addEventListener("input", filterAssets);
    personaFilter.addEventListener("change", filterAssets);
    categoryFilter.addEventListener("change", filterAssets);
    document.querySelector("#clear-selected").addEventListener("click", () => {
      selectedIds.clear();
      updateBulkToolbar();
    });

    document.querySelector("#apply-bulk").addEventListener("click", async () => {
      const ids = [...selectedIds];
      if (!ids.length) return;
      const persona = document.querySelector("#bulk-persona").value;
      const category = document.querySelector("#bulk-category").value;
      const status = document.querySelector("#bulk-status").value;
      const updates = {};
      if (persona) updates.persona_id = persona === "__unassigned" ? null : persona;
      if (category) updates.category = categoryValue(category);
      if (status) {
        updates.status = status;
        updates.published_at = status === "published" ? new Date().toISOString() : null;
      }
      if (!Object.keys(updates).length) {
        showToast("Choose at least one bulk change.");
        return;
      }
      updates.updated_at = new Date().toISOString();

      const button = document.querySelector("#apply-bulk");
      button.disabled = true;
      try {
        const { error } = await supabase.from("media_assets").update(updates).in("id", ids);
        if (error) throw new Error(`Could not update selected assets: ${error.message}`);
        for (const id of ids) {
          const asset = assetFor(id);
          if (!asset) continue;
          Object.assign(asset, updates);
          if (Object.hasOwn(updates, "persona_id")) {
            asset.personas = personas.find((item) => item.id === asset.persona_id) || null;
          }
        }
        selectedIds.clear();
        for (const selector of ["#bulk-persona", "#bulk-category", "#bulk-status"]) {
          document.querySelector(selector).value = "";
        }
        filterAssets();
        updateBulkToolbar();
        showToast(`${ids.length} asset(s) updated.`);
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
      }
    });

    document.querySelector("#delete-selected").addEventListener("click", async () => {
      const ids = [...selectedIds];
      if (!ids.length || !window.confirm(`Permanently delete ${ids.length} selected asset(s) and their R2 files?`)) return;
      await deleteAssets(ids);
    });
    document.querySelector("#detail-delete").addEventListener("click", async () => {
      const asset = assetFor(activeAssetId);
      if (!asset || !window.confirm(`Permanently delete “${asset.title}” and its R2 file?`)) return;
      const id = activeAssetId;
      await requestDelete(id).then(() => {
        activeAssetId = null;
        detailDialog.close();
        grid.querySelector(`[data-id="${CSS.escape(id)}"]`)?.remove();
        filterAssets();
        updateBulkToolbar();
        showToast("Media asset deleted.");
      }).catch((error) => showToast(error.message));
    });
    document.querySelector("#detail-original-download").addEventListener("click", () => void downloadOriginal());
    document.querySelector("#close-detail").addEventListener("click", () => detailDialog.close());
    detailForm.addEventListener("submit", (event) => {
      void handleDetailSave(event);
    });
  }

  async function deleteAssets(ids) {
    let deleted = 0;
    const failures = [];
    for (const id of ids) {
      try {
        const result = await requestDelete(id);
        deleted += 1;
        if (result.warning) failures.push(result.warning);
      } catch (error) {
        failures.push(error.message);
      }
    }

    grid.querySelectorAll(".media-card").forEach((card) => {
      if (!assetFor(card.dataset.id)) card.remove();
    });
    selectedIds.clear();
    filterAssets();
    updateBulkToolbar();
    if (failures.length) {
      showToast(`${deleted} deleted. Some storage cleanup or deletes need attention.`);
      console.error("One or more media deletions failed.", failures);
    } else {
      showToast(`${deleted} asset(s) deleted.`);
    }
  }

  async function start() {
    try {
      wireUploadControls();
      wireAssetActions();
      await initialize();
    } catch (error) {
      setLoadStatus(error.message, true);
      uploadFeedback.textContent = `Media Library could not finish loading: ${error.message}`;
      console.error("Media Library initialization failed.", error);
    }
  }

  renderQueue();
  if (window.nocturneAdminAuthorized) {
    void start();
  } else {
    window.addEventListener("nocturne-admin-authorized", () => void start(), { once: true });
  }
})();
