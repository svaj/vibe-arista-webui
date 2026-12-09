/**
 * #203 presentation primitive: the generic resource-form renderer. One client descriptor
 * (`ResourceFormDescriptor` from `arista-api-client/src/resources/resource-forms.ts`) in, one input
 * per field out — text, number, enum dropdown, or boolean toggle — with the client's own field-state
 * model (`unchanged` / `set` / `unset` / `default`) as the form's state.
 *
 * What this component deliberately does NOT do:
 *
 * - It never composes command text. Staging is the container's job through the #202 bridge
 *   (`features/forms/stage-form.ts` → `stageFormInput`), which runs the descriptor's own guards on the
 *   way to the transaction coordinator. This component only tracks and validates state.
 * - It never reads or writes a device. Seeding (`seed`) is a prop the container fills from its own
 *   read; the descriptor's `validate` hooks are the client's round-trip contract, not device claims.
 * - It never decides what the submit button does. `onSubmit` receives the whole form state; the
 *   container decides whether that means stage, preview, or refuse.
 *
 * ## The state machine, per field
 *
 * A field starts `unchanged` (or `set` when the container seeded it from its device read). Typing a
 * value moves it to `set`; clearing the input moves it back to `unchanged` — an empty input is "the
 * operator did not touch it", never "send an empty value" (DR-037: the client refuses `name` with no
 * value, and the `no` form is a different intent). The `unset` and `default` arms are explicit
 * per-field controls; a boolean field's `unset` arm (the interface form's inverted `shutdown` pair)
 * stays behind its `no form` button rather than an unchecked box, because unchecked is `unchanged`.
 *
 * Validation runs the descriptor's own `validate` hook on every `set` value as it is typed, and the
 * refusal text (the client's own message) renders under the field. The submit button is disabled
 * while any field carries a refusal, so a form that accepted what a verb would refuse never reaches
 * the stage action.
 *
 * ## The id is the container's, not the form's
 *
 * The resource id arrives as a prop and is never edited here: choosing WHICH resource to edit is a
 * screen decision (the VLAN screen's selector, an interface row's anchor), and a form that could
 * retype its own id would stage against an id the operator never picked. A refused id renders as an
 * alert and disables every control — the form says why, and stages nothing.
 */
import { useId, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { getFormDescriptor, initialFormState, validateForm } from '@devhax-heavy-industries/arista-eapi'
import type { FieldDescriptor, FieldState, FormState, ResourceFormKind } from '@devhax-heavy-industries/arista-eapi'

/** One field's seed: what the container read from the device. Absent or `undefined` = untouched. */
export type ResourceFormSeed = Readonly<Record<string, string | number | undefined>>
export type ResourceFormState = FormState<string>

export interface ResourceFormProps {
  /** The descriptor to render, e.g. `'vlan'`. The registry (`getFormDescriptor`) owns the fields. */
  readonly kind: ResourceFormKind
  /** The resource id (e.g. `'20'`). Validated by the descriptor's `validateId` on every render. */
  readonly id: string
  /** Optional per-field seeds from the container's device read; a seeded field starts `set`. */
  readonly seed?: ResourceFormSeed
  /** Whether seeds represent edits to stage (`set`) or read-only current values (`current`). */
  readonly seedMode?: 'set' | 'current'
  /** Optional operator-facing labels, keyed by the descriptor's field name. */
  readonly fieldLabels?: Readonly<Record<string, string>>
  /** Descriptor fields whose controls and state buttons are temporarily unavailable. */
  readonly disabledFields?: readonly string[]
  /** Called with the whole form state on submit. The container stages through the #202 bridge. */
  readonly onSubmit: (state: FormState<string>) => void
  /** Gate the submit button (busy, transaction in flight, probe verdict, …). */
  readonly disabled?: boolean
  /** Submit-button label; defaults to `'Add to transaction'` (the screens' standing copy). */
  readonly submitLabel?: string
  /** Accessible name for the form element; screens label their panels separately. */
  readonly label?: string
}

/** The seed's starting state: a seeded field is `set`, everything else `unchanged`. */
function seedState(descriptor: readonly FieldDescriptor<string>[], seed: ResourceFormSeed | undefined, seedMode: 'set' | 'current'): FormState<string> {
  const fields = descriptor.map((field) => field.field)
  if (seed === undefined || seedMode === 'current') return initialFormState(fields)
  const state = {} as Record<string, FieldState>
  for (const field of fields) {
    const value = seed[field]
    state[field] = value === undefined ? { status: 'unchanged' } : { status: 'set', value }
  }
  return state
}

/** The client's refusal text for one field's current state, or `undefined` when it is clean. */
function fieldRefusal(descriptor: FieldDescriptor<string>, state: FieldState): string | undefined {
  if (state.status !== 'set') return undefined
  try {
    descriptor.validate?.(state.value)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return undefined
}

/** The id's refusal text, or `undefined` — the descriptor's `validateId` is the client's own guard. */
function idRefusal(descriptor: { readonly validateId: (id: string) => void }, id: string): string | undefined {
  try {
    descriptor.validateId(id)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return undefined
}

export function ResourceForm({
  kind,
  id,
  seed,
  seedMode = 'set',
  fieldLabels = {},
  disabledFields = [],
  onSubmit,
  disabled = false,
  submitLabel = 'Add to transaction',
  label,
}: ResourceFormProps) {
  const descriptor = getFormDescriptor(kind)
  const formId = useId()
  const [state, setState] = useState<FormState<string>>(() => seedState(descriptor.fields, seed, seedMode))
  const [editedFields, setEditedFields] = useState<ReadonlySet<string>>(() => new Set())

  const idProblem = idRefusal(descriptor, id)
  const refusals = useMemo(() => {
    const map = new Map<string, string | undefined>()
    for (const field of descriptor.fields) map.set(field.field, fieldRefusal(field, state[field.field]))
    return map
  }, [descriptor.fields, state])
  const anyRefusal = idProblem !== undefined || [...refusals.values()].some((problem) => problem !== undefined)

  function setField(field: string, next: FieldState): void {
    setState((current) => ({ ...current, [field]: next }))
  }

  function editField(field: string, next: FieldState): void {
    setEditedFields((current) => new Set(current).add(field))
    setField(field, next)
  }

  function resetField(field: string): void {
    setEditedFields((current) => {
      const next = new Set(current)
      next.delete(field)
      return next
    })
    setField(field, { status: 'unchanged' })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || anyRefusal) return
    // The container's bridge (`stageFormInput`) re-runs `validateForm` on the way to the coordinator;
    // this is the same guards a second time, which is the point — the refusal must not depend on
    // which door an operator came through.
    validateForm(descriptor, id, state)
    onSubmit(state)
  }

  return <form className="resource-form" aria-label={label} onSubmit={submit} noValidate>
    {idProblem !== undefined && <p className="notice notice-error" role="alert">The {kind} id <code>{id}</code> is refused by the client: {idProblem}</p>}
    {descriptor.fields.map((field) => {
      const fieldState = state[field.field]
      const problem = refusals.get(field.field)
      const inputId = `${formId}-${field.field}`
      const noteId = `${formId}-${field.field}-note`
      const fieldDisabled = disabledFields.includes(field.field)
      const currentValue = seedMode === 'current' && !editedFields.has(field.field) ? seed?.[field.field] : undefined
      return <div className="resource-form-field" key={field.field}>
        <label htmlFor={inputId}>{fieldLabels[field.field] ?? field.field}</label>
        <FieldInput
          field={field}
          inputId={inputId}
          state={fieldState}
          currentValue={currentValue}
          invalid={problem !== undefined}
          disabled={disabled || fieldDisabled || idProblem !== undefined}
          describedBy={noteId}
          // An empty text is `unchanged`, never an empty `set` (DR-037): the client refuses a
          // value-less `name`, and "the operator cleared the field" means "they did not edit it".
          onSet={(value) => editField(field.field, value === '' ? { status: 'unchanged' } : { status: 'set', value })}
        />
        <p className="field-note" id={noteId}>
          <StateWord state={fieldState} currentValue={currentValue} />
          {problem !== undefined && <span className="resource-form-refusal">{problem}</span>}
        </p>
        <div className="resource-form-actions">
          {fieldState.status !== 'unset' && <button className="quiet-button" type="button" disabled={disabled || fieldDisabled || idProblem !== undefined} onClick={() => editField(field.field, { status: 'unset' })}>no form</button>}
          {fieldState.status !== 'default' && <button className="quiet-button" type="button" disabled={disabled || fieldDisabled || idProblem !== undefined} onClick={() => editField(field.field, { status: 'default' })}>default form</button>}
          {fieldState.status !== 'unchanged' && <button className="quiet-button" type="button" disabled={disabled || fieldDisabled} onClick={() => resetField(field.field)}>leave unchanged</button>}
        </div>
      </div>
    })}
    <button className="primary-button" type="submit" disabled={disabled || anyRefusal || idProblem !== undefined}>{disabled ? 'Working…' : submitLabel}</button>
  </form>
}

interface FieldInputProps {
  readonly field: FieldDescriptor<string>
  readonly inputId: string
  readonly state: FieldState
  readonly currentValue?: string | number
  readonly invalid: boolean
  readonly disabled: boolean
  /** The state/refusal note's id, so `aria-describedby` can reach it. */
  readonly describedBy: string
  readonly onSet: (value: string) => void
}

/** One field's input, chosen by the descriptor's `valueType` hint. An `unset`/`default` state
 *  disables the input — the operator asked for the `no`/`default` form, not a value. */
function FieldInput({ field, inputId, state, currentValue, invalid, disabled, describedBy, onSet }: FieldInputProps) {
  const locked = disabled || state.status === 'unset' || state.status === 'default'
  const described = invalid ? describedBy : undefined
  const displayedValue = state.status === 'set' ? String(state.value) : state.status === 'unchanged' ? currentValue === undefined ? '' : String(currentValue) : ''
  if (field.valueType === 'enum') {
    return <select
      id={inputId}
      value={displayedValue}
      disabled={locked}
      aria-invalid={invalid || undefined}
      aria-describedby={described}
      onChange={(event) => onSet(event.target.value)}
    >
      <option value="">— choose —</option>
      {(field.enumValues ?? []).map((value) => <option key={value} value={value}>{value}</option>)}
    </select>
  }
  if (field.valueType === 'boolean') {
    // The checkbox's checked state is the `set` arm; unchecked is `unchanged`, never `unset` —
    // the inverted `shutdown` pair's `unset` arm stays behind the explicit `no form` button.
    return <input
      id={inputId}
      type="checkbox"
      checked={state.status === 'set' || (state.status === 'unchanged' && currentValue === 'true')}
      disabled={locked}
      aria-invalid={invalid || undefined}
      aria-describedby={described}
      onChange={(event) => onSet(event.target.checked ? 'true' : '')}
    />
  }
  const inputMode = field.valueType === 'number' ? 'numeric' : undefined
  // The input shows the value only while the field is `set`; `unchanged` renders empty (the
  // operator has not touched it) and the state note says so in words. The text is fully controlled
  // by the form state — one element, no remount, focus survives every keystroke. A control
  // character the guard refuses stays in the state (and therefore in the input) because the
  // refusal disables the SUBMIT button, not the input: the operator sees the flagged value and
  // deletes it.
  //
  // An empty text is `unchanged`, never an empty `set` (DR-037): the client refuses `name` with no
  // value, and "the operator cleared the field" means "they did not edit it", not "send nothing".
  return <input
    id={inputId}
    type="text"
    inputMode={inputMode}
    value={displayedValue}
    disabled={locked}
    aria-invalid={invalid || undefined}
    aria-describedby={described}
    onChange={(event) => onSet(event.target.value)}
  />
}

/** The state word beside the input: what this field will stage, in the operator's language. */
function StateWord({ state, currentValue }: { readonly state: FieldState, readonly currentValue?: string | number }) {
  switch (state.status) {
    case 'unchanged': return <span className="resource-form-state">{currentValue === undefined ? 'unchanged — nothing will be staged for this field' : <>current value is <code>{String(currentValue)}</code> — nothing will be staged for this field</>}</span>
    case 'set': return <span className="resource-form-state">set — <code>{String(state.value)}</code> will be staged</span>
    case 'unset': return <span className="resource-form-state">the <code>no</code> form will be staged</span>
    case 'default': return <span className="resource-form-state">the <code>default</code> form will be staged</span>
  }
}