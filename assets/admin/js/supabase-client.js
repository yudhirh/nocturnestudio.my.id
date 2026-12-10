(() => {
  const config = {
    url: "https://eyxkkmrkvmtugmunxmje.supabase.co",
    publishableKey: "sb_publishable_1FS39BPxf3BZX5XYALCJjQ_Vwg2pFg8"
  };

  if (config.url === "REPLACE_WITH_SUPABASE_PROJECT_URL" || config.publishableKey === "REPLACE_WITH_SUPABASE_PUBLISHABLE_KEY") {
    window.nocturneSupabaseError = "Add the Supabase project URL and publishable key in assets/admin/js/supabase-client.js.";
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    window.nocturneSupabaseError = "Supabase could not be loaded. Check your connection and reload.";
    return;
  }

  try {
    window.nocturneSupabase = window.supabase.createClient(config.url, config.publishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true
      }
    });
  } catch (error) {
    window.nocturneSupabaseError = "Supabase could not be initialized: " + error.message;
  }
})();
