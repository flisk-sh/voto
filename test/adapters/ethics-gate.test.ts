import { expect, test } from "bun:test";
import { forgetRules } from "../../src/adapters/ethics/ethics.js";
import COPY from "../../src/adapters/ethics/ethics-rules.json";
import { gate } from "../../src/adapters/ethics/gate";

test("a blocked site or GitHub account is found in any of the addresses", async () => {
  forgetRules();
  const blocked = gate(async () => Response.json({ ...COPY, blocked: { domains: ["bad.example"], archive: [], github: ["acme"] } }));
  expect(await blocked([null, "https://good.example", "https://www.bad.example/x"])).toBe(true);
  expect(await blocked(["https://good.example", "https://github.com/Acme/tool"])).toBe(true);
  expect(await blocked(["https://good.example", "https://github.com/acme-two/tool", undefined])).toBe(false);
});

test("without an answer the copy of the list is used", async () => {
  forgetRules();
  expect(await gate(async () => { throw new Error("down"); })(["https://bad.example"])).toBe(false);
  forgetRules();
});
