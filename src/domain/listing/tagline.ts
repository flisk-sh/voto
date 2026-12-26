/**
 * The tagline is optional. The database column still needs 1 to 70 characters, so a listing without one stores its name there (the seed
 * already did), and that stored name is read back as no tagline. No page then prints the name twice, and no migration is needed.
 */
export const storedTagline = (name: string, tagline: string | null | undefined): string => tagline?.trim() || name.trim();
export const shownTagline = (l: { name: string; tagline: string }): string => (l.tagline.trim() === l.name.trim() ? "" : l.tagline);
