import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync(new URL("../src/lib/theme.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function browser({ saved, systemDark = false, blocked = false } = {}) {
  let dark = false;
  const data = new Map([["bingo-web-game-v1", "saved game"]]);
  if (saved) data.set("bingo-web-theme", saved);
  const listeners = {};
  const media = {
    matches: systemDark,
    addEventListener: (_event, callback) => {
      listeners.media = callback;
    },
  };
  const context = createContext({
    exports: {},
    document: {
      documentElement: {
        classList: {
          toggle: (_name, value) => {
            dark = value ?? !dark;
            return dark;
          },
        },
      },
    },
    window: {
      matchMedia: () => media,
      addEventListener: (event, callback) => {
        listeners[event] = callback;
      },
    },
    localStorage: {
      getItem: (key) => {
        if (blocked) throw Error("blocked");
        return data.get(key) ?? null;
      },
      setItem: (key, value) => {
        if (blocked) throw Error("blocked");
        data.set(key, value);
      },
    },
  });
  runInContext(source, context);
  runInContext(context.exports.THEME_SCRIPT, context);
  return {
    isDark: () => dark,
    data,
    media,
    listeners,
    toggle: context.exports.toggleTheme,
  };
}

test("theme follows system preference until a saved choice overrides it", () => {
  const app = browser();
  assert.equal(app.isDark(), false);
  app.media.matches = true;
  app.listeners.media();
  assert.equal(app.isDark(), true);
  assert.equal(browser({ saved: "light", systemDark: true }).isDark(), false);
  assert.equal(browser({ saved: "dark" }).isDark(), true);
});

test("manual toggle persists across reloads without changing saved games", () => {
  const app = browser();
  app.toggle();
  assert.equal(app.isDark(), true);
  assert.equal(app.data.get("bingo-web-theme"), "dark");
  assert.equal(
    browser({ saved: app.data.get("bingo-web-theme") }).isDark(),
    true,
  );
  app.toggle();
  assert.equal(app.isDark(), false);
  assert.equal(app.data.get("bingo-web-theme"), "light");
  assert.equal(app.data.get("bingo-web-game-v1"), "saved game");
});

test("theme responds to other tabs and works when storage is blocked", () => {
  const app = browser();
  app.data.set("bingo-web-theme", "dark");
  app.listeners.storage({ key: "bingo-web-theme" });
  assert.equal(app.isDark(), true);
  app.data.delete("bingo-web-theme");
  app.listeners.storage({ key: null });
  assert.equal(app.isDark(), false);
  const restricted = browser({ systemDark: true, blocked: true });
  assert.equal(restricted.isDark(), true);
  assert.doesNotThrow(() => restricted.toggle());
  assert.equal(restricted.isDark(), false);
});
