# UI Consistency Plan v2

## Objective

Make resource-management screens easier to scan and operate by reusing the strongest interaction
pattern already present in the Port-Channel and VLAN managers:

1. Choose or identify one entity.
2. Review its current state and risk context.
3. Change one focused set of fields.
4. Add the change to the transaction.

The plan does not require every screen to look identical. It standardizes the questions an operator
must be able to answer immediately: **what am I changing, what is its current state, what action am
I taking, and what could the change break?**

## Design contract

### Reusable layout

- Build a shared selected-entity editor with:
  - an entity selector when the screen manages multiple resources;
  - a compact current-state summary;
  - one focused form area;
  - contextual warnings adjacent to the affected fields;
  - a consistent transaction action.
- Keep the summary factual and label the source of live, configured, and unknown values.
- Collapse only explanatory detail. Critical safety notices must remain visible.
- Preserve keyboard order, semantic labels, responsive behavior, and existing transaction behavior.

### Cross-screen vocabulary

- Use `Add to transaction` for an existing-resource edit.
- Use a specific create label such as `Create and add to transaction` only when it improves clarity.
- Use `Edit`, `Assign`, or `Inspect` for row actions; do not mix these meanings.
- Separate destructive actions from normal save actions and retain their danger treatment.
- Keep no-proxy, loading, unread, empty, failed-read, success, and refusal states distinct.

### Density and disclosure

- Prefer short current-state summaries to repeated prose.
- Group related fields into compact rows or fieldsets.
- Use disclosures for detailed device-contract, capture, and client-policy provenance.
- Do not hide in-band warnings, destructive consequences, or command-form uncertainty.

## Rollout order

| Phase | Surface | Change | Dependency |
|---|---|---|---|
| 1 | UI primitives | Add a responsive `EntityEditor` shell and `EntitySummary` component with focused tests. | None |
| 2 | IP addressing | Migrate the interface editor to the entity-selector, current-state, and focused-action layout. | Phase 1 |
| 3 | VRFs | Replace disconnected Manage buttons and separate selected-resource forms with one selected-VRF editor. | Phase 1 |
| 4 | Users and roles | Add selected-account state and group credential, privilege, role, SSH-key, and lifecycle intents. | Phase 1 |
| 5 | OSPF | Consolidate six independent write panels into focused process action groups. | Phase 1 |
| 6 | System settings | Add section navigation and use a consistent one-resource settings editor. | Phase 1 |
| 7 | NTP and static routes | Add compact state summaries and entity-aware editors without changing command semantics. | Phase 1 |
| 8 | VLAN and Port-Channel polish | Replace local one-off markup with the shared primitives where behavior already matches. | Phases 1-7 |

## Verification

For every phase:

- Add or update focused component tests for the changed behavior and accessible names.
- Preserve all command composition, guards, read-source honesty, and transaction semantics.
- Run the smallest relevant Vitest target.
- Run `npm run typecheck -w arista-webui`.
- Run `npm run lint -w arista-webui`.
- At major visual checkpoints, verify the page at 320px, 768px, 1024px, and 1440px.

## Boundaries

- Always preserve the distinction between running-config, live device answers, and unknown values.
- Always keep changes incremental and route them through existing transaction and confirmation paths.
- Ask before adding dependencies, changing device-facing contracts, or changing CI configuration.
- Never commit secrets, hide read failures, infer device support from presentation, or weaken existing
  transaction and destructive-operation guards.

## First implementation slice

The first slice adds the shared editor primitives and migrates IP addressing. It is intentionally
limited to presentation and accessibility; it must not change the screen's action model, eAPI reads,
or staged command text.

## Implementation status

Completed on 2026-12-12:

- IP addressing, VRFs, Users, OSPF, System Settings, NTP, and Static Routes use the selected-entity
  or focused-settings layout.
- VLAN and Port-Channel use the shared entity-summary primitive.
- Shared `EntityEditor` and `EntitySummary` components have responsive styling and focused tests.
- The complete web UI test suite passes: 73 files and 1,264 tests.
- TypeScript, lint, production build, and `git diff --check` pass. Existing Fast Refresh, hook,
  and bundle-size warnings remain outside this presentation-only rollout.
