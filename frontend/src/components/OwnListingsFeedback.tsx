export function OwnListingsFeedback({ message, retry, loadingMessage = "Loading your listings…" }: { message?: string; retry: () => void; loadingMessage?: string }) {
  return (
    <div className="surface px-6 py-10 text-center">
      {message ? (
        <>
          <p role="alert">{message}</p>
          <button type="button" onClick={retry} className="mt-3 cursor-pointer font-semibold text-brand underline">
            Try again
          </button>
        </>
      ) : (
        <p role="status" className="text-muted">{loadingMessage}</p>
      )}
    </div>
  );
}
