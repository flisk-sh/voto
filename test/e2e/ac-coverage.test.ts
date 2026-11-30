import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const spec = readFileSync("docs/features/voto/spec.md", "utf8");
const AC_IDS = [...new Set([...spec.matchAll(/^### (AC-\d+b?)\b/gm)].map((m) => m[1]!))];
/** Every `test(`/`it(` whose title names an AC, with its body up to the next test: a name alone is not coverage (review lap 2, R18). */
const tagged = walk("test")
  .filter((f) => /\.test\.tsx?$/.test(f) && !f.endsWith("ac-coverage.test.ts"))
  .flatMap((f) => {
    const lines = readFileSync(f, "utf8").split("\n");
    const out: { title: string; body: string }[] = [];
    lines.forEach((l, i) => {
      const group = /^describe\(/.test(l); // a top-level group tagged with an AC covers the tests inside it
      if (!group && !/\b(test|it)(\.skip)?\(/.test(l)) return;
      let end = i + 1;
      while (end < lines.length && !(group ? /^describe\(/ : /^\s*(test|it|describe)(\.skip)?\(/).test(lines[end]!)) end++;
      out.push({ title: l, body: lines.slice(i, end).join("\n") });
    });
    return out;
  });
const names = tagged.filter((t) => /\bexpect\(/.test(t.body) && !/\.skip\(/.test(t.title)).map((t) => t.title);

// AC-31 moved to docs/ranker-handoff.md (user decision), so section 5 lists 32.
describe("every acceptance criterion of spec section 5 is in a test name", () => {
  test("the spec lists its acceptance criteria", () => {
    expect(AC_IDS.length).toBe(32);
  });
  for (const id of AC_IDS) test(`${id} has a test`, () => {
    expect(names.filter((n) => new RegExp(`\\b${id}\\b`).test(n)).length).toBeGreaterThan(0);
  });
});
