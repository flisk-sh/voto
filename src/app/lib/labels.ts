/** The words people read for the codes the API stores ("developer-tools" is "Developer tools", "ios" is "iOS"). */
const NAMES: Record<string, string> = {
  ai: "AI", api: "API", cli: "CLI", ios: "iOS", macos: "macOS",
  one_time: "One-time purchase", quote: "Price on request",
};

export function labelOf(code: string): string {
  const known = Object.hasOwn(NAMES, code) ? NAMES[code] : undefined;
  if (known) return known;
  const words = code.replace(/[-_]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
