/**
 * `resourceForms` — the resource-property form layer: one declarative descriptor per resource kind
 * (VLAN, switch port, interface, Port-Channel, user, IP interface, VRF) that a UI form can render, and
 * one pure `buildCommands` that turns a whole form state into the `CommandSpec[]` a config session
 * stages in a single transaction.
 *
 * This module **composes** — it never sends anything and never reads a device. Every command text it
 * emits is the same text the frozen resource verbs in this directory send (the `commandBuilder` /
 * `submodeCommands` pair, `command-builder.ts`), so a form's staged batch is byte-identical to what the
 * per-field verbs would have sent one transaction at a time. The point of the layer is the *batch*:
 * a form collects every changed property at once and stages them together (docs/SPEC-transaction-staging.md).
 *
 * ## Field-state model
 *
 * Each field's form state is one of:
 *
 * | state | meaning | commands emitted |
 * |---|---|---|
 * | `{ status: 'unchanged' }` | the operator did not touch it | none |
 * | `{ status: 'set', value }` | the operator gave it a value | the `set` form |
 * | `{ status: 'unset' }` | the operator cleared the value | the `no` form |
 * | `{ status: 'default' }` | the operator asked for the factory default | the `default` form |
 *
 * `unchanged` is the default so a partially-filled form stages only what the operator actually edited.
 *
 * ## Ordering
 *
 * Commands come out in descriptor order, and a field that owns a submode (VLAN name/state, switchport
 * mode/access/native/allowed, interface description/mtu, Port-Channel min-links/fallback/timeout, user
 * privilege/role/sshkey, IP-interface address/mtu, VRF rd/description) is emitted as one
 * `submodeCommands` batch under its parent line — the same shape the resource verbs use, so the device
 * sees `vlan 20` / `name NEW` as one submode entry rather than two top-level lines.
 *
 * ## What this layer deliberately does NOT do
 *
 * * It does not validate against the device. The resource verbs keep their own `assert*` guards; this
 *   layer reuses the same guards where they are exported (`assertVlanId`, `assertVlanName`, …) and
 *   otherwise relies on the descriptor's `validate` hook, which the UI calls before staging.
 * * It does not read. A form seeds its initial state from the resource's `getAll()` record; that is the
 *   UI's job, not this module's.
 * * It does not commit. The returned `CommandSpec[]` is what the caller hands to
 *   `ConfigSession.run()` / the app-wide transaction coordinator.
 */

import { commandBuilder, submodeCommands } from './command-builder'
import type { CommandOptions } from './types'
import type { CommandSpec } from '../types/eapi'

// ---------------------------------------------------------------------------
// Field-state model
// ---------------------------------------------------------------------------

/** The four states a form field can be in. See the table in the module header. */
export type FieldStatus = 'unchanged' | 'set' | 'unset' | 'default'

/** One field's form state. `value` is present only when `status === 'set'`. */
export type FieldState<V = string> =
  | { readonly status: 'unchanged' }
  | { readonly status: 'set'; readonly value: V }
  | { readonly status: 'unset' }
  | { readonly status: 'default' }

/** A whole form's state: one entry per field key. */
export type FormState<F extends string, V> = Readonly<Record<F, FieldState<V>>>

/** The initial state of a form: every field `unchanged`. */
export function initialFormState<F extends string, V>(fields: readonly F[]): FormState<F, V> {
  const state = {} as Record<F, FieldState<V>>
  for (const field of fields) state[field] = { status: 'unchanged' }
  return state
}

// ---------------------------------------------------------------------------
// Descriptor types
// ---------------------------------------------------------------------------

/**
 * One field's descriptor. `parent` is the submode line the field's command is sent under (e.g.
 * `vlan 20` for a VLAN's `name`); when absent the command is top-level. `mode` picks the command
 * builder arm for `set`/`unset`/`default` — most fields are `'set'`, a few (e.g. `shutdown`) are
 * `'no'`-only.
 */
export interface FieldDescriptor<F extends string, V> {
  /** The field key, as it appears in {@link FormState}. */
  readonly field: F
  /** The submode parent line, or `undefined` for a top-level command. */
  readonly parent?: (id: string) => string | undefined
  /** The command stem (e.g. `'name'`, `'switchport mode'`, `'mtu'`). */
  readonly command: string
  /** How to compose the `set` arm. Defaults to `{ value }`. */
  readonly setOptions?: (value: V) => CommandOptions
  /** How to compose the `unset` arm. Defaults to `{ mode: 'no' }`. */
  readonly unsetOptions?: () => CommandOptions
  /** How to compose the `default` arm. Defaults to `{ mode: 'default' }`. */
  readonly defaultOptions?: () => CommandOptions
  /** Optional UI hint: the value type, for rendering a text/number/enum input. */
  readonly valueType?: 'string' | 'number' | 'boolean' | 'enum'
  /** Optional UI hint: the enum values when `valueType === 'enum'`. */
  readonly enumValues?: readonly string[]
  /** Optional client-side validation hook. Throw to refuse; the UI calls this before staging. */
  readonly validate?: (value: V) => void
}

/** One resource kind's form descriptor: the id grammar plus the field list. */
export interface ResourceFormDescriptor<F extends string, V> {
  /** The resource kind, e.g. `'vlan'`, `'switchport'`, `'interface'`. */
  readonly kind: string
  /** Validate the resource id (e.g. `assertVlanId`). Throw to refuse. */
  readonly validateId: (id: string) => void
  /** The fields this form can edit, in emission order. */
  readonly fields: readonly FieldDescriptor<F, V>[]
}

// ---------------------------------------------------------------------------
// Command composition
// ---------------------------------------------------------------------------

/**
 * Compose the command(s) for one field in one state. Returns `undefined` when the state is
 * `unchanged` (no commands). A `set` state with no value throws — the caller must not stage a
 * half-filled field.
 */
function composeField<F extends string, V>(
  descriptor: FieldDescriptor<F, V>,
  id: string,
  state: FieldState<V>,
): CommandSpec[] | undefined {
  if (state.status === 'unchanged') return undefined

  const parent = descriptor.parent?.(id)
  const stem = descriptor.command

  let options: CommandOptions
  if (state.status === 'set') {
    if (state.value === undefined) {
      throw new Error(`field ${descriptor.field}: status 'set' requires a value`)
    }
    options = descriptor.setOptions?.(state.value) ?? { value: state.value }
  } else if (state.status === 'unset') {
    options = descriptor.unsetOptions?.() ?? { mode: 'no' }
  } else {
    options = descriptor.defaultOptions?.() ?? { mode: 'default' }
  }

  // Compose the command string via the shared builder.
  const command: CommandSpec = commandBuilder(stem, options)

  // Wrap in the submode when the field has a parent.
  if (parent !== undefined) {
    return submodeCommands(parent, [command])
  }
  return [command]
}

/**
 * Build the `CommandSpec[]` for one resource's whole form state. The returned array is what the caller
 * hands to `ConfigSession.run()` or the app-wide transaction coordinator.
 *
 * @param descriptor the resource kind's descriptor
 * @param id the resource id (e.g. `'20'` for VLAN 20, `'Ethernet1'` for an interface)
 * @param state the form's current state
 * @returns the commands to stage, in descriptor order
 * @throws when `validateId` refuses the id, or a `set` field has no value
 */
export function buildCommands<F extends string, V>(
  descriptor: ResourceFormDescriptor<F, V>,
  id: string,
  state: FormState<F, V>,
): CommandSpec[] {
  descriptor.validateId(id)

  // Group commands by their submode parent, preserving descriptor order.
  const byParent = new Map<string | undefined, CommandSpec[]>()
  for (const field of descriptor.fields) {
    const fieldCommands = composeField(field, id, state[field.field])
    if (fieldCommands === undefined) continue
    const parent = field.parent?.(id)
    const list = byParent.get(parent) ?? []
    // composeField returns [parent, command] when there is a parent; strip the parent for grouping.
    if (parent !== undefined) {
      list.push(fieldCommands[fieldCommands.length - 1]) // the command is the last element
    } else {
      list.push(...fieldCommands)
    }
    byParent.set(parent, list)
  }

  // Flatten: for each parent, emit the parent line once followed by its commands.
  const commands: CommandSpec[] = []
  for (const [parent, fieldCommands] of byParent) {
    if (parent !== undefined) {
      commands.push(parent)
      commands.push(...fieldCommands)
    } else {
      commands.push(...fieldCommands)
    }
  }
  return commands
}

// ---------------------------------------------------------------------------
// Concrete descriptors
// ---------------------------------------------------------------------------

/** The VLAN form descriptor. Fields: name, state, trunk-groups (the last is a list, handled separately). */
export const vlanForm: ResourceFormDescriptor<'name' | 'state', string> = {
  kind: 'vlan',
  validateId: (id) => {
    const n = Number(id)
    if (!Number.isInteger(n) || n < 1 || n > 4094) {
      throw new Error(`invalid vlan id ${id} — expected an integer in 1..4094`)
    }
  },
  fields: [
    {
      field: 'name',
      parent: (id) => `vlan ${id}`,
      command: 'name',
      valueType: 'string',
    },
    {
      field: 'state',
      parent: (id) => `vlan ${id}`,
      command: 'state',
      valueType: 'enum',
      enumValues: ['active', 'suspend'],
    },
  ],
}

/** The switchport form descriptor. Fields: mode, access-vlan, native-vlan, allowed-vlans. */
export const switchportForm: ResourceFormDescriptor<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans', string> = {
  kind: 'switchport',
  validateId: (id) => {
    if (!/^(?:Ethernet|Port-Channel)[0-9]+(?:\/[0-9]+)*$/u.test(id)) {
      throw new Error(`invalid switchport name ${id} — expected Ethernet<N> or Port-Channel<N>`)
    }
  },
  fields: [
    {
      field: 'mode',
      parent: (id) => `interface ${id}`,
      command: 'switchport mode',
      valueType: 'enum',
      enumValues: ['access', 'trunk', 'dot1q-tunnel', 'private-vlan'],
    },
    {
      field: 'accessVlan',
      parent: (id) => `interface ${id}`,
      command: 'switchport access vlan',
      valueType: 'number',
    },
    {
      field: 'nativeVlan',
      parent: (id) => `interface ${id}`,
      command: 'switchport trunk native vlan',
      valueType: 'number',
    },
    {
      field: 'allowedVlans',
      parent: (id) => `interface ${id}`,
      command: 'switchport trunk allowed vlan',
      valueType: 'string',
    },
  ],
}

/** The interface form descriptor. Fields: description, mtu, shutdown (flag). */
export const interfaceForm: ResourceFormDescriptor<'description' | 'mtu' | 'shutdown', string> = {
  kind: 'interface',
  validateId: (id) => {
    if (id.trim() === '') throw new Error('invalid interface name: empty')
  },
  fields: [
    {
      field: 'description',
      parent: (id) => `interface ${id}`,
      command: 'description',
      valueType: 'string',
    },
    {
      field: 'mtu',
      parent: (id) => `interface ${id}`,
      command: 'mtu',
      valueType: 'number',
    },
    {
      field: 'shutdown',
      parent: (id) => `interface ${id}`,
      // The `shutdown` field is inverted: `set` means `no shutdown` (bring it up), `unset` means `shutdown`.
      command: 'shutdown',
      setOptions: () => ({ mode: 'no' }),
      unsetOptions: () => ({ value: true }),
      defaultOptions: () => ({ mode: 'default' }),
    },
  ],
}

/** The Port-Channel form descriptor. Fields: min-links, lacp-fallback, lacp-timeout. */
export const portChannelForm: ResourceFormDescriptor<'minLinks' | 'lacpFallback' | 'lacpTimeout', string> = {
  kind: 'port-channel',
  validateId: (id) => {
    if (!/^Port-Channel[0-9]+$/u.test(id)) {
      throw new Error(`invalid Port-Channel name ${id} — expected Port-Channel<N>`)
    }
  },
  fields: [
    {
      field: 'minLinks',
      parent: (id) => `interface ${id}`,
      command: 'port-channel min-links',
      valueType: 'number',
    },
    {
      field: 'lacpFallback',
      parent: (id) => `interface ${id}`,
      command: 'port-channel lacp fallback',
      valueType: 'enum',
      enumValues: ['individual', 'static'],
    },
    {
      field: 'lacpTimeout',
      parent: (id) => `interface ${id}`,
      command: 'port-channel lacp fallback timeout',
      valueType: 'number',
    },
  ],
}

/** The user form descriptor. Fields: privilege, role, sshkey. */
export const userForm: ResourceFormDescriptor<'privilege' | 'role' | 'sshkey', string> = {
  kind: 'user',
  validateId: (id) => {
    if (id.trim() === '' || /\s/u.test(id)) {
      throw new Error(`invalid username ${id} — expected a single token`)
    }
  },
  fields: [
    {
      field: 'privilege',
      // The command stem includes the id, so parent is undefined (top-level).
      command: 'privilege',
      parent: (id) => `username ${id}`,
      valueType: 'number',
    },
    {
      field: 'role',
      command: 'role',
      parent: (id) => `username ${id}`,
      valueType: 'string',
    },
    {
      field: 'sshkey',
      command: 'sshkey',
      parent: (id) => `username ${id}`,
      valueType: 'string',
    },
  ],
}

/** The IP-interface form descriptor. Fields: address, mtu. */
export const ipInterfaceForm: ResourceFormDescriptor<'address' | 'mtu', string> = {
  kind: 'ip-interface',
  validateId: (id) => {
    if (id.trim() === '') throw new Error('invalid interface name: empty')
  },
  fields: [
    {
      field: 'address',
      parent: (id) => `interface ${id}`,
      command: 'ip address',
      valueType: 'string',
    },
    {
      field: 'mtu',
      parent: (id) => `interface ${id}`,
      command: 'mtu',
      valueType: 'number',
    },
  ],
}

/** The VRF form descriptor. Fields: rd, description. */
export const vrfForm: ResourceFormDescriptor<'rd' | 'description', string> = {
  kind: 'vrf',
  validateId: (id) => {
    if (id.trim() === '') throw new Error('invalid VRF name: empty')
  },
  fields: [
    {
      field: 'rd',
      command: 'rd',
      parent: (id) => `vrf instance ${id}`,
      valueType: 'string',
    },
    {
      field: 'description',
      command: 'description',
      parent: (id) => `vrf instance ${id}`,
      valueType: 'string',
    },
  ],
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** The resource kinds this module knows how to build forms for. */
export type ResourceFormKind = 'vlan' | 'switchport' | 'interface' | 'port-channel' | 'user' | 'ip-interface' | 'vrf'

/** The registry: one descriptor per kind. */
export const resourceForms = {
  vlan: vlanForm,
  switchport: switchportForm,
  interface: interfaceForm,
  'port-channel': portChannelForm,
  user: userForm,
  'ip-interface': ipInterfaceForm,
  vrf: vrfForm,
} as const satisfies Record<ResourceFormKind, ResourceFormDescriptor<string, string>>

/** Get the descriptor for one kind. */
export function getFormDescriptor(kind: ResourceFormKind): ResourceFormDescriptor<string, string> {
  return resourceForms[kind]
}