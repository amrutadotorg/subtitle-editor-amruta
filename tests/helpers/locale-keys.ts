import { readFileSync } from "node:fs";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

type JsonObject = { [key: string]: JsonValue };

export const flattenKeys = (value: JsonObject, prefix = ""): string[] =>
  Object.entries(value).flatMap(([key, child]) =>
    child !== null && typeof child === "object" && !Array.isArray(child)
      ? flattenKeys(child, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );

export const flattenLeaves = (
  value: JsonObject,
  prefix = "",
): Map<string, JsonValue> => {
  const leaves = new Map<string, JsonValue>();
  for (const [key, child] of Object.entries(value)) {
    const path = `${prefix}${key}`;
    if (child !== null && typeof child === "object" && !Array.isArray(child)) {
      for (const [leafPath, leaf] of flattenLeaves(child, `${path}.`)) {
        leaves.set(leafPath, leaf);
      }
    } else {
      leaves.set(path, child);
    }
  }
  return leaves;
};

export const loadCatalog = (locale: string): JsonObject =>
  JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as JsonObject;
