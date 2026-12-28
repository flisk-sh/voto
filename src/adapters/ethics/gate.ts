// The ethics gate for new products (flisk-sh/connectors ADR 0174): a product from a place that is blocked for all of Flisk is refused, and
// the answer does not say why. The list is connectors.flisk.si/ethics/rules.json, read at most once in five minutes, and `ethics-rules.json`
// is a copy for when it cannot be read. The check, `ethics.js`, comes from flisk-sh/gel: never edit it here.
import { judge, loadRules } from "./ethics.js";
import COPY from "./ethics-rules.json";

type Get = (url: string, init?: RequestInit) => Promise<Response>;

/** Is one of these addresses blocked? */
export const gate = (get: Get) => async (addresses: (string | null | undefined)[]): Promise<boolean> => {
  const rules = await loadRules((url: string, init?: RequestInit) => get(url, init), COPY);
  return addresses.some((a) => a && judge(a, rules) === "blocked");
};
