// A label as wide as the widest text it can show: every alternative sits in
// the same grid cell, only the current one is visible. A control whose text
// changes (a value, a state) then never resizes or moves its neighbours.
export function StableLabel({ alternatives, text }: { alternatives: string[]; text: string }) {
  const others = alternatives.filter((value, index) => value !== text && alternatives.indexOf(value) === index);
  return (
    <span className="stable-label">
      <span className="stable-label-current">{text}</span>
      {others.map((value) => (
        <span key={value} className="stable-label-spare" aria-hidden="true">
          {value}
        </span>
      ))}
    </span>
  );
}
