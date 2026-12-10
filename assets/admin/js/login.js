(() => {
  const supabase = window.nocturneSupabase;
  const form = document.querySelector("#login-form");
  const message = document.querySelector("#login-message");
  const submitButton = form.querySelector("button[type='submit']");

  function showMessage(text, state) {
    message.textContent = text;
    message.dataset.state = state || "";
  }

  async function verifyAdministrator() {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      throw new Error("Could not check the sign-in session: " + sessionError.message);
    }

    const session = sessionData.session;
    if (!session) {
      return false;
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) {
      throw new Error("Could not validate the signed-in user: " + userError.message);
    }

    const user = userData.user;
    if (!user || user.id !== session.user.id) {
      return false;
    }

    const { data: isAdministrator, error: roleError } = await supabase.rpc("is_nocturne_admin");
    if (roleError) {
      throw new Error("Could not verify administrator access: " + roleError.message);
    }

    return isAdministrator === true;
  }

  if (!supabase) {
    showMessage(window.nocturneSupabaseError || "Supabase is unavailable. Check your connection and reload.", "error");
    submitButton.disabled = true;
    return;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("reason") === "not-admin") {
    showMessage("This account is not authorized to access the admin workspace.", "error");
  } else if (params.get("reason") === "invalid-session") {
    showMessage("Your session could not be validated. Please sign in again.", "error");
  } else if (params.has("signed-out")) {
    showMessage("You have been signed out.", "success");
  }

  verifyAdministrator().then((isAdministrator) => {
    if (isAdministrator) {
      window.location.replace("./");
    }
  }).catch((error) => {
    showMessage(error.message, "error");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitButton.disabled = true;
    showMessage("Signing in…");

    try {
      const formData = new FormData(form);
      const { error } = await supabase.auth.signInWithPassword({
        email: formData.get("email"),
        password: formData.get("password")
      });

      if (error) {
        throw error;
      }

      if (!(await verifyAdministrator())) {
        const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
        if (signOutError) {
          throw new Error("This account is not authorized, and its session could not be cleared: " + signOutError.message);
        }
        showMessage("This account is not authorized to access the admin workspace.", "error");
        return;
      }

      window.location.replace("./");
    } catch (error) {
      showMessage("Sign-in failed: " + error.message, "error");
    } finally {
      submitButton.disabled = false;
    }
  });
})();
