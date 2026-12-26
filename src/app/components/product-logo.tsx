import { Avatar } from "@astryxdesign/core";
import { tintOf } from "../../../theme/brand-css";

/** A product's logo, or a tinted tile with its initials when it has none or the picture does not load. The name always stands beside it. */
export function ProductLogo({ src, name, size = 64 }: { src?: string | null; name: string; size?: 48 | 64 | 96 | 128 }) {
  return (
    <span className="voto-tile" data-tint={src ? undefined : tintOf(name)} aria-hidden="true">
      <Avatar src={src || undefined} name={name || "?"} size={size} shape="rounded" tooltip={false} />
    </span>
  );
}
