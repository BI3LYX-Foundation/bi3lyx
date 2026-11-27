import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalizer, isSupportedLocale, translate } from "../language.js";

function makeDocument(text, attributes = {}) {
  const textNode = { nodeValue: text };
  const elements = Object.entries(attributes).map(([name, value]) => {
    const values = new Map([[name, value]]);
    return {
      getAttribute: (attribute) => values.get(attribute) ?? null,
      setAttribute: (attribute, nextValue) => values.set(attribute, nextValue),
      values,
    };
  });
  const selector = { value: "" };
  const document = {
    documentElement: {},
    body: {},
    defaultView: { NodeFilter: { SHOW_TEXT: 4 } },
    createTreeWalker: () => {
      let visited = false;
      return { nextNode: () => (visited ? null : ((visited = true), textNode)) };
    },
    querySelectorAll: () => elements,
    getElementById: (id) => id === "language" ? selector : null,
  };
  return { document, textNode, elements, selector };
}

test("English is the default and locale selection persists across localizer instances", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const first = makeDocument("Paramètres", { placeholder: "Saisissez vos 24 mots" });
  const localizer = createLocalizer(first.document, storage);
  assert.equal(localizer.locale, "en");
  assert.equal(first.document.documentElement.lang, "en");
  assert.equal(first.textNode.nodeValue, "Settings");
  assert.equal(first.elements[0].values.get("placeholder"), "Enter your 24 words");
  localizer.setLocale("it");
  assert.equal(first.textNode.nodeValue, "Impostazioni");
  assert.equal(values.get("bi3lyx-language"), "it");

  const restarted = makeDocument("Paramètres");
  assert.equal(createLocalizer(restarted.document, storage).locale, "it");
  assert.equal(restarted.textNode.nodeValue, "Impostazioni");
});

test("all supported locales translate wallet sync and backup errors", () => {
  for (const locale of ["en", "fr", "it", "es"]) {
    assert.equal(isSupportedLocale(locale), true);
    assert.ok(translate("Configurez les pairs du portefeuille et l’état chiffré avant la synchronisation", locale));
    assert.ok(translate("Le réseau de la sauvegarde ne correspond pas au réseau sélectionné", locale));
  }
  assert.equal(isSupportedLocale("de"), false);
  assert.equal(translate("Configure wallet peers and encrypted state before synchronizing", "es"),
    "Configura los pares del monedero y el estado cifrado antes de sincronizar");
});
