// The submit page is there for one box, so it opens with the cursor in it.
import { afterEach, describe, expect, test } from "bun:test";
import { type DomPage, openPage } from "../support/dom";
import { createWorld } from "../support/world";

// only a signed-in person gets the page
async function open(o: { hydrate?: boolean } = {}) {
  const w = createWorld();
  return openPage(w, "/submit", { ...o, cookie: (await w.signIn()).cookie });
}

let dom: DomPage | null = null;
afterEach(() => { dom?.close(); dom = null; });

describe("autofocus on /submit", () => {
  test("the server's page asks for the cursor in the link box, and in nothing else", async () => {
    dom = await open({ hydrate: false });
    const focused = [...dom.doc.querySelectorAll("[autofocus]")];
    expect(focused.map((e) => e.getAttribute("name"))).toEqual(["link"]);
  });
  // happy-dom does not act on the attribute; the browser does, from the server's HTML, before the script runs.
  test("the script takes the page over without a complaint", async () => {
    dom = await open();
    await dom.settle();
    expect(dom.errors).toEqual([]);
  });
});
