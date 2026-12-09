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
 * Commands come out in descriptor order. Fields that share a submode parent (VLAN name/state under
 * `vlan <id>`, the switchport lines under `interface <name>`, the user modifiers under `username <name>`,
 * the VRF fields under `vrf instance <name>`) are emitted under **one** parent line — the same shape the
 * resource verbs compose with `submodeCommands`, so the device sees `vlan 20` / `name NEW` / `state
 * active` as one submode entry rather than three.
 *
 * ## Validation
 *
 * Every descriptor's `validateId` and each field's `validate` hook is the resource module's own guard,
 * re-exported from `validators.ts` (#201): a form that accepted what the verb would refuse would stage
 * a command the device — or this client's own reader — could not round-trip. The UI calls
 * {@link validateForm} (or `buildCommands`, which validates too) before staging.
 *
 * ## What this layer deliberately does NOT do
 *
 * * It does not validate against the device. The device keeps authority (DR-005/DR-032); the guards
 *   here are the client's round-trip contract, not platform claims.
 * * It does not read. A form seeds its initial state from the resource's `getAll()` record; that is the
 *   UI's job, not this module's.
 * * It does not commit. The returned `CommandSpec[]` is what the caller hands to
 *   `ConfigSession.run()` / the app-wide transaction coordinator.
 */

import { commandBuilder } from './command-builder'
import type { CommandOptions } from './types'
import type { CommandSpec } from '../types/eapi'
import {
  assertInterfaceAddress,
  assertInterfaceDescription,
  assertInterfaceMtu,
  assertIpInterfaceMtu,
  assertLacpFallbackMode,
  assertL3InterfaceName,
  assertPortBandValue,
  assertPortChannelName,
  assertPrivilege,
  assertRole,
  assertSshKeyValue,
  assertSwitchportMode,
  assertSwitchportName,
  assertUsername,
  assertVlanId,
  assertVlanName,
  assertVlanState,
  assertVrfDescription,
  assertVrfName,
  assertVrfRd,
} from './validators'

// ---------------------------------------------------------------------------
// Field-state model
// ---------------------------------------------------------------------------

/** The four states a form field can be in. See the table in the module header. */
export type FieldStatus = 'unchanged' | 'set' | 'unset' | 'default'

/**
 * The value a form field carries. A form input is always text until the UI parses it; the descriptors
 * say which fields are numbers via `valueType`, and the `validate` hooks refuse what they cannot read
 * back (a string where a number belongs is exactly the "UI forgot to parse its form field" case the
 * resource guards name, e.g. `assertVlanId`'s refusal).
 */
export type FieldValue = string | number

/** One field's form state. `value` is present only when `status === 'set'`. */
export type FieldState<V = FieldValue> =
  | { readonly status: 'unchanged' }
  | { readonly status: 'set'; readonly value: V }
  | { readonly status: 'unset' }
  | { readonly status: 'default' }

/** A whole form's state: one entry per field key. */
export type FormState<F extends string> = Readonly<Record<F, FieldState>>

/**
 * The initial state of a form: every field `unchanged`.
 *
 * @example
 * ```ts
 * initialFormState(['name', 'state'])
 * // → { name: { status: 'unchanged' }, state: { status: 'unchanged' } }
 * ```
 */
export function initialFormState<F extends string>(fields: readonly F[]): FormState<F> {
  const state = {} as Record<F, FieldState>
  for (const field of fields) state[field] = { status: 'unchanged' }
  return state
}

// ---------------------------------------------------------------------------
// Descriptor types
// ---------------------------------------------------------------------------

/**
 * One field's descriptor. `parent` is the submode line the field's command is sent under (e.g.
 * `vlan 20` for a VLAN's `name`); when absent the command is top-level. `command` is the command stem
 * as a function of the id, because some stems carry the id themselves (`username <name> privilege`).
 */
export interface FieldDescriptor<F extends string> {
  /** The field key, as it appears in {@link FormState}. */
  readonly field: F
  /** The submode parent line, or `undefined` for a top-level command. */
  readonly parent?: (id: string) => string | undefined
  /** The command stem (e.g. `'name'`, `'switchport mode'`, `` `username ${id} privilege` ``). */
  readonly command: (id: string) => string
  /** How to compose the `set` arm. Defaults to `{ value }`. */
  readonly setOptions?: (value: FieldValue) => CommandOptions
  /** How to compose the `unset` arm. Defaults to `{ mode: 'no' }`. */
  readonly unsetOptions?: () => CommandOptions
  /** How to compose the `default` arm. Defaults to `{ mode: 'default' }`. */
  readonly defaultOptions?: () => CommandOptions
  /** Optional UI hint: the value type, for rendering a text/number/enum input. */
  readonly valueType?: 'string' | 'number' | 'boolean' | 'enum'
  /** Optional UI hint: the enum values when `valueType === 'enum'`. */
  readonly enumValues?: readonly string[]
  /** The client-side guard for a `set` value — the resource verb's own `assert*`, re-exported. */
  readonly validate?: (value: FieldValue) => void
}

/** One resource kind's form descriptor: the id grammar plus the field list. */
export interface ResourceFormDescriptor<F extends string> {
  /** The resource kind, e.g. `'vlan'`, `'switchport'`, `'interface'`. */
  readonly kind: string
  /** Validate the resource id (e.g. `assertVlanId`). Throw to refuse. */
  readonly validateId: (id: string) => void
  /** The fields this form can edit, in emission order. */
  readonly fields: readonly FieldDescriptor<F>[]
}

// ---------------------------------------------------------------------------
// Command composition
// ---------------------------------------------------------------------------

/**
 * Compose the command for one field in one state, or `undefined` when the state is `unchanged`.
 * A `set` state with no value throws — the caller must not stage a half-filled field.
 *
 * @example
 * ```ts
 * composeField(vlanForm.fields[0], '20', { status: 'set', value: 'LAB20' })
 * // → 'name LAB20'
 * composeField(vlanForm.fields[0], '20', { status: 'unchanged' })
 * // → undefined
 * ```
 */
function composeField(
  descriptor: FieldDescriptor<string>,
  id: string,
  state: FieldState,
): string | undefined {
  if (state.status === 'unchanged') return undefined

  const stem = descriptor.command(id)

  let options: CommandOptions
  if (state.status === 'set') {
    if (state.value === undefined) {
      throw new Error(`field ${descriptor.field}: status 'set' requires a value`)
    }
    descriptor.validate?.(state.value)
    options = descriptor.setOptions?.(state.value) ?? { value: state.value }
  } else if (state.status === 'unset') {
    options = descriptor.unsetOptions?.() ?? { mode: 'no' }
  } else {
    options = descriptor.defaultOptions?.() ?? { mode: 'default' }
  }

  return commandBuilder(stem, options)
}

/**
 * Build the `CommandSpec[]` for one resource's whole form state. The returned array is what the caller
 * hands to `ConfigSession.run()` or the app-wide transaction coordinator.
 *
 * Fields are emitted in descriptor order; fields sharing a submode parent share **one** parent line,
 * placed at the first field's position.
 *
 * @param descriptor the resource kind's descriptor
 * @param id the resource id (e.g. `'20'` for VLAN 20, `'Ethernet1'` for an interface)
 * @param state the form's current state
 * @returns the commands to stage, in descriptor order
 * @throws when `validateId` refuses the id, a field's `validate` refuses its value, or a `set` field
 *   has no value
 *
 * @example
 * ```ts
 * buildCommands(vlanForm, '20', {
 *   name: { status: 'set', value: 'LAB20' },
 *   state: { status: 'set', value: 'active' },
 * })
 * // → ['vlan 20', 'name LAB20', 'state active'] — one parent line, both fields under it
 *
 * buildCommands(interfaceForm, 'Ethernet1', {
 *   description: { status: 'unchanged' },
 *   mtu: { status: 'unchanged' },
 *   shutdown: { status: 'unset' }, // the inverted pair: `unset` sends `shutdown`
 * })
 * // → ['interface Ethernet1', 'shutdown']
 * ```
 */
export function buildCommands<F extends string>(
  descriptor: ResourceFormDescriptor<F>,
  id: string,
  state: FormState<F>,
): CommandSpec[] {
  descriptor.validateId(id)

  // Group the edited fields by their submode parent, preserving descriptor order.
  const groups: { parent: string | undefined; commands: string[] }[] = []
  for (const field of descriptor.fields) {
    const command = composeField(field, id, state[field.field])
    if (command === undefined) continue
    const parent = field.parent?.(id)
    const group = groups.find((candidate) => candidate.parent === parent)
    if (group === undefined) {
      groups.push({ parent, commands: [command] })
    } else {
      group.commands.push(command)
    }
  }

  // Flatten: each group emits its parent line (when it has one) followed by its commands.
  const commands: CommandSpec[] = []
  for (const group of groups) {
    if (group.parent !== undefined) commands.push(group.parent)
    commands.push(...group.commands)
  }
  return commands
}

/**
 * Validate a whole form state without composing anything: the id, then every `set` field's value.
 * The UI calls this to surface field errors before it offers the stage action; {@link buildCommands}
 * runs the same guards on the way to the commands.
 *
 * @example
 * ```ts
 * validateForm(vlanForm, '20', {
 *   name: { status: 'set', value: 'LAB20' },
 *   state: { status: 'set', value: 'enabled' }, // not in the verb's vocabulary
 * })
 * // throws the client's own refusal (assertVlanState) — the UI surfaces it as-is
 * ```
 */
export function validateForm<F extends string>(
  descriptor: ResourceFormDescriptor<F>,
  id: string,
  state: FormState<F>,
): void {
  descriptor.validateId(id)
  for (const field of descriptor.fields) {
    const fieldState = state[field.field]
    if (fieldState.status !== 'set') continue
    if (fieldState.value === undefined) {
      throw new Error(`field ${field.field}: status 'set' requires a value`)
    }
    field.validate?.(fieldState.value)
  }
}

// ---------------------------------------------------------------------------
// Concrete descriptors
//
// Every command stem below is the text the resource module's verbs send — the citations name the verb.
// ---------------------------------------------------------------------------

/** Parse a form-field string to the number the resource guards require, refusing what is not one. */
function numericValue(field: string, value: FieldValue): number {
  if (typeof value === 'number') return value
  if (!/^\d+$/u.test(value)) {
    throw new Error(`field ${field}: expected a number, received ${JSON.stringify(value)}`)
  }
  return Number(value)
}

/**
 * The VLAN form — `node.vlans` (`vlans.ts`). Fields: `name` (`setVlanName`), `state`
 * (`setVlanState`), both inside the `vlan <id>` submode.
 */
export const vlanForm: ResourceFormDescriptor<'name' | 'state'> = {
  kind: 'vlan',
  validateId: (id) => {
    assertVlanId(numericValue('id', id))
  },
  fields: [
    {
      field: 'name',
      parent: (id) => `vlan ${id}`,
      command: () => 'name',
      valueType: 'string',
      validate: (value) => assertVlanName(value),
    },
    {
      field: 'state',
      parent: (id) => `vlan ${id}`,
      command: () => 'state',
      valueType: 'enum',
      enumValues: ['active', 'suspend'],
      validate: (value) => assertVlanState(value),
    },
  ],
}

/**
 * The switchport form — `node.switchports` (`switchports.ts`). Fields: `mode` (`setMode`),
 * `accessVlan` (`setAccessVlan`), `nativeVlan` (`setTrunkNativeVlan`), `allowedVlans`
 * (`setTrunkAllowedVlans`), all inside the `interface <name>` submode.
 */
export const switchportForm: ResourceFormDescriptor<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans'> = {
  kind: 'switchport',
  validateId: (id) => {
    assertSwitchportName(id)
  },
  fields: [
    {
      field: 'mode',
      parent: (id) => `interface ${id}`,
      command: () => 'switchport mode',
      valueType: 'enum',
      enumValues: ['access', 'trunk', 'dot1q-tunnel', 'private-vlan'],
      validate: (value) => assertSwitchportMode(value),
    },
    {
      field: 'accessVlan',
      parent: (id) => `interface ${id}`,
      command: () => 'switchport access vlan',
      valueType: 'number',
      validate: (value) => assertVlanId(numericValue('accessVlan', value)),
    },
    {
      field: 'nativeVlan',
      parent: (id) => `interface ${id}`,
      command: () => 'switchport trunk native vlan',
      valueType: 'number',
      validate: (value) => assertVlanId(numericValue('nativeVlan', value)),
    },
    {
      field: 'allowedVlans',
      parent: (id) => `interface ${id}`,
      command: () => 'switchport trunk allowed vlan',
      valueType: 'string',
      // The allowed-vlan list is a device range string (`10-12,20`, `all`, `except 5`); the client
      // cannot enumerate the keyword forms (DECISIONS open item 4), so the guard is the line-boundary
      // rule `commandBuilder` already enforces plus a non-empty single token run.
      validate: (value) => {
        if (typeof value !== 'string' || value.trim() === '') {
          throw new Error('field allowedVlans: expected a non-empty string — clear it with the unset form instead (DR-037)')
        }
      },
    },
  ],
}

/**
 * The interface form — `node.interfaces` (`interfaces.ts`). Fields: `description`
 * (`setDescription`), `mtu` (`setMtu`), `shutdown` (the inverted pair `shutdown()` / `noShutdown()`),
 * all inside the `interface <name>` submode.
 */
export const interfaceForm: ResourceFormDescriptor<'description' | 'mtu' | 'shutdown'> = {
  kind: 'interface',
  validateId: (id) => {
    assertL3InterfaceName(id)
  },
  fields: [
    {
      field: 'description',
      parent: (id) => `interface ${id}`,
      command: () => 'description',
      valueType: 'string',
      validate: (value) => assertInterfaceDescription(value),
    },
    {
      field: 'mtu',
      parent: (id) => `interface ${id}`,
      command: () => 'mtu',
      valueType: 'number',
      validate: (value) => assertInterfaceMtu(numericValue('mtu', value)),
    },
    {
      field: 'shutdown',
      parent: (id) => `interface ${id}`,
      // The `shutdown` field is inverted, matching the two verbs: `set` (the port is up) sends
      // `no shutdown` (`noShutdown`), `unset` (the port is down) sends `shutdown` (`shutdown()`).
      command: () => 'shutdown',
      valueType: 'boolean',
      setOptions: () => ({ mode: 'no' }),
      unsetOptions: () => ({ value: true }),
      defaultOptions: () => ({ mode: 'default' }),
    },
  ],
}

/**
 * The Port-Channel form — `node.interfaces` on a `Port-Channel` section (`interfaces.ts`). Fields:
 * `minLinks` (`setMinimumLinks`), `lacpFallback` (`setLacpFallback`), `lacpTimeout`
 * (`setLacpTimeout`), all inside the `interface <name>` submode.
 */
export const portChannelForm: ResourceFormDescriptor<'minLinks' | 'lacpFallback' | 'lacpTimeout'> = {
  kind: 'port-channel',
  validateId: (id) => {
    assertPortChannelName(id)
  },
  fields: [
    {
      field: 'minLinks',
      parent: (id) => `interface ${id}`,
      command: () => 'port-channel min-links',
      valueType: 'number',
      validate: (value) => assertPortBandValue(numericValue('minLinks', value), 'minimum links value'),
    },
    {
      field: 'lacpFallback',
      parent: (id) => `interface ${id}`,
      command: () => 'port-channel lacp fallback',
      valueType: 'enum',
      enumValues: ['individual', 'static'],
      validate: (value) => assertLacpFallbackMode(value),
    },
    {
      field: 'lacpTimeout',
      parent: (id) => `interface ${id}`,
      command: () => 'port-channel lacp fallback timeout',
      valueType: 'number',
      validate: (value) => assertPortBandValue(numericValue('lacpTimeout', value), 'lacp fallback timeout'),
    },
  ],
}

/**
 * The user form — `node.users` (`users.ts`). Fields: `privilege` (`setPrivilege`), `role`
 * (`setRole`), `sshkey` (`setSshKey`). The username verbs are **top-level** lines —
 * `username <name> privilege <n>` — not a submode, so `parent` is absent and the stem carries the id.
 *
 * The ssh-key spelling (`sshkey` vs `ssh-key`) is version-selected on the wire by `setSshKey`
 * (DR-078); this form composes the pre-4.23 `sshkey` spelling, and a caller on a newer device should
 * use the verb rather than the form until the version question is answered here.
 */
export const userForm: ResourceFormDescriptor<'privilege' | 'role' | 'sshkey'> = {
  kind: 'user',
  validateId: (id) => {
    assertUsername(id)
  },
  fields: [
    {
      field: 'privilege',
      command: (id) => `username ${id} privilege`,
      valueType: 'number',
      validate: (value) => assertPrivilege(numericValue('privilege', value)),
    },
    {
      field: 'role',
      command: (id) => `username ${id} role`,
      valueType: 'string',
      validate: (value) => assertRole(value),
    },
    {
      field: 'sshkey',
      command: (id) => `username ${id} sshkey`,
      valueType: 'string',
      validate: (value) => assertSshKeyValue(value),
    },
  ],
}

/**
 * The IP-interface form — `node.ipinterfaces` (`ipinterfaces.ts`). Fields: `address`
 * (`setAddress`), `mtu` (`setMtu`), both inside the `interface <name>` submode.
 */
export const ipInterfaceForm: ResourceFormDescriptor<'address' | 'mtu'> = {
  kind: 'ip-interface',
  validateId: (id) => {
    assertL3InterfaceName(id)
  },
  fields: [
    {
      field: 'address',
      parent: (id) => `interface ${id}`,
      command: () => 'ip address',
      valueType: 'string',
      validate: (value) => assertInterfaceAddress(value),
    },
    {
      field: 'mtu',
      parent: (id) => `interface ${id}`,
      command: () => 'mtu',
      valueType: 'number',
      validate: (value) => assertIpInterfaceMtu(numericValue('mtu', value)),
    },
  ],
}

/**
 * The VRF form — `node.vrfs` (`vrfs.ts`). Fields: `rd` (`setVrfRd`), `description`
 * (`setVrfDescription`), both inside the VRF submode.
 *
 * The submode header is version-selected on the wire by the resource (`vrf instance` vs
 * `vrf definition`, DR-078's family); this form composes the `vrf instance` spelling — the keyword
 * the 4.28 device demonstrably speaks — and a caller editing a `vrf definition`-spelled section
 * should use the verb, which resolves the form from the config.
 */
export const vrfForm: ResourceFormDescriptor<'rd' | 'description'> = {
  kind: 'vrf',
  validateId: (id) => {
    assertVrfName(id)
  },
  fields: [
    {
      field: 'rd',
      parent: (id) => `vrf instance ${id}`,
      command: () => 'rd',
      valueType: 'string',
      validate: (value) => assertVrfRd(value),
    },
    {
      field: 'description',
      parent: (id) => `vrf instance ${id}`,
      command: () => 'description',
      valueType: 'string',
      validate: (value) => assertVrfDescription(value),
    },
  ],
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** The resource kinds this module knows how to build forms for. */
export type ResourceFormKind = 'vlan' | 'switchport' | 'interface' | 'port-channel' | 'user' | 'ip-interface' | 'vrf'

/** The registry: one descriptor per kind. */
export const resourceForms: Readonly<Record<ResourceFormKind, ResourceFormDescriptor<string>>> = {
  vlan: vlanForm,
  switchport: switchportForm,
  interface: interfaceForm,
  'port-channel': portChannelForm,
  user: userForm,
  'ip-interface': ipInterfaceForm,
  vrf: vrfForm,
}

/**
 * Get the descriptor for one kind.
 *
 * @example
 * ```ts
 * const descriptor = getFormDescriptor('vlan')
 * descriptor.fields.map((field) => field.field) // → ['name', 'state']
 * ```
 */
export function getFormDescriptor(kind: ResourceFormKind): ResourceFormDescriptor<string> {
  return resourceForms[kind]
}