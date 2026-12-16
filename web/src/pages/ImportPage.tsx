import { CheckCircle2, FileSearch, FileUp, ShieldCheck } from 'lucide-react'
import { Card, SectionLabel } from '../components/ui'

/** Placeholder for milestone M7 (SPEC §6). */
export function ImportPage() {
  const steps = [
    { icon: FileUp, title: 'Upload', text: 'Drop one or more Fidelity statement PDFs (or Fidelity CSV downloads).' },
    { icon: FileSearch, title: 'Review', text: 'Check holdings, trades and dividends we read. Edit anything, untick what you don’t want.' },
    { icon: CheckCircle2, title: 'Approve & Import', text: 'Nothing is saved until you approve. You can undo an import later.' },
  ]
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-white">Import statement</h1>
        <p className="text-sm text-muted">Coming in milestone M7. Here's how it will work:</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <Card key={s.title}>
            <s.icon className="mb-2 text-gain" size={22} />
            <p className="font-semibold text-white">
              {i + 1}. {s.title}
            </p>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </Card>
        ))}
      </div>
      <div aria-disabled className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line/60 p-10 text-center opacity-60">
        <FileUp size={28} className="text-muted" />
        <p className="font-semibold text-white">Drop Fidelity PDF statements here</p>
        <p className="text-xs text-muted">Not available yet</p>
      </div>
      <Card>
        <SectionLabel className="mb-2">Privacy</SectionLabel>
        <p className="flex gap-2 text-sm text-soft">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-gain" />
          Only the last 4 digits of your account number are kept, and the PDF is deleted once you approve or discard it.
        </p>
      </Card>
    </div>
  )
}
