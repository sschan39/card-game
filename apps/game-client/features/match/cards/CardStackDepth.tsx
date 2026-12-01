import type { CSSProperties } from 'react';

export function CardStackDepth({ size }: { size: number }) {
  const layers = Math.min(Math.max(0, size - 1), 3);
  if (!layers) return null;

  return <span className="card-stack-depth" aria-hidden="true">
    {Array.from({ length: layers }, (_, index) => (
      <span key={index} className="card-stack-layer" style={{ '--layer': index + 1 } as CSSProperties} />
    ))}
  </span>;
}
