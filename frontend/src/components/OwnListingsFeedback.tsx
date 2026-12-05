export function OwnListingsFeedback({ message, retry }: { message?: string; retry: () => void }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-6 py-10 text-center">
      {message ? (
        <>
          <p role="alert">{message}</p>
          <button type="button" onClick={retry} className="mt-3 cursor-pointer font-semibold text-brand underline">
            Try again
          </button>
        </>
      ) : (
        <p role="status" className="text-muted">Loading your listings…</p>
      )}
    </div>
  );
}
