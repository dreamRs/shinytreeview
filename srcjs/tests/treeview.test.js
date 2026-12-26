const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const repoRoot = path.resolve(__dirname, "..", "..");
const jqueryPath = path.join(
  repoRoot,
  "node_modules",
  "jquery",
  "dist",
  "jquery.min.js"
);
const bundlePath = path.join(repoRoot, "inst", "packer", "treeview.js");

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runInHeadlessBrowser(scriptBody) {
  const browser = findBrowser();
  assert.ok(browser, "A Chromium/Edge binary is required to run DOM tests");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shinytreeview-test-"));
  const htmlPath = path.join(tmpDir, "index.html");
  const userDataDir = path.join(tmpDir, "profile");
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<script src="${pathToFileURL(jqueryPath).href}"></script>
<script>
window.jQuery = window.$ = jQuery;
window.Shiny = {
  InputBinding: function() {},
  inputBindings: {
    _bindings: {},
    register: function(binding, name) {
      this._bindings[name] = binding;
    }
  },
  onInputChange: function() {}
};
</script>
<script src="${pathToFileURL(bundlePath).href}"></script>
</head>
<body>
<div id="root"></div>
<pre id="result"></pre>
<script>
${scriptBody}
</script>
</body>
</html>`;

  try {
    fs.writeFileSync(htmlPath, html, "utf8");
    const dom = execFileSync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--virtual-time-budget=3000",
        `--user-data-dir=${userDataDir}`,
        "--dump-dom",
        pathToFileURL(htmlPath).href
      ],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
    );
    const match = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/);
    assert.ok(match, "Expected #result element in dumped DOM");
    const decoded = match[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
    return JSON.parse(decoded);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("treeviewInput and treecheckInput reveal all ancestors for selected and expanded nodes", () => {
  const result = runInHeadlessBrowser(`
    function makeWidget(id, cls, options) {
      var el = document.createElement("div");
      el.id = id;
      el.className = cls;
      el.setAttribute("data-return", "name");
      var script = document.createElement("script");
      script.type = "application/json";
      script.setAttribute("data-for", id);
      script.textContent = JSON.stringify(options);
      el.appendChild(script);
      document.getElementById("root").appendChild(el);
      return el;
    }

    function snapshot(id) {
      var nodes = $("#" + id).data("treeview").getNodes();
      var out = {};
      nodes.forEach(function(n) {
        out[n.text] = {
          level: n.level,
          visible: n.state.visible,
          expanded: n.state.expanded,
          selected: n.state.selected,
          domHidden: n.$el ? n.$el.hasClass("node-hidden") : null
        };
      });
      return out;
    }

    var threeLevelData = [
      {
        text: "A",
        id: "f1",
        nodes: [
          { text: "A-1", id: "b1", nodes: [{ text: "item 1", id: "1" }] },
          { text: "A-2", id: "b3", nodes: [{ text: "item 3", id: "3" }] }
        ]
      },
      {
        text: "B",
        id: "f2",
        nodes: [
          { text: "B-1", id: "b2", nodes: [{ text: "item 2", id: "2" }] },
          { text: "B-2", id: "b4", nodes: [{ text: "item 5", id: "5" }] }
        ]
      }
    ];

    var fourLevelData = [
      {
        text: "Africa",
        nodes: [
          {
            text: "Western Africa",
            nodes: [
              { text: "Benin", nodes: [{ text: "Cotonou" }] }
            ]
          },
          {
            text: "Eastern Africa",
            nodes: [
              { text: "Kenya", nodes: [{ text: "Nairobi" }] }
            ]
          }
        ]
      }
    ];

    $(function() {
      var tv = Shiny.inputBindings._bindings["shinytreeview.treeviewInput"];
      var tc = Shiny.inputBindings._bindings["shinytreeview.treecheckInput"];

      var elInitText = makeWidget("tv_init_text", "treeview-input", {
        config: { data: threeLevelData, multiSelect: false, levels: 1 },
        selected: ["item 1"],
        nodes_input: false
      });
      var initExpandEvents = 0;
      tv.initialize(elInitText);
      $("#tv_init_text").on("nodeExpanded", function() { initExpandEvents++; });

      var elInitId = makeWidget("tv_init_id", "treeview-input", {
        config: { data: threeLevelData, multiSelect: false, levels: 1 },
        selected: ["1"],
        nodes_input: false
      });
      tv.initialize(elInitId);

      var elUpdateSel = makeWidget("tv_update_sel", "treeview-input", {
        config: { data: threeLevelData, multiSelect: false, levels: 1 },
        nodes_input: false
      });
      tv.initialize(elUpdateSel);

      var elExpand3 = makeWidget("tv_expand_lvl3", "treeview-input", {
        config: { data: fourLevelData, multiSelect: false, levels: 1 },
        nodes_input: false
      });
      tv.initialize(elExpand3);

      var elExpand2Levels = makeWidget("tv_expand_2levels", "treeview-input", {
        config: { data: fourLevelData, multiSelect: false, levels: 1 },
        nodes_input: false
      });
      tv.initialize(elExpand2Levels);

      var elTreecheckExpand = makeWidget("tc_expand", "treecheck-input", {
        config: { data: fourLevelData, levels: 1, showCheckbox: true },
        nodes_input: false
      });
      tc.initialize(elTreecheckExpand);

      var pending = 6;
      function finish() {
        if (--pending > 0) return;
        document.getElementById("result").textContent = JSON.stringify({
          initExpandEvents: initExpandEvents,
          initText: snapshot("tv_init_text"),
          initId: snapshot("tv_init_id"),
          updateSel: snapshot("tv_update_sel"),
          expand3: snapshot("tv_expand_lvl3"),
          expand2Levels: snapshot("tv_expand_2levels"),
          treecheckExpand: snapshot("tc_expand")
        });
      }

      $("#tv_init_text").one("rendered", function() { setTimeout(finish, 0); });
      $("#tv_init_id").one("rendered", function() { setTimeout(finish, 0); });
      $("#tv_update_sel").one("rendered", function() {
        setTimeout(function() {
          tv.receiveMessage(elUpdateSel, { selected: ["item 5"] });
          finish();
        }, 0);
      });
      $("#tv_expand_lvl3").one("rendered", function() {
        setTimeout(function() {
          tv.receiveMessage(elExpand3, { expand: { nodeId: "0.0.0.0", options: { levels: 1 } } });
          finish();
        }, 0);
      });
      $("#tv_expand_2levels").one("rendered", function() {
        setTimeout(function() {
          tv.receiveMessage(elExpand2Levels, { expand: { nodeId: "0.0.0", options: { levels: 2 } } });
          finish();
        }, 0);
      });
      $("#tc_expand").one("rendered", function() {
        setTimeout(function() {
          tc.receiveMessage(elTreecheckExpand, { expand: { nodeId: "0.0.0", options: { levels: 1 } } });
          finish();
        }, 0);
      });
    });
  `);

  assert.equal(result.initExpandEvents, 0);

  // 1. Initial selected level-3 node by text with levels = 1
  for (const name of ["A", "A-1", "item 1"]) {
    assert.equal(result.initText[name].visible, true, `${name} should be visible`);
    assert.equal(result.initText[name].domHidden, false, `${name} should not have node-hidden`);
  }
  assert.equal(result.initText["A"].expanded, true);
  assert.equal(result.initText["A-1"].expanded, true);
  assert.equal(result.initText["item 1"].selected, true);
  assert.equal(result.initText["A-2"].visible, true);
  assert.equal(result.initText["A-2"].expanded, false);
  assert.equal(result.initText["item 3"].visible, false);
  assert.equal(result.initText["item 3"].domHidden, true);
  assert.equal(result.initText["B"].expanded, false);

  // 2. Initial selected level-3 node by id with levels = 1
  for (const name of ["A", "A-1", "item 1"]) {
    assert.equal(result.initId[name].visible, true);
    assert.equal(result.initId[name].domHidden, false);
  }
  assert.equal(result.initId["item 1"].selected, true);

  // 3. updateTreeview selected level-3 node with levels = 1
  for (const name of ["B", "B-2", "item 5"]) {
    assert.equal(result.updateSel[name].visible, true);
    assert.equal(result.updateSel[name].domHidden, false);
  }
  assert.equal(result.updateSel["B"].expanded, true);
  assert.equal(result.updateSel["B-2"].expanded, true);
  assert.equal(result.updateSel["item 5"].selected, true);
  assert.equal(result.updateSel["B-1"].expanded, false);

  // 4. expandTreeview on level-3 node reveals all ancestors up to root
  for (const name of ["Africa", "Western Africa", "Benin", "Cotonou"]) {
    assert.equal(result.expand3[name].visible, true);
    assert.equal(result.expand3[name].domHidden, false);
  }
  assert.equal(result.expand3["Eastern Africa"].expanded, false);

  // 5. expandTreeview with levels = 2 does not expand sibling branches
  for (const name of ["Africa", "Western Africa", "Benin", "Cotonou"]) {
    assert.equal(result.expand2Levels[name].visible, true);
    assert.equal(result.expand2Levels[name].domHidden, false);
  }
  assert.equal(result.expand2Levels["Eastern Africa"].expanded, false);
  assert.equal(result.expand2Levels["Kenya"].visible, false);

  // 6. expandTreeview on treecheckInput reveals ancestors as well
  for (const name of ["Africa", "Western Africa", "Benin"]) {
    assert.equal(result.treecheckExpand[name].visible, true);
    assert.equal(result.treecheckExpand[name].domHidden, false);
  }
  assert.equal(result.treecheckExpand["Eastern Africa"].expanded, false);
});
