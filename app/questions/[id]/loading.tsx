export default function QuestionDetailLoading() {
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="fixed left-0 right-0 top-0 z-50 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <div className="container flex items-center gap-4">
          <div className="h-9 w-24 animate-pulse rounded bg-muted" />
          <div className="h-6 w-32 animate-pulse rounded bg-muted" />
        </div>
      </header>
      <main className="container pt-16 pb-8">
        <div className="mx-auto max-w-3xl space-y-8">
          <div className="rounded-lg border bg-card p-6">
            <div className="mb-4 h-6 w-3/4 animate-pulse rounded bg-muted" />
            <div className="space-y-2">
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
          <div className="rounded-lg border bg-card p-6">
            <div className="mb-4 h-5 w-24 animate-pulse rounded bg-muted" />
            <div className="space-y-2">
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
              <div className="h-4 w-full animate-pulse rounded bg-muted" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
