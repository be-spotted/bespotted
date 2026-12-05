import type { ItemFact } from "./itemFacts";

const VIDEO = /\.(mp4|webm|mov|m4v)(\?|$)/i;

export function Media({ url }: { url: string }) {
  return VIDEO.test(url) ? (
    <video src={url} controls playsInline preload="none" className="media" />
  ) : (
    <img src={url} alt="" className="media" loading="lazy" decoding="async" />
  );
}

export function FactList({ facts }: { facts: readonly ItemFact[] }) {
  if (facts.length === 0) return null;
  return (
    <dl className="facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd><code>{fact.value}</code></dd>
        </div>
      ))}
    </dl>
  );
}
