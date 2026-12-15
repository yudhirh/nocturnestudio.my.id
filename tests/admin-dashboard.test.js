const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const dashboardSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "admin", "js", "dashboard.js"),
  "utf8"
);
const settle = () => new Promise((resolve) => setImmediate(resolve));

function createElement() {
  const attributes = {};
  const children = [];
  return {
    attributes,
    children,
    dataset: {},
    hidden: false,
    textContent: "",
    append(...elements) {
      children.push(...elements);
    },
    replaceChildren(...elements) {
      children.splice(0, children.length, ...elements);
    },
    setAttribute(name, value) {
      attributes[name] = value;
    },
    querySelector(selector) {
      return selector === "p" ? children.find((child) => child.tagName === "p") || null : null;
    }
  };
}

function createDashboard({ results, initiallyAuthorized = true } = {}) {
  const loadStatus = createElement();
  loadStatus.append(Object.assign(createElement(), { tagName: "p" }));
  const elements = {
    "#dashboard-load-status": loadStatus,
    "#stat-assets": Object.assign(createElement(), { textContent: "—" }),
    "#stat-personas": Object.assign(createElement(), { textContent: "—" }),
    "#stat-published": Object.assign(createElement(), { textContent: "—" }),
    "#stat-drafts": Object.assign(createElement(), { textContent: "—" }),
    "#persona-roster": createElement(),
    "#persona-roster-count": createElement()
  };
  const queries = [];
  const logs = [];
  const supabase = {
    from(table) {
      const query = { table, filters: [], selection: null };
      queries.push(query);
      const result = results[table][queries.filter((item) => item.table === table).length - 1];
      const builder = {
        select(columns, options) {
          query.selection = { columns, options };
          return builder;
        },
        eq(column, value) {
          query.filters.push([column, value]);
          return builder;
        },
        order(column, options) {
          query.order = [column, options];
          return builder;
        },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject);
        }
      };
      return builder;
    }
  };
  const listeners = {};

  vm.runInNewContext(dashboardSource, {
    window: {
      nocturneSupabase: supabase,
      nocturneAdminAuthorized: initiallyAuthorized,
      addEventListener: (event, callback) => {
        listeners[event] = callback;
      }
    },
    document: {
      querySelector: (selector) => elements[selector] || null,
      createElement: (tagName) => Object.assign(createElement(), { tagName })
    },
    console: { error: (...args) => logs.push(args) }
  });

  return { elements, listeners, logs, queries };
}

test("dashboard loads admin counts and renders the database persona roster", async () => {
  const dashboard = createDashboard({
    results: {
      media_assets: [
        { count: 8, error: null },
        { count: 3, error: null },
        { count: 5, error: null }
      ],
      personas: [{
        data: [
          { id: "p1", name: "Layla Aurora", tagline: "Quiet things", is_active: true },
          { id: "p2", name: "Nanda Kirana", tagline: "", is_active: false }
        ],
        error: null
      }]
    }
  });
  await settle();

  assert.equal(dashboard.elements["#stat-assets"].textContent, "8");
  assert.equal(dashboard.elements["#stat-personas"].textContent, "2");
  assert.equal(dashboard.elements["#stat-published"].textContent, "3");
  assert.equal(dashboard.elements["#stat-drafts"].textContent, "5");
  assert.equal(dashboard.elements["#persona-roster"].children.length, 2);
  assert.equal(dashboard.elements["#persona-roster"].children[0].children[1].children[0].textContent, "Layla Aurora");
  assert.equal(dashboard.elements["#persona-roster"].children[1].children[2].textContent, "Inactive");
  assert.equal(dashboard.elements["#persona-roster-count"].textContent, "PERSONAS / 002");
  assert.deepEqual(dashboard.queries.filter((query) => query.table === "media_assets").map((query) => query.filters), [
    [],
    [["status", "published"]],
    [["status", "draft"]]
  ]);
  assert.equal(dashboard.elements["#dashboard-load-status"].hidden, true);
});

test("dashboard exposes query failures without replacing counts with zero", async () => {
  const dashboard = createDashboard({
    results: {
      media_assets: [
        { count: null, error: { message: "permission denied" } },
        { count: 0, error: null },
        { count: 0, error: null }
      ],
      personas: [{ data: [], error: null }]
    }
  });
  await settle();

  assert.equal(dashboard.elements["#stat-assets"].textContent, "—");
  assert.equal(dashboard.elements["#dashboard-load-status"].hidden, false);
  assert.match(dashboard.elements["#dashboard-load-status"].children[0].textContent, /Could not load media assets: permission denied/);
  assert.equal(dashboard.elements["#persona-roster"].children[0].textContent, "Persona roster unavailable.");
  assert.equal(dashboard.logs.length, 1);
});
