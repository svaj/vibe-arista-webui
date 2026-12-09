/**
 * `resourceForms` — the resource-property form layer.
 *
 * These tests pin the command composition: one field in each state, the ordering, the submode wrapping,
 * and the id validation. No device, no container, no cEOS (DR-034, docs/TESTING.md §3).
 */

import { describe, expect, it } from 'vitest'

import {
  buildCommands,
  initialFormState,
  vlanForm,
  switchportForm,
  interfaceForm,
  portChannelForm,
  userForm,
  ipInterfaceForm,
  vrfForm,
  getFormDescriptor,
  resourceForms,
  type FieldState,
  type FormState,
} from './resource-forms'

describe('resourceForms', () => {
  describe('vlanForm', () => {
    it('emits no commands when all fields are unchanged', () => {
      const state = initialFormState<'name' | 'state', string>(['name', 'state'])
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([])
    })

    it('emits the name command when set', () => {
      const state: FormState<'name' | 'state', string> = {
        name: { status: 'set', value: 'LAB20' },
        state: { status: 'unchanged' },
      }
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([
        'vlan 20',
        'name LAB20',
      ])
    })

    it('emits the state command when set', () => {
      const state: FormState<'name' | 'state', string> = {
        name: { status: 'unchanged' },
        state: { status: 'set', value: 'suspend' },
      }
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([
        'vlan 20',
        'state suspend',
      ])
    })

    it('emits both commands when both are set', () => {
      const state: FormState<'name' | 'state', string> = {
        name: { status: 'set', value: 'LAB20' },
        state: { status: 'set', value: 'active' },
      }
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([
        'vlan 20',
        'name LAB20',
        'state active',
      ])
    })

    it('emits the no form when unset', () => {
      const state: FormState<'name' | 'state', string> = {
        name: { status: 'unset' },
        state: { status: 'unchanged' },
      }
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([
        'vlan 20',
        'no name',
      ])
    })

    it('emits the default form when default', () => {
      const state: FormState<'name' | 'state', string> = {
        name: { status: 'default' },
        state: { status: 'unchanged' },
      }
      const commands = buildCommands(vlanForm, '20', state)
      expect(commands).toEqual([
        'vlan 20',
        'default name',
      ])
    })

    it('refuses an invalid id', () => {
      const state = initialFormState<'name' | 'state', string>(['name', 'state'])
      expect(() => buildCommands(vlanForm, '0', state)).toThrow()
      expect(() => buildCommands(vlanForm, '4095', state)).toThrow()
      expect(() => buildCommands(vlanForm, 'abc', state)).toThrow()
    })
  })

  describe('switchportForm', () => {
    it('emits the mode command when set', () => {
      const state: FormState<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans', string> = {
        mode: { status: 'set', value: 'trunk' },
        accessVlan: { status: 'unchanged' },
        nativeVlan: { status: 'unchanged' },
        allowedVlans: { status: 'unchanged' },
      }
      const commands = buildCommands(switchportForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'switchport mode trunk',
      ])
    })

    it('emits the access-vlan command when set', () => {
      const state: FormState<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans', string> = {
        mode: { status: 'unchanged' },
        accessVlan: { status: 'set', value: '10' },
        nativeVlan: { status: 'unchanged' },
        allowedVlans: { status: 'unchanged' },
      }
      const commands = buildCommands(switchportForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'switchport access vlan 10',
      ])
    })

    it('emits multiple commands in descriptor order', () => {
      const state: FormState<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans', string> = {
        mode: { status: 'set', value: 'trunk' },
        accessVlan: { status: 'set', value: '10' },
        nativeVlan: { status: 'set', value: '1' },
        allowedVlans: { status: 'set', value: '10-20,30' },
      }
      const commands = buildCommands(switchportForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'switchport mode trunk',
        'switchport access vlan 10',
        'switchport trunk native vlan 1',
        'switchport trunk allowed vlan 10-20,30',
      ])
    })

    it('refuses an invalid switchport name', () => {
      const state = initialFormState<'mode' | 'accessVlan' | 'nativeVlan' | 'allowedVlans', string>(['mode', 'accessVlan', 'nativeVlan', 'allowedVlans'])
      expect(() => buildCommands(switchportForm, 'GigabitEthernet1', state)).toThrow()
      expect(() => buildCommands(switchportForm, 'Po1', state)).toThrow()
    })
  })

  describe('interfaceForm', () => {
    it('emits the description command when set', () => {
      const state: FormState<'description' | 'mtu' | 'shutdown', string> = {
        description: { status: 'set', value: 'uplink to core' },
        mtu: { status: 'unchanged' },
        shutdown: { status: 'unchanged' },
      }
      const commands = buildCommands(interfaceForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'description uplink to core',
      ])
    })

    it('emits the mtu command when set', () => {
      const state: FormState<'description' | 'mtu' | 'shutdown', string> = {
        description: { status: 'unchanged' },
        mtu: { status: 'set', value: '9214' },
        shutdown: { status: 'unchanged' },
      }
      const commands = buildCommands(interfaceForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'mtu 9214',
      ])
    })

    it('emits no shutdown when the shutdown field is set (inverted)', () => {
      const state: FormState<'description' | 'mtu' | 'shutdown', string> = {
        description: { status: 'unchanged' },
        mtu: { status: 'unchanged' },
        shutdown: { status: 'set', value: '' },
      }
      const commands = buildCommands(interfaceForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'no shutdown',
      ])
    })

    it('emits shutdown when the shutdown field is unset (inverted)', () => {
      const state: FormState<'description' | 'mtu' | 'shutdown', string> = {
        description: { status: 'unchanged' },
        mtu: { status: 'unchanged' },
        shutdown: { status: 'unset' },
      }
      const commands = buildCommands(interfaceForm, 'Ethernet1', state)
      expect(commands).toEqual([
        'interface Ethernet1',
        'shutdown',
      ])
    })
  })

  describe('portChannelForm', () => {
    it('emits the min-links command when set', () => {
      const state: FormState<'minLinks' | 'lacpFallback' | 'lacpTimeout', string> = {
        minLinks: { status: 'set', value: '2' },
        lacpFallback: { status: 'unchanged' },
        lacpTimeout: { status: 'unchanged' },
      }
      const commands = buildCommands(portChannelForm, 'Port-Channel10', state)
      expect(commands).toEqual([
        'interface Port-Channel10',
        'port-channel min-links 2',
      ])
    })

    it('emits the lacp-fallback command when set', () => {
      const state: FormState<'minLinks' | 'lacpFallback' | 'lacpTimeout', string> = {
        minLinks: { status: 'unchanged' },
        lacpFallback: { status: 'set', value: 'individual' },
        lacpTimeout: { status: 'unchanged' },
      }
      const commands = buildCommands(portChannelForm, 'Port-Channel10', state)
      expect(commands).toEqual([
        'interface Port-Channel10',
        'port-channel lacp fallback individual',
      ])
    })

    it('refuses an invalid Port-Channel name', () => {
      const state = initialFormState<'minLinks' | 'lacpFallback' | 'lacpTimeout', string>(['minLinks', 'lacpFallback', 'lacpTimeout'])
      expect(() => buildCommands(portChannelForm, 'Ethernet1', state)).toThrow()
      expect(() => buildCommands(portChannelForm, 'Po10', state)).toThrow()
    })
  })

  describe('userForm', () => {
    it('emits the privilege command when set', () => {
      const state: FormState<'privilege' | 'role' | 'sshkey', string> = {
        privilege: { status: 'set', value: '15' },
        role: { status: 'unchanged' },
        sshkey: { status: 'unchanged' },
      }
      const commands = buildCommands(userForm, 'admin', state)
      expect(commands).toEqual([
        'username admin',
        'privilege 15',
      ])
    })

    it('emits the role command when set', () => {
      const state: FormState<'privilege' | 'role' | 'sshkey', string> = {
        privilege: { status: 'unchanged' },
        role: { status: 'set', value: 'network-admin' },
        sshkey: { status: 'unchanged' },
      }
      const commands = buildCommands(userForm, 'admin', state)
      expect(commands).toEqual([
        'username admin',
        'role network-admin',
      ])
    })

    it('emits the sshkey command when set', () => {
      const state: FormState<'privilege' | 'role' | 'sshkey', string> = {
        privilege: { status: 'unchanged' },
        role: { status: 'unchanged' },
        sshkey: { status: 'set', value: 'ssh-rsa AAAAB3Nza...' },
      }
      const commands = buildCommands(userForm, 'admin', state)
      expect(commands).toEqual([
        'username admin',
        'sshkey ssh-rsa AAAAB3Nza...',
      ])
    })

    it('refuses an invalid username', () => {
      const state = initialFormState<'privilege' | 'role' | 'sshkey', string>(['privilege', 'role', 'sshkey'])
      expect(() => buildCommands(userForm, '', state)).toThrow()
      expect(() => buildCommands(userForm, 'admin user', state)).toThrow()
    })
  })

  describe('ipInterfaceForm', () => {
    it('emits the address command when set', () => {
      const state: FormState<'address' | 'mtu', string> = {
        address: { status: 'set', value: '10.0.0.1/24' },
        mtu: { status: 'unchanged' },
      }
      const commands = buildCommands(ipInterfaceForm, 'Vlan10', state)
      expect(commands).toEqual([
        'interface Vlan10',
        'ip address 10.0.0.1/24',
      ])
    })

    it('emits the mtu command when set', () => {
      const state: FormState<'address' | 'mtu', string> = {
        address: { status: 'unchanged' },
        mtu: { status: 'set', value: '1500' },
      }
      const commands = buildCommands(ipInterfaceForm, 'Vlan10', state)
      expect(commands).toEqual([
        'interface Vlan10',
        'mtu 1500',
      ])
    })
  })

  describe('vrfForm', () => {
    it('emits the rd command when set', () => {
      const state: FormState<'rd' | 'description', string> = {
        rd: { status: 'set', value: '65000:1' },
        description: { status: 'unchanged' },
      }
      const commands = buildCommands(vrfForm, 'MGMT', state)
      expect(commands).toEqual([
        'vrf instance MGMT',
        'rd 65000:1',
      ])
    })

    it('emits the description command when set', () => {
      const state: FormState<'rd' | 'description', string> = {
        rd: { status: 'unchanged' },
        description: { status: 'set', value: 'management VRF' },
      }
      const commands = buildCommands(vrfForm, 'MGMT', state)
      expect(commands).toEqual([
        'vrf instance MGMT',
        'description management VRF',
      ])
    })
  })

  describe('getFormDescriptor', () => {
    it('returns the descriptor for each kind', () => {
      expect(getFormDescriptor('vlan')).toBe(vlanForm)
      expect(getFormDescriptor('switchport')).toBe(switchportForm)
      expect(getFormDescriptor('interface')).toBe(interfaceForm)
      expect(getFormDescriptor('port-channel')).toBe(portChannelForm)
      expect(getFormDescriptor('user')).toBe(userForm)
      expect(getFormDescriptor('ip-interface')).toBe(ipInterfaceForm)
      expect(getFormDescriptor('vrf')).toBe(vrfForm)
    })
  })

  describe('resourceForms registry', () => {
    it('has an entry for every kind', () => {
      expect(Object.keys(resourceForms)).toEqual([
        'vlan',
        'switchport',
        'interface',
        'port-channel',
        'user',
        'ip-interface',
        'vrf',
      ])
    })
  })

  describe('initialFormState', () => {
    it('creates an unchanged state for every field', () => {
      const state = initialFormState<'a' | 'b', string>(['a', 'b'])
      expect(state).toEqual({
        a: { status: 'unchanged' },
        b: { status: 'unchanged' },
      })
    })
  })

  describe('buildCommands edge cases', () => {
    it('throws when a set field has no value', () => {
      const state = {
        name: { status: 'set' as const, value: undefined as unknown as string },
        state: { status: 'unchanged' as const },
      }
      expect(() => buildCommands(vlanForm, '20', state)).toThrow(/requires a value/)
    })
  })
})