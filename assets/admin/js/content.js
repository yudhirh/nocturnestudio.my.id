(() => {
  const supabase = window.nocturneSupabase;
  const form = document.querySelector("#content-form");
  if (!form || !supabase) return;

  const fields = {
    heroEyebrow: document.querySelector("#hero-eyebrow"),
    heroTitle: document.querySelector("#hero-title"),
    heroAccent: document.querySelector("#hero-accent"),
    heroDescription: document.querySelector("#hero-description"),
    heroMeta: document.querySelector("#hero-meta"),
    studioLabel: document.querySelector("#studio-label"),
    studioTitle: document.querySelector("#studio-title"),
    studioAccent: document.querySelector("#studio-accent"),
    studioDescription: document.querySelector("#studio-description"),
    footerTagline: document.querySelector("#footer-tagline")
  };
  const defaultContent = {
    heroEyebrow: "Virtual identities · Visual worlds",
    heroTitle: "A world of",
    heroAccent: "her own.",
    heroDescription: "Where imagination becomes identity. We create virtual personas and visual stories with a point of view, a pulse, and a life beyond the frame.",
    heroMeta: "Independent by nature · Boundless by design",
    studioLabel: "A note from the studio / 001",
    studioTitle: "Not just a face.",
    studioAccent: "A feeling that stays.",
    studioDescription: "Nocturne Studio is an independent creative practice exploring the space between imagination and identity. We build fictional personas with intention: a visual language, a considered character, and the details that make a world feel lived in.",
    footerTagline: "Where imagination becomes identity."
  };
  const message = document.querySelector("#content-form-message");
  const saveButton = document.querySelector("#save-content");
  const statusLabel = document.querySelector("#content-record-status");
  const idInput = document.querySelector("#content-id");
  const statusInput = document.querySelector("#content-status");

  function setMessage(text, state = "") {
    message.textContent = text;
    message.dataset.state = state;
  }

  function setRecordStatus(status) {
    statusLabel.textContent = status || "Not saved";
    statusLabel.dataset.state = status || "";
  }

  function populate(content = defaultContent) {
    for (const [key, input] of Object.entries(fields)) {
      input.value = typeof content[key] === "string" ? content[key] : defaultContent[key];
    }
  }

  function readContent() {
    return Object.fromEntries(
      Object.entries(fields).map(([key, input]) => [key, input.value.trim()])
    );
  }

  async function loadContent() {
    setMessage("Loading homepage content…");
    const { data, error } = await supabase
      .from("site_content")
      .select("id,content_value,status")
      .eq("content_key", "homepage")
      .limit(2);
    if (error) throw new Error(`Could not load website content: ${error.message}`);
    const records = data || [];
    if (records.length > 1) {
      throw new Error("More than one homepage content record exists. Keep one record with content_key “homepage”.");
    }

    const record = records[0];
    if (record) {
      idInput.value = record.id;
      populate(record.content_value && typeof record.content_value === "object"
        ? record.content_value
        : defaultContent);
      statusInput.value = record.status;
      setRecordStatus(record.status);
    } else {
      idInput.value = "";
      populate();
      statusInput.value = "draft";
      setRecordStatus("Not saved");
    }
    setMessage("");
  }

  async function saveContent(event) {
    event.preventDefault();
    saveButton.disabled = true;
    setMessage("Saving homepage content…");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw new Error(`Could not verify the administrator session: ${userError.message}`);
      if (!userData.user) throw new Error("The administrator session has ended.");

      const values = {
        content_key: "homepage",
        content_value: readContent(),
        status: statusInput.value,
        updated_by: userData.user.id,
        updated_at: new Date().toISOString()
      };
      const query = idInput.value
        ? supabase.from("site_content").update(values).eq("id", idInput.value)
        : supabase.from("site_content").insert(values);
      const { data, error } = await query.select("id,status").single();
      if (error) throw new Error(`Could not save website content: ${error.message}`);
      if (!data) throw new Error("The saved homepage content could not be confirmed.");

      idInput.value = data.id;
      setRecordStatus(data.status);
      setMessage("Homepage content saved.", "success");
      window.setTimeout(() => {
        if (message.dataset.state === "success") setMessage("");
      }, 3500);
    } catch (error) {
      setMessage(error.message, "error");
      console.error("Website content save failed.", error);
    } finally {
      saveButton.disabled = false;
    }
  }

  async function start() {
    form.addEventListener("submit", (event) => void saveContent(event));
    try {
      await loadContent();
    } catch (error) {
      setMessage(error.message, "error");
      setRecordStatus("Unavailable");
      console.error("Website content initialization failed.", error);
    }
  }

  if (window.nocturneAdminAuthorized) {
    void start();
  } else {
    window.addEventListener("nocturne-admin-authorized", () => void start(), { once: true });
  }
})();
