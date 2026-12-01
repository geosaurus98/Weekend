export function Loading({ label = "Loading your weekend…" }: { label?: string }) {
  return (
    <div className="grid min-h-[40vh] place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 text-muted">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-line border-t-brand" />
        <span className="text-sm">{label}</span>
      </div>
    </div>
  );
}
