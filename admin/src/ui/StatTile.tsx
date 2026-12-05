import type { ReactNode } from "react";

type Props = {
  label: string;
  value: string;
  detail?: ReactNode;
  delta?: ReactNode;
  emphasis?: boolean;
};

export function StatTile({ label, value, detail, delta, emphasis }: Props) {
  return (
    <div className={emphasis ? "tile tile-key" : "tile"}>
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {delta}
      <span className="tile-detail">{detail}</span>
    </div>
  );
}
