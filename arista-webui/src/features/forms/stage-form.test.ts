/**
 * `stageFormInput` (#202) — the form-layer → transaction-coordinator bridge. The command text is the
 * client's own (`buildCommands`); these tests pin the transaction-side facts: the entry shape, the
 * empty-form refusal, the risk passthrough, and the user-form secret redaction. No device (DR-034).
 */
import { describe, expect, it } from 'vitest'

import { stageFormInput } from './stage-form'

describe('stageFormInput', () => {
  it('composes a VLAN form into one transaction entry', () => {
    const staged = stageFormInput('vlan', '20', {
      name: { status: 'set', value: 'LAB20' },
      state: { status: 'set', value: 'active' },
    }, { source: '/vlans/manage', action: 'edit VLAN 20' })

    expect(staged.source).toBe('/vlans/manage')
    expect(staged.action).toBe('edit VLAN 20')
    expect(staged.commands).toEqual(['vlan 20', 'name LAB20', 'state active'])
    expect(staged.display).toEqual(['vlan 20', 'name LAB20', 'state active'])
    expect(staged.risks).toEqual([])
    expect(staged.redactDiff).toBeUndefined()
  })

  it('passes the screen’s risk notes through', () => {
    const staged = stageFormInput('vlan', '20', {
      name: { status: 'set', value: 'LAB20' },
      state: { status: 'unchanged' },
    }, { source: '/vlans/manage', action: 'rename VLAN 20', risks: ['referenced by 3 config lines'] })

    expect(staged.risks).toEqual(['referenced by 3 config lines'])
  })

  it('refuses an all-unchanged form instead of staging a no-op entry', () => {
    expect(() => stageFormInput('vlan', '20', {
      name: { status: 'unchanged' },
      state: { status: 'unchanged' },
    }, { source: '/vlans/manage', action: 'edit VLAN 20' })).toThrow(/nothing to stage/u)
  })

  it('surfaces the client’s own refusal for a bad value', () => {
    expect(() => stageFormInput('vlan', '20', {
      name: { status: 'set', value: 'LAB20' },
      state: { status: 'set', value: 'enabled' },
    }, { source: '/vlans/manage', action: 'edit VLAN 20' })).toThrow()
  })

  it('surfaces the client’s own refusal for a bad id', () => {
    expect(() => stageFormInput('vlan', '9999', {
      name: { status: 'set', value: 'LAB20' },
      state: { status: 'unchanged' },
    }, { source: '/vlans/manage', action: 'edit VLAN 9999' })).toThrow()
  })

  it('redacts the user form’s review copy and diff (the sshkey line carries key material)', () => {
    const staged = stageFormInput('user', 'svc', {
      privilege: { status: 'set', value: '1' },
      role: { status: 'unchanged' },
      sshkey: { status: 'unchanged' },
    }, { source: '/users', action: 'edit user svc' })

    expect(staged.commands).toEqual(['username svc privilege 1'])
    expect(staged.display).toEqual(['username svc privilege 1'])
    expect(staged.redactDiff).toBeDefined()
    // The redaction is the users screen's rule: a `secret <fmt> <value>` tail becomes the placeholder.
    expect(staged.redactDiff?.('username svc secret 0 hunter2')).not.toContain('hunter2')
  })

  it('composes the interface form’s inverted shutdown pair through the same bridge', () => {
    const staged = stageFormInput('interface', 'Ethernet1', {
      description: { status: 'set', value: 'uplink' },
      mtu: { status: 'unchanged' },
      shutdown: { status: 'unset' },
    }, { source: '/interfaces', action: 'edit Ethernet1' })

    expect(staged.commands).toEqual(['interface Ethernet1', 'description uplink', 'shutdown'])
  })
})