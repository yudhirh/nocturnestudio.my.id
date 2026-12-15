(() => {
  const supabase = window.nocturneSupabase;
  const status = document.querySelector("#dashboard-load-status");
  const statusMessage = status?.querySelector("p");
  const assetCount = document.querySelector("#stat-assets");
  const personaCount = document.querySelector("#stat-personas");
  const publishedCount = document.querySelector("#stat-published");
  const draftCount = document.querySelector("#stat-drafts");
  const roster = document.querySelector("#persona-roster");
  const rosterCount = document.querySelector("#persona-roster-count");

  function showError(message) {
    if (!status || !statusMessage) return;
    statusMessage.textContent = message;
    status.dataset.state = "error";
    status.hidden = false;
  }

  function renderPersonas(personas) {
    roster.replaceChildren();
    rosterCount.textContent = `PERSONAS / ${String(personas.length).padStart(3, "0")}`;

    if (personas.length === 0) {
      const emptyState = document.createElement("div");
      emptyState.className = "empty-state";
      const title = document.createElement("strong");
      title.textContent = "No personas yet.";
      const description = document.createElement("p");
      description.textContent = "Create a character profile to begin building the roster.";
      emptyState.append(title, description);
      roster.append(emptyState);
      return;
    }

    personas.forEach((persona, index) => {
      const row = document.createElement("a");
      row.className = "persona-row";
      row.href = "personas.html";
      row.setAttribute("aria-label", `${persona.name}, ${persona.is_active ? "active" : "inactive"}. Manage personas`);

      const number = document.createElement("span");
      number.className = "persona-number";
      number.textContent = String(index + 1).padStart(2, "0");

      const info = document.createElement("span");
      info.className = "persona-info";
      const name = document.createElement("strong");
      name.textContent = persona.name || "Untitled persona";
      const tagline = document.createElement("small");
      tagline.textContent = persona.tagline || "No tagline set";
      info.append(name, tagline);

      const personaStatus = document.createElement("span");
      personaStatus.className = "persona-status";
      personaStatus.textContent = persona.is_active ? "Active" : "Inactive";

      const arrow = document.createElement("span");
      arrow.className = "row-arrow";
      arrow.textContent = "↗";
      row.append(number, info, personaStatus, arrow);
      roster.append(row);
    });
  }

  async function loadDashboard() {
    if (!supabase) {
      showError(window.nocturneSupabaseError || "Supabase is unavailable. Dashboard data could not be loaded.");
      return;
    }

    if (status && statusMessage) {
      status.dataset.state = "";
      statusMessage.textContent = "Loading workspace data…";
      status.hidden = false;
    }

    try {
      const [assets, publishedAssets, draftAssets, personas] = await Promise.all([
        supabase.from("media_assets").select("id", { count: "exact", head: true }),
        supabase.from("media_assets").select("id", { count: "exact", head: true }).eq("status", "published"),
        supabase.from("media_assets").select("id", { count: "exact", head: true }).eq("status", "draft"),
        supabase.from("personas").select("id,name,tagline,is_active").order("name", { ascending: true })
      ]);

      const failedQuery = [
        ["media assets", assets],
        ["published assets", publishedAssets],
        ["draft assets", draftAssets],
        ["personas", personas]
      ].find(([, result]) => result.error);
      if (failedQuery) {
        throw new Error(`Could not load ${failedQuery[0]}: ${failedQuery[1].error.message}`);
      }

      assetCount.textContent = String(assets.count ?? 0);
      personaCount.textContent = String(personas.data?.length ?? 0);
      publishedCount.textContent = String(publishedAssets.count ?? 0);
      draftCount.textContent = String(draftAssets.count ?? 0);
      renderPersonas(personas.data || []);

      if (statusMessage) statusMessage.textContent = "";
      if (status) status.hidden = true;
    } catch (error) {
      const rosterError = document.createElement("p");
      rosterError.className = "persona-status";
      rosterError.textContent = "Persona roster unavailable.";
      roster.replaceChildren(rosterError);
      showError(`Could not load dashboard data: ${error.message}`);
      console.error("Admin dashboard data failed to load.", error);
    }
  }

  if (window.nocturneAdminAuthorized) {
    void loadDashboard();
  } else {
    window.addEventListener("nocturne-admin-authorized", () => void loadDashboard(), { once: true });
  }
})();
