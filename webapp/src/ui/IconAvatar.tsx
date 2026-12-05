import { MdiIcon } from "./MdiIcon";

// An icon in place of a person's picture (an anonymous author, a system
// notice): a ringed circle of the avatar's size.
export function IconAvatar({ icon, size, label }: { icon: string; size: number; label?: string }) {
  return (
    <span
      className="icon-avatar"
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <MdiIcon path={icon} size={Math.round(size / 2)} />
    </span>
  );
}
