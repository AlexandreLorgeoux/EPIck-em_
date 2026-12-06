// Grey blocks the size of the content being loaded, so nothing jumps when
// it arrives. Screen readers hear `label` once instead.

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`oc-skeleton ${className}`} />;
}

// A loading section: its label for screen readers, then `count` cards
export function CardsSkeleton({
  label,
  count = 4,
  height = "h-36",
}: {
  label: string;
  count?: number;
  height?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Skeleton className="h-9 w-48" />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: count }, (_, i) => (
          <Skeleton key={i} className={height} />
        ))}
      </div>
    </div>
  );
}
