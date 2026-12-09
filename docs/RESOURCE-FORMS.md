# Resource-Based Forms — Architecture and Examples

Issue #200. The resource-form layer lets a screen edit **several properties of one resource in a
single transaction**: a declarative descriptor per resource kind lives in the API client, a pure
composer turns a whole form state into `CommandSpec[]`, a bridge stages that batch as one entry in
the app-wide transaction, and a generic React component renders the inputs.

```
arista-api-client/src/resources/resource-forms.ts   ← descriptors + buildCommands/validateForm
arista-webui/src/features/forms/stage-form.ts       ← stageFormInput: state → StageTransactionInput (#202)
arista-webui/src/components/ui/ResourceForm.tsx     ← generic renderer (#203)
arista-webui/src/features/vlans/VlanManagement.tsx  ← the VLAN proof-of-concept screen
```

The command text is never composed by the UI or the bridge: `buildCommands` emits the same lines the
frozen resource verbs send (the `commandBuilder` / `submodeCommands` pair), so a form's staged batch
is byte-identical to what the per-field verbs would have sent one transaction at a time.

## The field-state model

Every field's state is one of four arms (`FieldState` in `resource-forms.ts`):

| state | meaning | commands emitted |
|---|---|---|
| `{ status: 'unchanged' }` | the operator did not touch it | none |
| `{ status: 'set', value }` | the operator gave it a value | the `set` form |
| `{ status: 'unset' }` | the operator cleared the value | the `no` form |
| `{ status: 'default' }` | the operator asked for the factory default | the `default` form |

`unchanged` is the default (`initialFormState`), so a partially-filled form stages only what the
operator actually edited. Two rules keep the arms honest:

- **An empty input is `unchanged`, never an empty `set`** (DR-037). The client refuses a value-less
  `name`; "the operator cleared the field" means "they did not edit it". The `no` form is a
  different intent and gets its own explicit control.
- **`unset` and `default` are explicit per-field buttons** in the generic renderer, because they are
  claims about the device's configuration, not about the input box.

## The descriptor contract

One `ResourceFormDescriptor<F>` per resource kind, registered in `resourceForms` and reachable by
`getFormDescriptor(kind)`:

```ts
interface ResourceFormDescriptor<F extends string> {
  readonly kind: string
  readonly validateId: (id: string) => void          // the resource's own id guard
  readonly fields: readonly FieldDescriptor<F>[]     // emission order
}

interface FieldDescriptor<F extends string> {
  readonly field: F
  readonly parent?: (id: string) => string | undefined // submode line, e.g. `vlan 20`
  readonly command: (id: string) => string             // command stem
  readonly valueType?: 'string' | 'number' | 'boolean' | 'enum' // UI hint
  readonly enumValues?: readonly string[]
  readonly validate?: (value: FieldValue) => void      // the verb's own assert* guard
  // setOptions / unsetOptions / defaultOptions override the composed arms
}
```

The registry covers `vlan`, `switchport`, `interface`, `port-channel`, `user`, `ip-interface`, and
`vrf`. Fields sharing a `parent` are emitted under **one** parent line at the first field's position
— the same submode shape the resource verbs compose.

Validation is the resource module's own guard, re-exported (#201): `validateForm(descriptor, id,
state)` checks the id and every `set` value without composing anything, and `buildCommands` runs the
same guards on the way to the commands. A form that accepted what a verb would refuse would stage a
command the device — or this client's own reader — could not round-trip.

## The staging bridge (#202)

`stageFormInput(kind, id, state, options)` in `arista-webui/src/features/forms/stage-form.ts` is a
pure composer: it calls `buildCommands`, narrows through `stageLines`, refuses an empty batch (an
all-unchanged form is not a no-op transaction entry), and returns the `StageTransactionInput` the
coordinator's `append()` takes. It adds only the transaction-side facts — source screen, review
copy, risk notes — and, for the `user` kind, the users screen's secret redaction so an ssh-key line
never enters the review UI. The caller appends; the bridge never commits or aborts.

## The generic renderer (#203)

`ResourceForm` in `arista-webui/src/components/ui/ResourceForm.tsx` renders one input per field by
`valueType` (text, number, enum dropdown, boolean checkbox) and tracks the four-state model. It
never composes command text, never reads a device, and never decides what submit means — `onSubmit`
hands the whole `FormState` to the container, which stages through the bridge. The id is a prop:
choosing WHICH resource to edit is a screen decision, and a refused id disables every control.

## Examples

### Editing a VLAN

The `vlan` descriptor (`vlanForm`) has `name` (string) and `state` (enum `active`/`suspend`), both
under the `vlan <id>` submode. The VLAN management screen (`#/vlans/manage`) seeds the form from its
device read and stages through the bridge:

```tsx
<ResourceForm
  kind="vlan"
  id="20"
  label="Edit VLAN 20"
  seed={{ name: 'VOICE', state: 'active' }}
  onSubmit={(state) => void transaction.append(
    stageFormInput('vlan', '20', state, {
      source: '/vlans/manage',
      action: 'edit VLAN 20',
      risks: row.referencedBy,
    }),
  )}
/>
```

With `name` retyped to `TELEPHONY` and `state` left `unchanged`, the staged batch is
`['vlan 20', 'name TELEPHONY']` — one parent line, one changed field. Choosing the `no form` arm on
`name` instead stages `['vlan 20', 'no name']`.

### Editing an interface

The `interface` descriptor (`interfaceForm`) carries `description` (string), `mtu` (number), and
`shutdown` (boolean — the **inverted** pair: `set` sends `no shutdown`, `unset` sends `shutdown`,
matching the two verbs). The renderer's checkbox checked-state is the `set` arm; the `no form`
button is the `unset` arm:

```tsx
<ResourceForm
  kind="interface"
  id="Ethernet1"
  label="Edit Ethernet1"
  seed={{ description: 'uplink', mtu: 9216 }}
  onSubmit={(state) => void transaction.append(
    stageFormInput('interface', 'Ethernet1', state, { source: '/interfaces', action: 'edit Ethernet1' }),
  )}
/>
```

Setting `shutdown` to its `no form` arm stages `['interface Ethernet1', 'shutdown']` — the port
down — while a `set` (checked) stages `no shutdown`.

### Editing a user

The `user` descriptor (`userForm`) has `privilege` (number), `role` (string), and `sshkey` (string).
Its fields are **top-level** lines (`username <name> privilege <n>`), not a submode, so `parent` is
absent and the stem carries the id. The bridge applies the users screen's redaction to this kind's
review copy and device diff, so key material never enters the Transaction Center:

```tsx
<ResourceForm
  kind="user"
  id="svc"
  label="Edit user svc"
  onSubmit={(state) => void transaction.append(
    stageFormInput('user', 'svc', state, { source: '/users', action: 'edit user svc' }),
  )}
/>
```

Setting `privilege` to `1` stages `['username svc privilege 1']`. Note the descriptor composes the
pre-4.23 `sshkey` spelling; on a newer device use the verb rather than the form until the version
question is answered here (DR-078's family).

## What this layer deliberately does NOT do

- **It does not validate against the device.** The device keeps authority (DR-005/DR-032); the
  guards are the client's round-trip contract, not platform claims.
- **It does not read.** A form seeds its initial state from the resource's `getAll()` record; that
  is the screen's job.
- **It does not commit.** The composed batch is what the caller hands to the transaction
  coordinator; only the Transaction Center commits or aborts (docs/SPEC-transaction-staging.md).
- **It does not cover screen-specific workflows.** Delete, trunk groups, and the other guarded
  operations stay in the screens' own action forms — the generic form is the baseline for
  property editing, not a replacement for the screen.

## Related

- [docs/SPEC-transaction-staging.md](./SPEC-transaction-staging.md) — the coordinator contract and
  the #202 bridge section
- `arista-api-client/src/resources/resource-forms.ts` — the descriptors, `buildCommands`,
  `validateForm`, and the field-state model (module header carries the full design notes)
- `arista-webui/src/features/forms/stage-form.ts` — the bridge's error contract (DR-005: refuse,
  don't soften)