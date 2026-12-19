import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { flattenKeys, loadCatalog } from "./helpers/locale-keys";

const SOURCE_DIRS = ["app", "components", "context", "hooks", "lib"];
const SOURCE_FILE = /\.(?:ts|tsx)$/;
const TRANSLATOR_DECLARATION =
  /\b(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:["']([^"']*)["'])?\s*\)/g;

// Metadata is read directly from the imported catalog object, not through `t`.
const DIRECT_MESSAGE_KEYS = [
  "metadata.title",
  "metadata.description",
  "metadata.keywords",
];

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory()
      ? walk(path)
      : SOURCE_FILE.test(path)
        ? [path]
        : [];
  });

const collectUsedKeys = (): { key: string; file: string }[] => {
  const used: { key: string; file: string }[] = [];
  for (const file of SOURCE_DIRS.flatMap(walk)) {
    const source = readFileSync(file, "utf8");
    const translators: { name: string; namespace: string }[] = [];
    for (const match of source.matchAll(TRANSLATOR_DECLARATION)) {
      translators.push({ name: match[1], namespace: match[2] ?? "" });
    }
    for (const { name, namespace } of translators) {
      const callPattern = new RegExp(
        `\\b${name}(?:\\.(?:rich|raw|markup))?\\(\\s*["']([^"']+)["']`,
        "g",
      );
      for (const match of source.matchAll(callPattern)) {
        used.push({
          key: namespace ? `${namespace}.${match[1]}` : match[1],
          file,
        });
      }
    }
  }
  return used;
};

test("every message key referenced in source exists in en.json", () => {
  const catalogKeys = new Set(flattenKeys(loadCatalog("en")));
  const used = collectUsedKeys();

  assert.ok(
    used.length > 100,
    `expected many message usages, got ${used.length}`,
  );
  for (const directKey of DIRECT_MESSAGE_KEYS) {
    assert.ok(catalogKeys.has(directKey), `direct key missing: ${directKey}`);
  }
  const missing = used.filter(({ key }) => !catalogKeys.has(key));
  assert.deepEqual(
    missing.map(({ key, file }) => `${file}: ${key}`),
    [],
    "message keys missing from messages/en.json",
  );
});
