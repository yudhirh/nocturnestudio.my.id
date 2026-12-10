const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const adminAuthSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "admin", "js", "admin-auth.js"),
  "utf8"
);
const loginSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "admin", "js", "login.js"),
  "utf8"
);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function createAdminPage({
  session = null,
  user = null,
  isAdmin = false,
  roleError = null,
  signOut = async () => ({ error: null })
} = {}) {
  const app = { hidden: true };
  const gate = { hidden: false, dataset: {} };
  const message = { textContent: "" };
  const loginLink = { hidden: true };
  const redirects = [];
  const listeners = {};
  const dispatchedEvents = [];
  const signOutOptions = [];
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({ data: { user }, error: null }),
      signOut: async (options) => {
        signOutOptions.push(options);
        return signOut(options);
      },
      onAuthStateChange: (callback) => {
        listeners.authState = callback;
        return {};
      }
    },
    rpc: async () => ({ data: isAdmin, error: roleError })
  };
  const elements = {
    "#admin-app": app,
    "#auth-gate": gate,
    "#auth-message": message,
    "#auth-login-link": loginLink,
    "#admin-logout": {
      addEventListener: (event, callback) => {
        listeners.logout = callback;
      }
    }
  };

  vm.runInNewContext(adminAuthSource, {
    window: {
      nocturneSupabase: supabase,
      location: { replace: (url) => redirects.push(url) },
      dispatchEvent: (event) => dispatchedEvents.push(event.type)
    },
    document: { querySelector: (selector) => elements[selector] || null },
    encodeURIComponent,
    Event
  });

  return { app, gate, message, loginLink, redirects, listeners, signOutOptions, dispatchedEvents };
}

function createLoginPage({ isAdmin = true, roleError = null, signInError = null } = {}) {
  const button = { disabled: false };
  const message = { textContent: "", dataset: {} };
  const redirects = [];
  const listeners = {};
  const signOutOptions = [];
  let session = null;
  const supabase = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      getUser: async () => ({
        data: { user: session ? { id: session.user.id } : null },
        error: null
      }),
      signInWithPassword: async () => {
        if (!signInError) {
          session = { user: { id: "test-user" } };
        }
        return { error: signInError };
      },
      signOut: async (options) => {
        signOutOptions.push(options);
        session = null;
        return { error: null };
      }
    },
    rpc: async () => ({ data: isAdmin, error: roleError })
  };
  const form = {
    querySelector: () => button,
    addEventListener: (event, callback) => {
      listeners.submit = callback;
    }
  };

  vm.runInNewContext(loginSource, {
    window: {
      nocturneSupabase: supabase,
      location: { search: "", replace: (url) => redirects.push(url) }
    },
    document: {
      querySelector: (selector) => selector === "#login-form" ? form : message
    },
    URLSearchParams,
    FormData: class {
      get(field) {
        return field === "email" ? "test@example.test" : "test-password";
      }
    }
  });

  return { button, message, redirects, listeners, signOutOptions };
}

test("anonymous dashboard access redirects to sign-in", async () => {
  const page = createAdminPage();
  await settle();

  assert.equal(page.app.hidden, true);
  assert.deepEqual(page.redirects, ["login.html"]);
});

test("validated active administrator can see the dashboard", async () => {
  const page = createAdminPage({
    session: { user: { id: "admin-1" } },
    user: { id: "admin-1" },
    isAdmin: true
  });
  await settle();

  assert.equal(page.app.hidden, false);
  assert.equal(page.gate.hidden, true);
  assert.deepEqual(page.dispatchedEvents, ["nocturne-admin-authorized"]);
});

test("non-admin or inactive administrator is signed out locally", async () => {
  const page = createAdminPage({
    session: { user: { id: "user-1" } },
    user: { id: "user-1" },
    isAdmin: false
  });
  await settle();

  assert.equal(page.app.hidden, true);
  assert.deepEqual(page.redirects, ["login.html?reason=not-admin"]);
  assert.equal(page.signOutOptions[0].scope, "local");
});

test("session identity mismatch fails closed", async () => {
  const page = createAdminPage({
    session: { user: { id: "session-user" } },
    user: { id: "validated-user" }
  });
  await settle();

  assert.equal(page.app.hidden, true);
  assert.deepEqual(page.redirects, ["login.html?reason=invalid-session"]);
});

test("role RPC failure leaves the dashboard hidden", async () => {
  const page = createAdminPage({
    session: { user: { id: "user-1" } },
    user: { id: "user-1" },
    roleError: { message: "RPC unavailable" }
  });
  await settle();

  assert.equal(page.app.hidden, true);
  assert.equal(page.loginLink.hidden, false);
  assert.match(page.message.textContent, /RPC unavailable/);
});

test("logout hides the dashboard immediately and signs out locally", async () => {
  let finishSignOut;
  const page = createAdminPage({
    session: { user: { id: "admin-1" } },
    user: { id: "admin-1" },
    isAdmin: true,
    signOut: () => new Promise((resolve) => {
      finishSignOut = resolve;
    })
  });
  await settle();

  const logoutPromise = page.listeners.logout();
  assert.equal(page.app.hidden, true);
  assert.equal(page.gate.hidden, false);
  finishSignOut({ error: null });
  await logoutPromise;

  assert.deepEqual(page.redirects, ["login.html?signed-out"]);
  assert.equal(page.signOutOptions[0].scope, "local");
});

test("sign-in redirects an authorized administrator to the dashboard", async () => {
  const page = createLoginPage();
  await settle();
  await page.listeners.submit({ preventDefault() {} });

  assert.deepEqual(page.redirects, ["./"]);
});

test("sign-in rejects non-admin or inactive accounts", async () => {
  const page = createLoginPage({ isAdmin: false });
  await settle();
  await page.listeners.submit({ preventDefault() {} });

  assert.match(page.message.textContent, /not authorized/);
  assert.equal(page.signOutOptions[0].scope, "local");
  assert.deepEqual(page.redirects, []);
});

test("sign-in fails closed when the admin role check errors", async () => {
  const page = createLoginPage({ roleError: { message: "RPC unavailable" } });
  await settle();
  await page.listeners.submit({ preventDefault() {} });

  assert.match(page.message.textContent, /RPC unavailable/);
  assert.deepEqual(page.redirects, []);
});

test("invalid credentials do not open the dashboard", async () => {
  const page = createLoginPage({ signInError: { message: "Invalid credentials" } });
  await settle();
  await page.listeners.submit({ preventDefault() {} });

  assert.match(page.message.textContent, /Invalid credentials/);
  assert.deepEqual(page.redirects, []);
});
