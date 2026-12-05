
export function BrandMark({
  size,
  accessibilityLabel,
  circular = false,
}: {
  size: number;
  accessibilityLabel?: string;
  circular?: boolean;
}) {
  return (
    <div
      className="brand-mark"
      role="img"
      aria-label={accessibilityLabel}
      style={{
        width: size,
        height: size,
        borderRadius: circular ? size / 2 : Math.round(size * 0.24),
      }}
    >
      <img
        src="/brand-mark.png"
        alt=""
        style={{ width: "72%", height: "72%" }}
      />
    </div>
  );
}
