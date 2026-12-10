(() => {
  const supabase = window.nocturneSupabase;
  const app = document.querySelector("#admin-app");
  const gate = document.querySelector("#auth-gate");
  const message = document.querySelector("#auth-message");
  const loginLink = document.querySelector("#auth-login-link");
  window.nocturneAdminAuthorized = false;

  function showGateError(text) {
    message.textContent = text;
    gate.dataset.state = "error";
    loginLink.hidden = false;
  }

  async function signOutAndRedirect(reason) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      showGateError("Administrator access was denied, but the session could not be cleared: " + error.message);
      return;
    }

    window.location.replace("login.html?reason=" + encodeURIComponent(reason));
  }

  async function requireAdministrator() {
    if (!supabase) {
      showGateError(window.nocturneSupabaseError || "Supabase is unavailable. Access was not granted.");
      return;
    }

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        showGateError("Could not check the sign-in session: " + sessionError.message);
        return;
      }

      const session = sessionData.session;
      if (!session) {
        window.location.replace("login.html");
        return;
      }

      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) {
        await signOutAndRedirect("invalid-session");
        return;
      }

      const user = userData.user;
      if (!user || user.id !== session.user.id) {
        await signOutAndRedirect("invalid-session");
        return;
      }

      const { data: isAdministrator, error: roleError } = await supabase.rpc("is_nocturne_admin");
      if (roleError) {
        showGateError("Could not verify administrator access: " + roleError.message);
        return;
      }

      if (isAdministrator !== true) {
        await signOutAndRedirect("not-admin");
        return;
      }

      app.hidden = false;
      gate.hidden = true;
      window.nocturneAdminAuthorized = true;
      window.dispatchEvent(new Event("nocturne-admin-authorized"));
    } catch (error) {
      showGateError("Could not verify administrator access: " + error.message);
    }
  }

  if (supabase) {
    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        window.nocturneAdminAuthorized = false;
        app.hidden = true;
        gate.hidden = false;
        showGateError("Your session has ended. Please sign in again.");
      }
    });
  }

  document.querySelector("#admin-logout")?.addEventListener("click", async () => {
    if (!supabase) {
      showGateError(window.nocturneSupabaseError || "Supabase is unavailable.");
      return;
    }

    app.hidden = true;
    gate.hidden = false;
    message.textContent = "Signing out…";

    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) {
        showGateError("Could not sign out: " + error.message);
        app.hidden = true;
        gate.hidden = false;
        return;
      }

      window.location.replace("login.html?signed-out");
    } catch (error) {
      showGateError("Could not sign out: " + error.message);
      app.hidden = true;
      gate.hidden = false;
    }
  });

  requireAdministrator();
})();
