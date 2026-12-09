/**
 * `stageForm` (#202) — the bridge between the client's resource-form layer and the app-wide
 * transaction coordinator: one pure function turns a whole form state into the
 * {@link StageTransactionInput} the coordinator appends, so a form's staged batch is reviewed and
 * committed as ONE transaction entry (docs/SPEC-transaction-staging.md).
 *
 * The command text itself is never composed here — `buildCommands` (the client's own layer) emits it
 * and runs the resource verbs' round-trip guards on the way, so a form that accepted what a verb
 * would refuse never reaches the device. This module adds only the transaction-side facts: the
 * source screen, the review copy, the risk notes, and the user-form's secret redaction.
 *
 * Error contract (DR-005 — refuse, don't soften):
 * - a bad id or value throws the client's own refusal message; the caller surfaces it as-is
 * - an empty batch (every field `unchanged`) is refused here rather than staged as a no-op entry
 * - a device error from `coordinator.append` propagates; the coordinator marks the transaction
 *   uncertain itself when a partial apply is possible
 */
import { buildCommands, getFormDescriptor } from '@devhax-heavy-industries/arista-eapi'
import type { FormState, ResourceFormDescriptor, ResourceFormKind } from '@devhax-heavy-industries/arista-eapi'

import { stageLines } from '../staged-batch'
import type { StageTransactionInput } from '../sessions/transaction'
import { redactSecrets } from '../users/users-rules'

export interface StageFormOptions {
  /** The screen staging the form, e.g. `'/vlans/manage'` — the review panel's origin column. */
  readonly source: string
  /** The review-panel action label, e.g. `'edit VLAN 20'`. */
  readonly action: string
  /** Risk notes the screen already knows (references, probe verdicts); appended after the form's own. */
  readonly risks?: readonly string[]
}

/**
 * Compose one resource form's staged transaction entry.
 *
 * @throws the client's refusal when the id or any `set` value fails the resource verb's guard, or
 *   when the whole form is unchanged (nothing to stage).
 */
export function stageFormInput<F extends string>(
  kind: ResourceFormKind,
  id: string,
  state: FormState<F>,
  options: StageFormOptions,
): StageTransactionInput {
  // The registry hands back `ResourceFormDescriptor<string>`; `buildCommands` is generic over the
  // field keys, and this function's `F` is only the caller's state shape — the descriptor's own
  // fields are what `state` is keyed by at the call site, so the widening is the honest read.
  const descriptor = getFormDescriptor(kind)
  // The form layer emits plain command lines (every descriptor's stem is a string), but its declared
  // return is `CommandSpec[]`; `stageLines` narrows that loudly rather than casting (staged-batch.ts).
  const commands = stageLines(buildCommands(descriptor as ResourceFormDescriptor<F>, id, state))
  if (commands.length === 0) {
    throw new Error(`nothing to stage: every field of the ${kind} form is unchanged — edit a value first (DR-037: an unchanged form is not a no-op transaction entry).`)
  }
  // The user form's sshkey line can carry key material; the review copy and the device diff both go
  // through the users screen's redaction so the Transaction Center never displays it (Users.tsx's
  // rule, reused rather than reinvented). Other kinds' commands cannot spell a `secret` line.
  const redact = kind === 'user' ? redactSecrets : undefined
  return {
    source: options.source,
    action: options.action,
    commands,
    display: redact === undefined ? [...commands] : commands.map(redact),
    risks: [...(options.risks ?? [])],
    ...(redact === undefined ? {} : { redactDiff: redact }),
  }
}