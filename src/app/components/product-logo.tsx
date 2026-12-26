import { Avatar } from "@astryxdesign/core";

/** A product's logo, or a tile with its initials when it has none or the picture does not load (design-system, Thumbnail). The name always stands beside it. */
export function ProductLogo({ src, name }: { src?: string | null; name: string }) {
  return <Avatar src={src || undefined} name={name || "?"} size={64} shape="rounded" tooltip={false} aria-hidden="true" />;
}
