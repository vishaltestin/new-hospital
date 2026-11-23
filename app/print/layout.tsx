import type { Metadata } from "next"

import { requireSession } from "@/lib/rbac/guard"

export const metadata: Metadata = { robots: { index: false } }

/**
 * Chrome-free layout for printable documents. Colours are explicit (not theme
 * tokens) so a document looks the same in dark mode as on paper.
 */
export default async function PrintLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireSession()
  return (
    <div className="min-h-svh bg-neutral-100 text-neutral-900 print:bg-white">
      <style>{`
        @page { size: A4; margin: 12mm 12mm 14mm; }
        @media print {
          html, body { background: #fff !important; }
          .print-sheet { box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; }
          .avoid-break { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      {children}
    </div>
  )
}
