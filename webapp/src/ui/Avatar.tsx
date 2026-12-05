import { useState } from "react";

export function ProfileAvatar({
  avatarUri,
  name,
  size,
}: {
  avatarUri?: string | null;
  name: string;
  size: number;
}) {
  // A lapsed or missing picture shows the person's initial on a neutral
  // disc, never the brand mark (a user's post must not look official) and
  // never a broken image, until a fresh URL arrives.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (avatarUri && avatarUri !== failedUri) {
    return (
      <img
        className="profile-avatar-image"
        src={avatarUri}
        alt={name}
        width={size}
        height={size}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        onError={() => setFailedUri(avatarUri)}
      />
    );
  }
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";
  return (
    <span
      className="profile-avatar-initial"
      role="img"
      aria-label={name}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  );
}
