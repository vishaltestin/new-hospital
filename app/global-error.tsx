"use client"

/** Last-resort boundary for failures in the root layout itself. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#f7f9fb",
          color: "#0f1b2d",
        }}
      >
        <div style={{ maxWidth: 420, textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 22, fontWeight: 600, margin: "0 0 8px" }}>
            DigitalFueled HMS is temporarily unavailable
          </h1>
          <p style={{ fontSize: 14, color: "#5b6b80", margin: "0 0 20px" }}>
            An unexpected error stopped the application from loading.
            {error.digest ? ` Reference ${error.digest}.` : ""}
          </p>
          <button
            onClick={reset}
            style={{
              background: "#0f6e74",
              color: "white",
              border: 0,
              borderRadius: 8,
              padding: "10px 18px",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  )
}
