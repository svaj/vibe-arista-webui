/**
 * Runtime validators for resource arguments, M7 (#9). DR-004's replacement for upstream's duck-typed
 * guards: pyeapi scatters ad-hoc boolean predicates across the api modules and then returns `False`
 * (or raises a bare `ValueError`) when one fails —
 *
 *  - `isvlan(value)` — `pyeapi/api/vlans.py:63-80`: `int(value)` and `value in range(1, 4095)`, so a
 *    numeric string is accepted (`isvlan('0020')` is `True`), a float is silently truncated
 *    (`isvlan(20.5)` is `True`, verified by running the function), and `isvlan(None)` raises
 *    `TypeError` from `int()` rather than answering `False` (the `except` catches only `ValueError`).
 *    Call sites then convert that to the swallowed failure DR-005 removes:
 *    `return self.configure(command) if isvlan(vid) else False` (`vlans.py:204`, `:216`, `:232`).
 *  - two *different* `isvalidinterface` predicates: `interfaces.py:81-83` matches
 *    `re.match(r'([EPVLM][a-z-C]+)', value)` and requires the match to be one of
 *    `VALID_INTERFACES` (`interfaces.py:71-78` — Ethernet, Management, Loopback, Port-Channel, Vlan,
 *    Vxlan), while `stp.py:346-363` tests `value[0:2] in ['Et', 'Po']`. Both were opened and run
 *    against the real Python 3 `re` on 2026-11-03: the `[a-z-C]` class is accepted by Python 3 (it is
 *    `a-z`, a literal `-`, and `C`), so `Ethernet1` → `Ethernet`, `Port-Channel1` → `Port-Channel`,
 *    `Po1` → `Po` (rejected by the set test) and `Et1` → no match. A bare `Vlan` with no digits passes.
 *
 * Ours: one name per concept, `assert`-shaped, throwing an `EapiError` subclass whose message names the
 * rejected value (`docs/ARCHITECTURE.md` §4). pyeapi's `__getattr__`/`marshall` dispatch
 * (`interfaces.py:117`, `:131`, `acl.py:114`) is not ported at all (DR-006), so these guards are the only
 * validation layer left standing — and the only guard that is not a compile error.
 *
 * These are **input guards, not platform claims**: DR-032/DR-033 keep feature support on the device.
 * MIGRATION.md §5 row 76 records what is stricter here than upstream.
 *
 * ## The interface-name half, M10a (#12)
 *
 * PLAN.md §M10's "validation split" box asks for pyeapi's single `isvalidinterface` regex
 * (`interfaces.py:81-83`) to become *a parser per kind returning a discriminated union*. That parser is
 * {@link parseInterfaceName} below: one anchored pattern per kind, each arm carrying the kind and its
 * numeric index, and only the two kinds upstream allows a `.<n>` suffix on
 * (`interfaces.py:271-277`, and its own fixture section header `interface Ethernet48.2044`,
 * `test/fixtures/running_config.text:1468`) carrying {@link ParsedInterfaceName.subinterface}. A module
 * that needs to know what a name *is* — which kinds can be created, which carry an L2 state, which takes
 * a subinterface encapsulation — switches on `kind` instead of re-reading prefixes, which is the whole
 * point of the split: pyeapi answers the same question with `interface[0:2]` (`interfaces.py:122`), a
 * substring test that silently routes `Vlan1`/`Loopback0`/`Management1` to `BaseInterface`.
 *
 * {@link assertInterfaceName} keeps its **existing** accepts/refuses — it is now "the parser answered,
 * and the name has no subinterface". That is deliberate rather than convenient: what a 7050TX-64 /
 * 4.28.13.1M actually writes for a subinterface, a slot/chassis number or a `Peer-Ethernet` endpoint is
 * DECISIONS.md open item 7, whose own words are "refused here rather than guessed", and M9's
 * `switchports.test.ts:405` and `validators.test.ts:100-120` pin today's boundary. Widening is a capture
 * question (M12 #14), not a parser question; `interfaces.ts` states what is still owed where those pins
 * are recorded.
 */

import { NotSupportedError } from '../errors'
import { pythonRepr } from '../internal/wire'

/** The EOS VLAN id range — pyeapi `range(1, 4095)` (`vlans.py:78`), and the EOS-wide limit in MIGRATION.md §4. */
const VLAN_ID_MIN = 1
const VLAN_ID_MAX = 4094

/**
 * The interface kinds pyeapi's own predicate accepts (`interfaces.py:71-78`). Deliberately **not**
 * extended here: `Mlag`, `Switch`-style or `Peer-Ethernet` names are wave-2/3 questions, and inventing a
 * kind is exactly the "do not invent eAPI commands" rule this repo follows.
 *
 * The order is load-bearing: it is what {@link assertInterfaceName}'s refusal message lists, and
 * `validators.test.ts:100` pins that spelling.
 */
export const INTERFACE_KINDS: readonly InterfaceKind[] = [
  'Ethernet',
  'Management',
  'Loopback',
  'Port-Channel',
  'Vlan',
  'Vxlan',
]

/**
 * The kinds {@link parseInterfaceName} reads: the six names in {@link INTERFACE_KINDS}.
 *
 * `Vxlan` is included because `VALID_INTERFACES` lists it (`interfaces.py:71-78`) and
 * `validators.test.ts:96` already accepts `Vxlan1` — reading a `Vxlan1` section is not the same claim as
 * configuring VXLAN, whose hardware capability on this SKU is unverified and whose module is deferred to
 * wave 3 by PLAN.md §M10 (M10d).
 */
export type InterfaceKind = 'Ethernet' | 'Management' | 'Loopback' | 'Port-Channel' | 'Vlan' | 'Vxlan'

/**
 * A parsed `<kind><index>` name. The `subinterface` **marker** is what lets a consumer read
 * `parsed.subinterface` off the union without a cast: the plain kinds genuinely never populate it, so the
 * value is `undefined` at runtime for every one of them.
 *
 * The marker's declared type has to be the union's (`number | undefined`) and not `undefined`, because
 * {@link SubinterfaceCapableInterfaceName} extends this shape for the two kinds that *do* populate it —
 * and TypeScript rightly rejects a subtype widening a property the supertype promises is always absent.
 * Saying `undefined` here would therefore be a lie about the capable arms, not a stronger guarantee; the
 * guarantee that is actually load-bearing lives in {@link isInterfaceName}, which refuses any parsed name
 * whose marker is populated.
 */
export interface PlainInterfaceName<K extends InterfaceKind> {
  /** Which kind's pattern read the name — the discriminator every per-kind rule switches on. */
  readonly kind: K
  /**
   * The decimal the name carries, as a number: `Ethernet12` → `12`, `Ethernet01` → `1`. A leading zero is
   * preserved in {@link ParsedInterfaceName.name}, which is what a section key or a command text needs,
   * and dropped here, which is what arithmetic needs.
   */
  readonly index: number
  /** The name exactly as it was handed in — this parser does not normalise spelling or case. */
  readonly name: string
  /** Always `undefined` for these kinds — see this interface's header for why the marker exists. */
  readonly subinterface?: number | undefined
}

/** A parsed name for a kind that may carry a `.<n>` subinterface suffix (Ethernet, Port-Channel). */
export interface SubinterfaceCapableInterfaceName<K extends InterfaceKind> extends PlainInterfaceName<K> {
  /**
   * The decimal after the dot (`Ethernet1.100` → `100`), or `undefined` for the plain form. Only these two
   * kinds have that form anywhere in pyeapi: `set_encapsulation` demands a `.` and an `Et`/`Po` prefix
   * (`interfaces.py:271-277`) and `EthernetInterface.create` names the subinterface form in its docstring
   * (`:415-425`, "Ex: Ethernet1.1"). Whether a VLAN or Loopback can carry one on this unit is open item 7,
   * so the grammar says `false` for those kinds rather than answering the question.
   */
  readonly subinterface: number | undefined
}

/** @see SubinterfaceCapableInterfaceName */
export type EthernetInterfaceName = SubinterfaceCapableInterfaceName<'Ethernet'>
/** @see SubinterfaceCapableInterfaceName */
export type PortChannelInterfaceName = SubinterfaceCapableInterfaceName<'Port-Channel'>
/** @see PlainInterfaceName */
export type ManagementInterfaceName = PlainInterfaceName<'Management'>
/** @see PlainInterfaceName */
export type LoopbackInterfaceName = PlainInterfaceName<'Loopback'>
/** @see PlainInterfaceName */
export type VlanInterfaceName = PlainInterfaceName<'Vlan'>
/** @see PlainInterfaceName */
export type VxlanInterfaceName = PlainInterfaceName<'Vxlan'>

/**
 * What {@link parseInterfaceName} answers for a name it could read: one arm per kind, so a per-kind rule
 * narrows by `kind` instead of re-testing prefixes.
 */
export type ParsedInterfaceName =
  | EthernetInterfaceName
  | PortChannelInterfaceName
  | ManagementInterfaceName
  | LoopbackInterfaceName
  | VlanInterfaceName
  | VxlanInterfaceName

/** One row of the grammar table: the pattern plus the arm it builds. */
interface InterfaceGrammar {
  readonly pattern: RegExp
  readonly read: (name: string, index: number, subinterface: number | undefined) => ParsedInterfaceName | undefined
}

/**
 * The grammar, one fully-anchored pattern per kind.
 *
 * Per kind rather than one `^(?:A|B|C)[0-9]+$` alternation (what M7 shipped) because the *suffix* differs
 * per kind and an alternation cannot express that without a follow-up test: `Ethernet`/`Port-Channel` may
 * carry `.\d+`, the other four may not. Fully anchored, unlike upstream's unanchored `re.match`
 * (`interfaces.py:82`) — `Ethernet1 mode on`, a command line that wandered into a name position, is refused
 * rather than read as the `Ethernet` kind (row 76). `[0-9]` and not `\d`: `\d` would do the same thing
 * here, and the explicit class keeps the grammar readable next to the EOS command syntax it models.
 *
 * The kinds are pairwise non-overlapping even as prefixes — `Vlan(\d+)` cannot match `Vxlan1` — so no row
 * shadows another and the table order is presentation only.
 */
const INTERFACE_GRAMMAR: readonly InterfaceGrammar[] = [
  { pattern: /^Ethernet([0-9]+)(?:\.([0-9]+))?$/u, read: (name, index, subinterface) => ({ kind: 'Ethernet', index, name, subinterface }) },
  { pattern: /^Port-Channel([0-9]+)(?:\.([0-9]+))?$/u, read: (name, index, subinterface) => ({ kind: 'Port-Channel', index, name, subinterface }) },
  { pattern: /^Management([0-9]+)$/u, read: (name, index) => ({ kind: 'Management', index, name }) },
  { pattern: /^Loopback([0-9]+)$/u, read: (name, index) => ({ kind: 'Loopback', index, name }) },
  { pattern: /^Vlan([0-9]+)$/u, read: (name, index) => ({ kind: 'Vlan', index, name }) },
  { pattern: /^Vxlan([0-9]+)$/u, read: (name, index) => ({ kind: 'Vxlan', index, name }) },
]

/**
 * A decimal run as a number, or `undefined` when it is not one a caller can act on.
 *
 * The safe-integer bound is this client's, not the platform's: `Ethernet999999999999999999999` is a token,
 * not an interface, and an index that cannot survive `String(index)` could not be reported, compared, or
 * rendered by a table. Refusing it is the same bounded-work rule `vlans.ts` states for a `vlan 1-999999999`
 * header (its divergence 8) — nothing here claims what index a given EOS release stops accepting.
 *
 * The `undefined` arm exists because TypeScript types a capture group as optional: every grammar row in
 * {@link INTERFACE_GRAMMAR} requires the digits, so no call ever reaches it and it stays unexercised — it
 * is a type fact, not a parsed case, and no test pretends to cover it.
 */
function interfaceIndex(digits: string | undefined): number | undefined {
  if (digits === undefined) return undefined
  const value = Number(digits)
  return Number.isSafeInteger(value) ? value : undefined
}

/**
 * Read an interface name with the per-kind grammar: `{ kind, index, name }`, plus `subinterface` for the two
 * kinds that have that form.
 *
 * `undefined` — not a throw — for anything the grammar cannot read, because this is the function a *reader*
 * calls when it is deciding what a section header means: `interfaces.ts` reports a section name it cannot
 * parse (`kind: null`) rather than dropping an interface the switch has, and
 * {@link isInterfaceName}/{@link assertInterfaceName} are the write-side use of the same answer.
 *
 * The result is deliberately not a *validated* name: a `Vlan9999` index is a legal name to the grammar and
 * an illegal VLAN id to `assertVlanId`, which is a different question on a different verb
 * (DR-053: one guard per concept, and a name guard cannot know which verbs care about which fields).
 */
export function parseInterfaceName(value: unknown): ParsedInterfaceName | undefined {
  if (typeof value !== 'string') return undefined
  for (const { pattern, read } of INTERFACE_GRAMMAR) {
    const match = pattern.exec(value)
    if (match === null) continue
    const index = interfaceIndex(match[1])
    // An out-of-range decimal is a failed parse, not a partial one: answering `{ kind: 'Ethernet' }` for a
    // name whose index this client cannot hold would be the invention DR-059 forbids.
    if (index === undefined) return undefined
    const hasSuffix = match[2] !== undefined
    const subinterface = hasSuffix ? interfaceIndex(match[2]) : undefined
    if (hasSuffix && subinterface === undefined) return undefined
    return read(value, index, subinterface)
  }
  return undefined
}


/** A rejected argument is always named in the message, rendered the way pyeapi renders it (`%r`). */
export function refuse(label: string, value: unknown, because: string): never {
  throw new NotSupportedError(
    `invalid ${label} ${pythonRepr(value)} — ${because}`,
    { cause: value },
  )
}

/**
 * C0 controls plus DEL, checked code-unit by code-unit.
 *
 * The same test every resource module keeps as a local copy (`vlans.ts`, `switchports.ts`, `users.ts`,
 * `vrfs.ts`, `system.ts` — M8's `hasControlCharacter`, `system.ts:178-184`); exported here so the
 * resource-form layer (#201) can compose the same round-trip guards without importing a module-private
 * copy. A control character would break the config line this client reads back (MIGRATION.md §5 row 74).
 */
export function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

/** `isvlan` as a predicate (`vlans.py:63-80`), minus the float truncation and the string coercion. */
export function isVlanId(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= VLAN_ID_MIN &&
    value <= VLAN_ID_MAX
  )
}

/**
 * Require a usable VLAN id: an integer `1..4094`.
 *
 * Stricter than upstream by design (row 76): pyeapi's `int()` accepts `'20'`, `'0020'` and truncates
 * `20.5`; a TS caller passes a `number`, and a string reaching this point means a UI forgot to parse
 * what a form field gave it — so `assertVlanId(20)` is fine and `assertVlanId('20')` throws naming it.
 *
 * @throws {NotSupportedError} anything that is not an integer in range. pyeapi's call sites return
 *   `False` in that case (`vlans.py:204`) with nothing to inspect (DR-005).
 */
export function assertVlanId(value: unknown): asserts value is number {
  if (isVlanId(value)) return
  refuse('vlan', value, `expected an integer VLAN id ${String(VLAN_ID_MIN)}..${String(VLAN_ID_MAX)} (pyeapi tests int(value) in range(1, 4095) at vlans.py:78)`)
}

/**
 * Is `value` a name every verb in this package accepts — the per-kind grammar's answer **without** a
 * subinterface suffix?
 *
 * Same accepts/refuses as M7's regex (`interfaces.py:81-83` with an anchor and an index required), now
 * produced by {@link parseInterfaceName}: `Ethernet1`, `Port-Channel4`, `Vlan20`, `Management0`,
 * `Loopback12`, `Vxlan1` yes; `Po1`/`Et1`, a bare kind, a command line, `Ethernet1/1` and
 * `Ethernet1.100` no (row 76, and DECISIONS.md open item 7 for the two forms this client still refuses).
 */
export function isInterfaceName(value: unknown): value is string {
  const parsed = parseInterfaceName(value)
  return parsed !== undefined && parsed.subinterface === undefined
}

/**
 * Require a full EOS interface name in the spelling every verb accepts: `Ethernet1`, `Port-Channel4`,
 * `Vlan20`, `Management0`, `Loopback12`, `Vxlan1`.
 *
 * Upstream accepts a bare kind with no index and rejects the `Po1`/`Et1` shorthands; both answers are
 * reproduced here (row 76), plus the two tightenings M7 pinned: the match is anchored and `<kind><digits>`
 * is required, because `interface Vlan` is not a command an operator can send and pyeapi's unanchored
 * `re.match` also lets a full command line through as a name.
 *
 * A **subinterface** name still fails this guard. It is not that the spelled form is unknown — pyeapi
 * writes `interface Ethernet1.1` in its own tests (`test/unit/test_api_interfaces.py:156-171`) and its
 * fixture has an `interface Ethernet48.2044` section (`test/fixtures/running_config.text:1468`) — it is
 * that this is the guard *every* verb shares, and which of the six kinds accepts a dotted header on
 * 4.28.13.1M is DECISIONS.md open item 7 ("refused here rather than guessed"). The two verbs that can
 * legitimately name a subinterface say so themselves and check the narrower rule:
 * `interfaces.ts`'s `setEncapsulation` (upstream allows it on Ethernet/Port-Channel subinterfaces only,
 * `interfaces.py:271-277`) and nothing else. {@link parseInterfaceName} does read the suffix, so widening
 * this guard is a one-line change once M12 (#14) captures the answer, not a parser rewrite.
 *
 * @throws {NotSupportedError} any other string, naming it. pyeapi raises `ValueError('invalid interface
 *   {}')` from `marshall` (`interfaces.py:131-132`, the test plus its raise) — but only for the
 *   dynamic-dispatch path, which this port does not have (DR-006), so every resource verb that takes a
 *   name calls this guard explicitly instead.
 */
export function assertInterfaceName(value: unknown): asserts value is string {
  if (isInterfaceName(value)) return
  refuse(
    'interface',
    value,
    `expected one of ${INTERFACE_KINDS.join(' / ')} followed by an index, with no subinterface suffix (pyeapi matches the interface kind against interfaces.py:71-78; DECISIONS.md open item 7 keeps the dotted and chassis forms refused on this unit until M12 #14 captures them, and parseInterfaceName already reads the dotted form for setEncapsulation)`,
  )
}

// ---------------------------------------------------------------------------
// Resource-form guards (#201)
//
// The value-level round-trip guards the resource modules keep as module-private functions, exported
// here so `resource-forms.ts` can validate a form field with the **same** rule its resource verb
// enforces — a form that accepted what the verb would refuse would stage a command the device (or
// this client's own reader) could not round-trip. Every rule below is the module's own guard verbatim;
// the citations travel with each function.
// ---------------------------------------------------------------------------

/** Require a VLAN name — `vlans.ts`'s `assertVlanName` (round-trip contract with `valueAfterKeyword`). */
export function assertVlanName(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('vlan name', value, 'expected a string VLAN name (pyeapi checks nothing at vlans.py:248-265)')
  if (value.trim() === '') {
    refuse('vlan name', value, 'an empty VLAN name is refused — clear it with unsetVlanName() (pyeapi `no name`, vlans.py:259) rather than an empty value (DR-037)')
  }
  if (value !== value.trim()) {
    refuse('vlan name', value, 'leading or trailing whitespace cannot read back: `name …` is read as the text after the keyword, whitespace-trimmed (valueAfterKeyword, config-block.ts) — pyeapi keeps it verbatim (probe: `name pad  ` answers `pad  `, vlans.py:58)')
  }
  if (hasControlCharacter(value)) {
    refuse('vlan name', value, 'a control character would break the config line this client reads back (the same reason command-builder.ts refuses a value with a line boundary, row 74)')
  }
  if (value.includes('"')) {
    refuse('vlan name', value, 'a name containing a quote cannot round-trip through this reader, which unquotes a balanced pair (valueAfterKeyword → unquote, config-block.ts / config/text.ts:235, MIGRATION.md §5 row 49). Legality on EOS is unverified on hardware, M12 (#14) to capture — pyeapi would answer `"seven"` with the quotes in it (probe, vlans.py:58)')
  }
}

/** Require one of the two documented VLAN states — `vlans.ts`'s `assertVlanState` (vlans.py:41-43). */
export function assertVlanState(value: unknown): asserts value is 'active' | 'suspend' {
  if (value === 'active' || value === 'suspend') return
  refuse('vlan state', value, `expected one of active / suspend — pyeapi does not check (vlans.py:267-284) and its docstring states the same two values (vlans.py:41-43)`)
}

/**
 * Require a switchport interface name — `switchports.ts`'s `assertSwitchportName`: the shared
 * {@link assertInterfaceName} grammar narrowed to the two kinds pyeapi documents switchports on
 * (`switchports.py:70-71`), plus the chassis form its own section regex accepts (`:169`).
 */
export function assertSwitchportName(value: unknown): asserts value is string {
  assertInterfaceName(value)
  if (/^(?:Ethernet|Port-Channel)[0-9]+(?:\/[0-9]+)*$/u.test(value)) return
  refuse(
    'switchport interface',
    value,
    'expected an Ethernet or Port-Channel name: pyeapi documents switchports on those two kinds only (api/switchports.py:70-71) and its getall class tries to say so at :169',
  )
}

/** Require one of the switchport modes this client writes — `switchports.ts`'s `assertSwitchportMode`. */
export function assertSwitchportMode(value: unknown): asserts value is 'access' | 'trunk' | 'dot1q-tunnel' | 'private-vlan' {
  if (value === 'access' || value === 'trunk' || value === 'dot1q-tunnel' || value === 'private-vlan') return
  refuse('switchport mode', value, 'expected one of access / trunk / dot1q-tunnel / private-vlan — pyeapi interpolates any value into "switchport mode %s" (api/switchports.py:263-264) and reads back only up to the first hyphen (:102)')
}

/** Require an interface description — `interfaces.ts`'s `assertInterfaceDescription`. */
export function assertInterfaceDescription(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('interface description', value, 'expected a string description — pyeapi checks nothing (api/interfaces.py:284-303)')
  if (value.trim() === '') refuse('interface description', value, 'an empty description is refused — clear it with unsetDescription() (pyeapi `no description`, abstract.py:154-155 reached via api/interfaces.py:301; test/unit/test_api_interfaces.py:114-118) rather than an empty value (DR-037)')
  if (value !== value.trim()) refuse('interface description', value, 'leading or trailing whitespace cannot read back: `description …` is read as the text after the keyword, whitespace-trimmed and unquoted (valueAfterKeyword, config-block.ts) — pyeapi keeps it verbatim (api/interfaces.py:206)')
  if (hasControlCharacter(value)) refuse('interface description', value, 'a control character would break the config line this client reads back (the same reason command-builder.ts refuses a value with a line boundary, row 74)')
  if (value.includes('"')) refuse('interface description', value, 'a description containing a quote cannot round-trip through this reader, which unquotes a balanced pair (config/text.ts:235, MIGRATION.md §5 row 49). Legality on EOS is unverified on hardware, M12 (#14) to capture — pyeapi would answer the quotes as part of the value (api/interfaces.py:206)')
}

/**
 * Require a usable interface MTU — `interfaces.ts`'s `assertInterfaceMtu`: a positive safe integer,
 * client-side policy and deliberately **not** a platform bound (DR-032/DR-057).
 */
export function assertInterfaceMtu(value: unknown): asserts value is number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return
  refuse('interface mtu', value, 'expected a positive integer MTU — this bound is client-side policy and NOT an EOS ceiling (DR-032/DR-057): the platform min/max is read from the device, and pyeapi has no MTU verb in api/interfaces.py at all, only IP_MTU_MIN 68 / IP_MTU_MAX 65535 for `ip mtu` in api/ipinterfaces.py:54-55. The device refuses anything it does not accept (DR-005)')
}

/** Require a Port-Channel name — `interfaces.ts`'s `assertPortChannelName` shape (the Port-Channel verbs' guard). */
export function assertPortChannelName(value: unknown): asserts value is string {
  assertInterfaceName(value)
  if (/^Port-Channel[0-9]+$/u.test(value)) return
  refuse('port-channel interface', value, 'expected a Port-Channel name: the Port-Channel verbs (members, LACP mode, min-links, fallback, timeout) compose `channel-group`/`port-channel …` lines that only exist on a Port-Channel section')
}

/** Require a positive-integer band value (min-links, LACP timeout) — `interfaces.ts`'s `assertPortBandValue`. */
export function assertPortBandValue(value: unknown, label: string): asserts value is number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return
  refuse(label, value, 'expected a positive integer — pyeapi validates nothing on these verbs (interfaces.py:747-769, :795-811) and interpolates whatever arrives; the bound is client-side policy, the device keeps authority (DR-032)')
}

/** Require one of the LACP fallback modes that carry a value — `interfaces.ts`'s `assertLacpFallbackMode`. */
export function assertLacpFallbackMode(value: unknown): asserts value is 'individual' | 'static' {
  if (value === 'individual' || value === 'static') return
  refuse('lacp fallback mode', value, 'expected one of individual / static — the `disabled` intent is the `no port-channel lacp fallback` negation, not a mode value (interfaces.py:771-793, DR-037/DR-077)')
}

/** Require a username — `users.ts`'s `assertUsername` (one token, no control characters). */
export function assertUsername(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('username', value, 'expected a string username — pyeapi interpolates whatever arrives into `username %s` (users.py:206-311)')
  if (value.trim() === '') refuse('username', value, 'an empty username is refused — the read side keys on `username (?P<user>[^\\s]+)` (users.py:107) and could never name this entry')
  if (/\s/u.test(value)) refuse('username', value, 'expected a single token: a space inside the name would read back as a stray modifier (users.py:107 keeps only non-whitespace)')
  if (hasControlCharacter(value)) refuse('username', value, 'a control character would break the config line this client reads back (the same reason command-builder.ts refuses a value with a line boundary, row 74)')
}

/** Require a privilege level 0..15 — `users.ts`'s `assertPrivilege` (pyeapi's `isprivilege` bound, users.py:73). */
export function assertPrivilege(value: unknown): asserts value is number {
  if (typeof value !== 'number') refuse('privilege', value, 'expected an integer privilege 0..15 — pyeapi int()-coerces strings (users.py:61-74) and this client keeps numbers numeric (row 76/DR-053)')
  if (!Number.isSafeInteger(value)) refuse('privilege', value, 'expected an exact integer privilege 0..15')
  if (value < 0 || value > 15) refuse('privilege', value, 'priviledge value must be between 0 and 15 (pyeapi\'s message, users.py:264; its bound is 0 <= value < 16 at users.py:73) — pyeapi raises TypeError here, and note that calling setPrivilege with NO value is where upstream invents `privilege 1` (users.py:265-267); say unsetPrivilege() to negate (row 153, DR-037)')
}

/** Require a role token — `users.ts`'s `assertRole` (single token, the reader's `role ([^\s]+)`). */
export function assertRole(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('role', value, 'expected a string role — pyeapi checks nothing at users.py:270-288')
  if (value.trim() === '') refuse('role', value, 'an empty role is refused — clear it with unsetRole()/defaultRole() (pyeapi spells those `disable=True`/`default=True`, users.py:284-286)')
  if (/\s/u.test(value)) refuse('role', value, 'expected a single token: the reader keeps `role ([^\\s]+)` (users.py:109) and would not read back a multi-word role')
  if (hasControlCharacter(value)) refuse('role', value, 'a control character would break the config line this client reads back (row 74)')
}

/** Require an ssh-key value — `users.ts`'s `assertSshKeyValue` (internal spaces allowed; the key line carries the comment token). */
export function assertSshKeyValue(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('ssh key', value, 'expected the ssh-key/sshkey text as a string — pyeapi checks nothing at users.py:290-315')
  if (value.trim() === '') refuse('ssh key', value, 'an empty ssh key is refused — clear it with unsetSshKey()/defaultSshKey() instead (DR-037; command-builder.ts refuses an empty value for the same reason)')
  if (hasControlCharacter(value)) refuse('ssh key', value, 'a control character would break the config line this client reads back (row 74 — line boundaries included)')
}

/** Require an L3 interface name — `ipinterfaces.ts`'s `assertL3InterfaceName` (the shared grammar, no subinterface). */
export function assertL3InterfaceName(value: unknown): asserts value is string {
  assertInterfaceName(value)
}

/** Require an IP address in `A.B.C.D/E` form, optionally `secondary` — `ipinterfaces.ts`'s `assertInterfaceAddress`. */
export function assertInterfaceAddress(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('ip address', value, 'expected a string address in the form A.B.C.D/E (pyeapi documents that form at api/ipinterfaces.py:203-204 and checks nothing, interpolating at :216-218)')
  if (hasControlCharacter(value)) refuse('ip address', value, 'a control character would break the config line this client reads back (row 74 in MIGRATION.md §5)')
  const tokens = value.split(' ')
  if (tokens.length > 2 || (tokens.length === 2 && tokens[1] !== 'secondary')) {
    refuse('ip address', value, 'expected A.B.C.D/E, optionally followed by the single word secondary — that is the whole shape this client can read back after writing it (see the address parse in row 174)')
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/([0-9]{1,3})$/u.exec(tokens[0] as string)
  if (match?.[1] === undefined || match[2] === undefined || match[3] === undefined || match[4] === undefined || match[5] === undefined) {
    refuse('ip address', value, 'expected A.B.C.D/E: four decimal octets, a slash, a prefix length — a prefix/len alone, an interface name, or the word virtual are shapes this client reads back verbatim but will not write')
  }
  const octets = [match[1], match[2], match[3], match[4]].map(Number)
  for (const octet of octets) {
    if (octet > 255) refuse('ip address', value, `the octet ${String(octet)} is outside 0..255 — an IPv4-address fact, not an EOS claim (DR-032)`)
  }
  const prefix = Number(match[5])
  if (prefix > 32) refuse('ip address', value, `the prefix length ${String(prefix)} is outside 0..32 for an IPv4 address — an IPv4 fact, not an EOS claim about this build (DR-032)`)
}

/** Require an IP MTU in 68..65535 — `ipinterfaces.ts`'s `assertInterfaceMtu` (pyeapi's constants, ipinterfaces.py:54-55). */
export function assertIpInterfaceMtu(value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    refuse('mtu', value, 'expected an integer MTU 68..65535 — pyeapi coerces with int(value) at api/ipinterfaces.py:247, which this client does not: a string here means a UI did not parse its form field')
  }
  if (value < 68 || value > 65535) {
    refuse('mtu', value, 'expected 68..65535, the range pyeapi checks at api/ipinterfaces.py:246-249 with the constants at :54-55 — those constants are an IP-MTU reading of RFC 791/8200, not a captured floor/ceiling for this SKU (DR-032: unverified on hardware, M12 #14 to capture). Negation is unsetMtu(), which sends pyeapi\'s \'no mtu\'')
  }
}

/** Require a VRF name — `vrfs.ts`'s `assertVrfName` (the reader's `\w+` grammar, vrfs.py:142-146). */
export function assertVrfName(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('vrf name', value, 'expected a string VRF name — pyeapi checks nothing and interpolates it (vrfs.py:171, :188, :220)')
  if (!/^\w+$/u.test(value)) {
    refuse('vrf name', value, 'a VRF name must be the grammar the reader reuses: one or more of numbers, letters and underscore (pyeapi docstring vrfs.py:41-43; getall captures (\\w+) at vrfs.py:142-146 and TRUNCATES anything else) — metacharacters would also widen the exact section-key lookups this module makes')
  }
}

/** Require an rd the reader can hand back whole — `vrfs.ts`'s `assertVrfRd`. */
export function assertVrfRd(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('vrf rd', value, 'expected a string route distinguisher — pyeapi checks only truthiness at vrfs.py:172/:242 and interpolates anything')
  if (value.trim() === '') refuse('vrf rd', value, 'an empty rd is refused — clear the value with unsetVrfRd() (the `no rd` form via command_builder disable, abstract.py:154-155) rather than an empty value (DR-037)')
  if (value !== value.trim()) refuse('vrf rd', value, 'leading or trailing whitespace cannot read back: `rd …` is parsed from the rstripped body line (describeLine, config/text.ts) — pyeapi keeps the raw remainder (vrfs.py:55)')
  if (/\s/u.test(value)) refuse('vrf rd', value, 'an rd with inner whitespace produces a line the writer sends but no consumer can treat as one token — pyeapi interpolates it and its reader re-answers the whole remainder (vrfs.py:55)')
  if (hasControlCharacter(value)) refuse('vrf rd', value, 'a control character would break the config line this client reads back (row 74 again)')
}

/** Require a VRF description — `vrfs.ts`'s `assertVrfDescription`. */
export function assertVrfDescription(value: unknown): asserts value is string {
  if (typeof value !== 'string') refuse('vrf description', value, 'expected a string description — pyeapi interpolates whatever arrives into `description %s` (vrfs.py:258)')
  if (value.trim() === '') refuse('vrf description', value, 'an empty description is refused — clear it with unsetVrfDescription() (the `no description` arm upstream pins at test_api_vrfs.py:105-106) (DR-037)')
  if (value !== value.trim()) refuse('vrf description', value, 'leading or trailing whitespace cannot read back: the value is the rstripped line remainder past the keyword (valueAfterKeyword; pyeapi keeps it verbatim, vrfs.py:56)')
  if (hasControlCharacter(value)) refuse('vrf description', value, 'a control character would break the config line this client reads back (row 74)')
  if (value.includes('"')) refuse('vrf description', value, 'a description containing a quote cannot round-trip through this reader, which unquotes a balanced pair (valueAfterKeyword → unquote, config/text.ts row 49). Legality on EOS is unverified on hardware, M12 (#14) to capture — pyeapi would answer the quotes back verbatim on the remainder (vrfs.py:56)')
}
