import type { ReactNode } from 'react'
import { useId } from 'react'

export interface EntitySummaryItem {
  readonly label: string
  readonly value: ReactNode
}

export interface EntitySummaryProps {
  readonly eyebrow: string
  readonly title: string
  readonly items: readonly EntitySummaryItem[]
  readonly note?: ReactNode
}

export function EntitySummary({ eyebrow, title, items, note }: EntitySummaryProps) {
  return <aside className="entity-summary" aria-label={`${title} current state`}>
    <p className="eyebrow">{eyebrow}</p>
    <h4>{title}</h4>
    <dl>
      {items.map((item) => <div key={item.label}>
        <dt>{item.label}</dt>
        <dd>{item.value}</dd>
      </div>)}
    </dl>
    {note !== undefined && <div className="field-note entity-summary-note">{note}</div>}
  </aside>
}

export interface EntityEditorProps {
  readonly eyebrow: string
  readonly title: string
  readonly index?: string
  readonly selector?: ReactNode
  readonly summary: ReactNode
  readonly children: ReactNode
}

export function EntityEditor({ eyebrow, title, index, selector, summary, children }: EntityEditorProps) {
  const headingId = useId()
  return <section className="panel entity-editor" aria-labelledby={headingId}>
    <div className="panel-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h3 id={headingId}>{title}</h3>
      </div>
      {index !== undefined && <span className="panel-index">{index}</span>}
    </div>
    {selector !== undefined && <div className="entity-editor-selector">{selector}</div>}
    <div className="entity-editor-grid">
      {summary}
      <div className="entity-editor-form">{children}</div>
    </div>
  </section>
}
