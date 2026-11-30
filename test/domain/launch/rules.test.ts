import { describe, expect, test } from "bun:test";
import { liveAt } from "../../../src/domain/launch/calendar";
import { isSharedHost, productKey } from "../../../src/domain/launch/product-key";
import { canMoveDay, isLocked, validLaunchDay } from "../../../src/domain/launch/rules";

describe("launch day range (AC-07, AC-08)", () => {
  const today = "2026-12-01";
  test("2 to 60 days ahead inclusive", () => {
    expect(validLaunchDay(today, "2026-12-03")).toBe(true);
    expect(validLaunchDay(today, "2027-01-30")).toBe(true);
    expect(validLaunchDay(today, "2026-12-02")).toBe(false);
    expect(validLaunchDay(today, "2026-12-01")).toBe(false);
    expect(validLaunchDay(today, "2027-01-31")).toBe(false);
    expect(validLaunchDay(today, "nonsense")).toBe(false);
  });
});

describe("move rule and lock (AC-23)", () => {
  const launch = { day: "2026-12-10", state: "scheduled" as const };
  test("can move until 2 days before the day", () => {
    expect(canMoveDay(liveAt("2026-12-07"), launch)).toBe(true);
    expect(canMoveDay(liveAt("2026-12-08"), launch)).toBe(true);
    expect(canMoveDay(liveAt("2026-12-09"), launch)).toBe(false);
    expect(canMoveDay(liveAt("2026-12-10"), launch)).toBe(false);
  });
  test("only a scheduled or flagged launch can move", () => {
    for (const s of ["live", "revealed", "rejected", "pulled"] as const)
      expect(canMoveDay(liveAt("2026-12-01"), { ...launch, state: s })).toBe(false);
    expect(canMoveDay(liveAt("2026-12-01"), { ...launch, state: "flagged" })).toBe(true);
  });
  test("a live launch is locked", () => {
    expect(isLocked({ state: "live" })).toBe(true);
    expect(isLocked({ state: "scheduled" })).toBe(false);
  });
});

describe("product key (AC-09)", () => {
  test("is the normalized website host", () => {
    expect(productKey("https://www.Example.COM/pricing?x=1", null)).toBe("example.com");
    expect(productKey("http://example.com:8080/a", null)).toBe("example.com");
    expect(productKey("https://app.example.com", null)).toBe("app.example.com");
  });
  test("falls back to the app store page when there is no website", () => {
    expect(productKey(null, "https://apps.apple.com/us/app/foo/id123?mt=8")).toBe("apps.apple.com/id123");
    expect(productKey("", "https://play.google.com/store/apps/details?id=a.b&hl=en")).toBe("play.google.com/store/apps/details?id=a.b");
  });
  test("R13: one Apple app is one product in every country and under any name; R12: one page of a Google Site is not a whole host", () => {
    const us = productKey(null, "https://apps.apple.com/us/app/a/id1");
    expect(productKey(null, "https://apps.apple.com/gb/app/a/id1")).toBe(us);
    expect(productKey(null, "https://apps.apple.com/de/app/another-name/id1?l=de")).toBe(us);
    expect(productKey(null, "https://itunes.apple.com/us/app/a/id1")).toBe(us);
    expect(productKey(null, "https://apps.apple.com/us/app/a/id2")).not.toBe(us);
    for (const url of ["https://sites.google.com/view/alice", "https://chromewebstore.google.com/detail/x/abc", "https://gumroad.com/l/x", "https://www.gumroad.com/l/x"]) expect(isSharedHost(url), url).toBe(true);
    expect(isSharedHost("https://alice.gumroad.com/")).toBe(false); // its own address
    expect(isSharedHost("https://alice.example.test/")).toBe(false);
  });
  test("N4: a host that hands every owner a subdomain and lets them hold many products there keys on the subdomain and the first path segment", () => {
    expect(productKey("https://alice.github.io/one", null)).toBe("alice.github.io/one");
    expect(productKey("https://alice.github.io/two/", null)).toBe("alice.github.io/two");
    expect(productKey("https://Alice.GitHub.io/one/docs?x=1", null)).toBe("alice.github.io/one");
    expect(productKey("https://alice.github.io/", null)).toBe("alice.github.io"); // the owner's own site
    expect(productKey("https://alice.gitlab.io/one", null)).not.toBe(productKey("https://alice.gitlab.io/two", null));
    expect(productKey("https://alice.itch.io/game-a", null)).toBe("alice.itch.io/game-a");
    expect(productKey("https://alice.gumroad.com/l/one", null)).toBe("alice.gumroad.com/l/one");
    expect(productKey("https://alice.gumroad.com/l/two", null)).not.toBe(productKey("https://alice.gumroad.com/l/one", null));
    expect(productKey("https://alice.example.test/one", null)).toBe("alice.example.test"); // an ordinary host is still the host
  });
  test("N4: a bare shared host can never be a product's website", () => {
    for (const url of ["https://github.io/", "https://gitlab.io/x", "https://www.itch.io/", "https://gumroad.com/l/x"]) expect(isSharedHost(url), url).toBe(true);
    expect(isSharedHost("https://alice.github.io/one")).toBe(false);
  });
  test("is null when neither is usable", () => {
    expect(productKey(null, null)).toBeNull();
    expect(productKey("not a url", null)).toBeNull();
  });
});

import { approvalOutcome } from "../../../src/domain/launch/rules";

describe("flagged launch approved late (spec section 8, user decision ASK 8; review lap 2, R15)", () => {
  test("the state of its day decides: a day not yet started schedules it, a day that started means the Maker picks a new day", () => {
    expect(approvalOutcome("scheduled")).toBe("schedule");
    expect(approvalOutcome(undefined)).toBe("schedule");
    for (const s of ["live", "revealed", "final"]) expect(approvalOutcome(s)).toBe("pick_new_day");
  });
  test("a launch waiting on a day that already started can always be given a new day; a normal one keeps the 2-day rule", () => {
    const now = liveAt("2026-12-10");
    expect(canMoveDay(now, { day: "2026-12-10", state: "scheduled" }, "live")).toBe(true);
    expect(canMoveDay(now, { day: "2026-12-10", state: "scheduled" }, "scheduled")).toBe(false);
    expect(canMoveDay(now, { day: "2026-12-10", state: "live" }, "live")).toBe(false);
    expect(canMoveDay(now, { day: "2026-12-10", state: "rejected" }, "live")).toBe(false);
  });
});
