(() => {
  const supabase = window.nocturneSupabase;
  const grid = document.querySelector("#persona-grid");
  if (!grid || !supabase) return;

  const template = document.querySelector("#persona-card-template");
  const dialog = document.querySelector("#persona-dialog");
  const form = document.querySelector("#persona-form");
  const loadStatus = document.querySelector("#persona-load-status");
  const search = document.querySelector("#persona-search");
  const statusFilter = document.querySelector("#persona-status-filter");
  const count = document.querySelector("#persona-count");
  const emptyState = document.querySelector("#persona-empty");
  const noResults = document.querySelector("#persona-no-results");
  const createButton = document.querySelector("#create-persona");
  const nameInput = document.querySelector("#persona-name");
  const slugInput = document.querySelector("#persona-slug");
  const identityInput = document.querySelector("#persona-identity");
  const saveButton = document.querySelector("#save-persona");
  const formMessage = document.querySelector("#persona-form-message");
  let personas = [];
  const personaDisplayNames = {
    "elegant-one": "The Velvet Authority",
    "sunshine-girl": "The Quiet Paradox"
  };

  function displayPersonaName(persona) {
    return personaDisplayNames[persona.slug] || persona.name || "Untitled persona";
  }

  function setLoadStatus(message, isError = false) {
    loadStatus.textContent = message;
    loadStatus.dataset.state = isError ? "error" : "";
    loadStatus.hidden = !message;
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function renderCard(persona) {
    const card = template.content.firstElementChild.cloneNode(true);
    const name = displayPersonaName(persona);
    card.dataset.name = name;
    card.dataset.active = persona.is_active ? "active" : "inactive";
    const status = card.querySelector(".persona-admin-status");
    status.textContent = persona.is_active ? "Active" : "Inactive";
    status.dataset.state = persona.is_active ? "active" : "inactive";
    card.querySelector(".persona-admin-slug").textContent = `/${persona.slug}`;
    card.querySelector("h2").textContent = name;
    card.querySelector(".persona-admin-tagline").textContent = persona.tagline || "No tagline added.";
    card.querySelector(".persona-admin-bio").textContent = persona.bio || "No biography added.";
    card.querySelector(".persona-edit").addEventListener("click", () => openEditor(persona));
    return card;
  }

  function applyFilters() {
    const query = search.value.trim().toLowerCase();
    const status = statusFilter.value;
    let visible = 0;
    for (const card of grid.querySelectorAll(".persona-admin-card")) {
      const matches = card.dataset.name.toLowerCase().includes(query)
        && (status === "all" || card.dataset.active === status);
      card.hidden = !matches;
      if (matches) visible += 1;
    }

    count.textContent = `${visible} of ${personas.length} persona${personas.length === 1 ? "" : "s"}`;
    emptyState.hidden = personas.length !== 0;
    noResults.hidden = personas.length === 0 || visible !== 0;
  }

  function renderPersonas() {
    grid.replaceChildren(...personas.map(renderCard));
    applyFilters();
  }

  async function loadPersonas() {
    setLoadStatus("Loading personas…");
    const { data, error } = await supabase
      .from("personas")
      .select("id,slug,name,tagline,bio,visual_identity,is_active,created_at,updated_at")
      .order("name", { ascending: true });
    if (error) throw new Error(`Could not load personas: ${error.message}`);
    personas = data || [];
    renderPersonas();
    createButton.disabled = false;
    setLoadStatus("");
  }

  function openEditor(persona = null) {
    form.reset();
    formMessage.textContent = "";
    formMessage.dataset.state = "";
    document.querySelector("#persona-id").value = persona?.id || "";
    nameInput.value = persona ? displayPersonaName(persona) : "";
    slugInput.value = persona?.slug || "";
    slugInput.dataset.touched = persona ? "true" : "false";
    document.querySelector("#persona-tagline").value = persona?.tagline || "";
    document.querySelector("#persona-bio").value = persona?.bio || "";
    const identity = persona?.visual_identity;
    identityInput.value = identity && typeof identity === "object" && !Array.isArray(identity)
      ? JSON.stringify(identity, null, 2)
      : "{}";
    document.querySelector("#persona-active").checked = persona?.is_active === true;
    document.querySelector("#persona-dialog-title").textContent =
      persona ? "Edit persona." : "New persona.";
    dialog.showModal();
  }

  async function checkSlugAvailable(slug, id) {
    let query = supabase.from("personas").select("id").eq("slug", slug);
    if (id) query = query.neq("id", id);
    const { data, error } = await query.limit(1);
    if (error) throw new Error(`Could not validate the persona slug: ${error.message}`);
    if (data?.length) throw new Error("That slug is already in use. Choose another one.");
  }

  function parseVisualIdentity() {
    let identity;
    try {
      identity = JSON.parse(identityInput.value || "{}");
    } catch (error) {
      throw new Error("Visual identity must be valid JSON.");
    }
    if (!identity || typeof identity !== "object" || Array.isArray(identity)) {
      throw new Error("Visual identity must be a JSON object.");
    }
    return identity;
  }

  async function savePersona(event) {
    event.preventDefault();
    const id = document.querySelector("#persona-id").value;
    const name = nameInput.value.trim();
    const slug = slugify(slugInput.value || name);
    if (!name || !slug) {
      formMessage.textContent = "Enter a name and a valid slug.";
      formMessage.dataset.state = "error";
      return;
    }

    saveButton.disabled = true;
    formMessage.textContent = "Saving persona…";
    formMessage.dataset.state = "";
    try {
      await checkSlugAvailable(slug, id);
      const values = {
        name,
        slug,
        tagline: document.querySelector("#persona-tagline").value.trim() || null,
        bio: document.querySelector("#persona-bio").value.trim() || null,
        visual_identity: parseVisualIdentity(),
        is_active: document.querySelector("#persona-active").checked,
        updated_at: new Date().toISOString()
      };
      const result = id
        ? await supabase.from("personas").update(values).eq("id", id)
          .select("id,slug,name,tagline,bio,visual_identity,is_active,created_at,updated_at").single()
        : await supabase.from("personas").insert(values)
          .select("id,slug,name,tagline,bio,visual_identity,is_active,created_at,updated_at").single();
      if (result.error) throw new Error(`Could not save persona: ${result.error.message}`);
      if (!result.data) throw new Error("The saved persona could not be confirmed.");

      dialog.close();
      try {
        await loadPersonas();
      } catch (error) {
        setLoadStatus(`Persona saved, but the list could not be refreshed: ${error.message}`, true);
        console.error("Saved persona list refresh failed.", error);
      }
    } catch (error) {
      formMessage.textContent = error.message;
      formMessage.dataset.state = "error";
      console.error("Persona save failed.", error);
    } finally {
      saveButton.disabled = false;
    }
  }

  function wireEvents() {
    search.addEventListener("input", applyFilters);
    statusFilter.addEventListener("change", applyFilters);
    createButton.addEventListener("click", () => openEditor());
    document.querySelector("#close-persona-dialog").addEventListener("click", () => dialog.close());
    document.querySelector("#cancel-persona").addEventListener("click", () => dialog.close());
    nameInput.addEventListener("input", () => {
      if (slugInput.dataset.touched !== "true") slugInput.value = slugify(nameInput.value);
    });
    slugInput.addEventListener("input", () => {
      slugInput.dataset.touched = "true";
      slugInput.value = slugify(slugInput.value);
    });
    form.addEventListener("submit", (event) => void savePersona(event));
  }

  async function start() {
    wireEvents();
    try {
      await loadPersonas();
    } catch (error) {
      setLoadStatus(error.message, true);
      console.error("Persona Management initialization failed.", error);
    }
  }

  if (window.nocturneAdminAuthorized) {
    void start();
  } else {
    window.addEventListener("nocturne-admin-authorized", () => void start(), { once: true });
  }
})();
