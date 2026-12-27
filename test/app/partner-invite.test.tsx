import { describe, expect, test } from "bun:test";
import { partnerInvite } from "../../src/app/lib/partner-invite";

describe("the invitation to the card swap (ADR-0021)", () => {
  test("a website of the maker's own opens a new card with the address and name filled in", () => {
    const link = new URL(partnerInvite("https://koi.example.com/pond", "Koi & Pond") ?? "");
    expect(link.origin + link.pathname).toBe("https://partners.flisk.si/new");
    expect(link.searchParams.get("url")).toBe("https://koi.example.com/pond");
    expect(link.searchParams.get("name")).toBe("Koi & Pond");
    expect(partnerInvite("https://koi-odykyi.app.flisk.si", "Koi")).not.toBeNull();
  });

  test("a long link leaves the name out, so it survives the sign-in", () => {
    const link = new URL(partnerInvite(`https://koi.example.com/${"a".repeat(100)}`, "\u6c60".repeat(60)) ?? "");
    expect(link.searchParams.has("name")).toBe(false);
    expect(link.pathname.length + link.search.length).toBeLessThanOrEqual(600);
  });

  test("no button where the exchange would refuse the address", () => {
    for (const website of [null, "", "not a link", "https://koi.example.com:8443/", "http://koi.example.com", "https://voto.flisk.si", "https://flisk.sh/x"]) {
      expect(partnerInvite(website, "Koi")).toBeNull();
    }
  });
});
