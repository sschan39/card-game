export function CardBack({ className = '' }: { className?: string }) {
  return <span className={`card-back ${className}`.trim()} aria-hidden="true" />;
}
