/**
 * Pins for M13's screen contracts (`src/eapi/show-contracts.ts`). Two layers, same as the client's
 * own fixture discipline:
 *
 * 1. **Type layer** — `expectTypeOf` on `ShowReply<key>` proves the augmentation actually lands on
 *    every M13 literal, and proves the literals that are NOT augmented (`lag`, and the USAGE.md §4
 *    probe `'lag counters'`) stay `unknown`, because an unmodelled command must be narrowed on
 *    purpose, not silently trusted.
 * 2. **Shape layer** — the payload literals below are **verbatim copies** of the recorded replies:
 *    the cEOS-lab 4.28.14M captures under `arista-api-client/test/fixtures/live/ceos-4.28.14M/`
 *    and the DCS-7050TX-64 / 4.28.13.1M capture under
 *    `arista-api-client/test/fixtures/show/show-version--4.28.13.1M-dcs-7050tx-64.json`, plus the
 *    `Ethernet1` status row preserved verbatim in
 *    `arista-api-client/src/resources/interfaces.test.ts` (`LAB_ROW_ETHERNET1`, captured before the
 *    2026-11-06 M12c re-run returned an empty `interfaceStatuses` map). Assigning each literal
 *    straight to `ShowReply<key>` makes the **compiler** check it: a contract that drifts from real
 *    device output fails `npm run typecheck`, and the runtime `expect` lines keep the copies honest.
 *    Nothing here contacts a switch (offline rule, DR-011).
 */

import { describe, expect, expectTypeOf, it } from 'vitest'
import type { ShowReply } from '@devhax-heavy-industries/arista-eapi'

import type {
  ShowInterfaceStatusRow,
  ShowInterfacesStatusReply,
  ShowIpInterfaceBriefReply,
  ShowIpOspfNeighborReply,
  ShowIpOspfReply,
  ShowManagementApiHttpCommandsReply,
  ShowMlagReply,
  ShowNtpAssociationsReply,
  ShowNtpStatusReply,
  ShowPortChannelDenseReply,
  ShowRouteMapReply,
  ShowSpanningTreeReply,
  ShowVersionReply,
  ShowVlanEntry,
  ShowVlanReply,
  ShowVrfReply,
  ShowVrrpReply,
} from './show-contracts'

type Exactly<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false

describe('the augmentation lands on every modelled M13 literal (ARCHITECTURE §9.1)', () => {
  it('each modelled command resolves to this file\'s contract, not to `unknown`', () => {
    expectTypeOf<Exactly<ShowReply<'version'>, ShowVersionReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'interfaces status'>, ShowInterfacesStatusReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'vlan'>, ShowVlanReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'mlag'>, ShowMlagReply>>().toEqualTypeOf<true>()
    // S1 (#71) added the sixth literal; the spelling is the command with no `show ` prefix.
    expectTypeOf<Exactly<ShowReply<'management api http-commands'>, ShowManagementApiHttpCommandsReply>>().toEqualTypeOf<true>()
    // S5 (#75) added the seventh literal — capture-backed on both targets (STATUS.md:143 names this
    // command as the route the LAG screen takes instead of the never-captured `show lag`).
    expectTypeOf<Exactly<ShowReply<'port-channel dense'>, ShowPortChannelDenseReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ip interface brief'>, ShowIpInterfaceBriefReply>>().toEqualTypeOf<true>()
    // B3 (#88) step 1 + B2 (#87): the operational STP read and the routing status reads.
    expectTypeOf<Exactly<ShowReply<'spanning-tree'>, ShowSpanningTreeReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ip ospf'>, ShowIpOspfReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ip ospf neighbor'>, ShowIpOspfNeighborReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'route-map'>, ShowRouteMapReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'vrrp'>, ShowVrrpReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ntp status'>, ShowNtpStatusReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ntp associations'>, ShowNtpAssociationsReply>>().toEqualTypeOf<true>()
  })

  it('`show lag` stays unmodelled until a capture exists — no invented LAG shape (STATUS §3)', () => {
    expectTypeOf<ShowReply<'lag'>>().toEqualTypeOf<unknown>()
    expectTypeOf<ShowReply<'lag'>>().not.toBeAny()
    expectTypeOf<ShowReply<'lag counters'>>().toEqualTypeOf<unknown>()
    // @ts-expect-error - a LAG screen cannot read `.mtu` off a command this app has not captured
    const unmodelled: { mtu?: number } = {} as unknown as ShowReply<'lag'>
    expect(unmodelled).toEqual({})
  })
})

describe('the contracts accept the recorded device replies verbatim (compiler-side pins)', () => {
  // `arista-api-client/test/fixtures/show/show-version--4.28.13.1M-dcs-7050tx-64.json` (`result`-bare).
  const capVersion7050tx: ShowVersionReply = {
    hostname: 'sw1',
    version: '4.28.13.1M',
    systemMacAddress: '00:00:00:00:00:00',
    modelName: 'DCS-7050TX-64',
    serialNumber: '0000000000',
    aristaHardwareModel: 'DCS-7050TX-64',
    aristaHardwareVersion: '0.00',
    internalVersion: '4.28.13.1M',
    internalArch: 'ap48_h_-r4',
    architecture: 'x86_64',
    versionFormat: 'short',
    mem: 7934740,
    bootupTimestamp: 0,
    uptime: 0,
    uptimeString: '0:00:00',
    versionInfo: [{ version: 'eos4.28.13.1M.vmlinux', imageType: 'eroute', email: '', timestamp: '' }],
  }

  // `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-version.json` → `result`.
  const capVersionCeos: ShowVersionReply = {
    imageFormatVersion: '1.0',
    cEosToolsVersion: '1.1',
    uptime: 35.9098596572876,
    modelName: 'cEOSLab',
    kernelVersion: '6.18.33.2-microsoft-standard-WSL2',
    internalVersion: '4.28.14M-50015774.42814M',
    memTotal: 65799848,
    mfgName: 'Arista',
    serialNumber: '',
    systemMacAddress: '00:00:00:00:00:00',
    bootupTimestamp: 1793981465.5379803,
    memFree: 49947136,
    version: '4.28.14M-50015774.42814M (engineering build)',
    configMacAddress: '00:00:00:00:00:00',
    isIntlVersion: false,
    imageOptimization: 'None',
    internalBuildId: '9ce2494c-255b-4104-b282-676994531323',
    hardwareRevision: '',
    hwMacAddress: '00:00:00:00:00:00',
    architecture: 'i686',
  }

  // `…/show-vlan.json` → `result`.
  const capVlan: ShowVlanReply = {
    sourceDetail: '',
    vlans: {
      '1': { status: 'active', name: 'default', interfaces: {}, dynamic: false },
    },
  }

  // `…/show-mlag.json` → `result`.
  const capMlag: ShowMlagReply = {
    localInterface: '',
    state: 'disabled',
    reloadDelay: 300,
    peerLink: '',
    dualPrimaryDetectionState: 'disabled',
    reloadDelayNonMlag: 300,
    mlagPorts: { 'Disabled': 0, 'Active-partial': 0, 'Inactive': 0, 'Configured': 0, 'Active-full': 0 },
    portsErrdisabled: false,
    dualPrimaryPortsErrdisabled: false,
  }

  const capNtpStatus: ShowNtpStatusReply = { status: 'unsynchronised' }
  const capNtpAssociations: ShowNtpAssociationsReply = {
    peers: {
      'ntp1.net.unc.edu': {
        delay: 6.631,
        jitter: 3.872,
        lastReceived: 1796866738,
        peerType: 'unicast',
        reachabilityHistory: [true, true, true],
        condition: 'reject',
        offset: 78564.307,
        peerIpAddr: '152.2.253.126',
        pollInterval: 64,
        refid: 'GPS',
        stratumLevel: 1,
      },
    },
  }

  // The 2026-11-06 capture of this command answered an empty map — that reply must type too.
  const capInterfacesStatusEmpty: ShowInterfacesStatusReply = { interfaceStatuses: {} }

  // `Ethernet1` row of the earlier capture of the same command, kept verbatim by the client suite.
  const capStatusRowEthernet1: ShowInterfaceStatusRow = {
    vlanInformation: { interfaceMode: 'bridged', vlanId: 1, interfaceForwardingModel: 'bridged' },
    bandwidth: 1000000000,
    interfaceType: 'EbraTestPhyPort',
    description: '',
    autoNegotiateActive: false,
    duplex: 'duplexFull',
    autoNegotigateActive: false,
    linkStatus: 'connected',
    lineProtocolStatus: 'up',
  }

  // Sibling `show interfaces` spelling the reader also accepts (pyeapi capture): same row type.
  const capStatusRowSiblingSpelling: ShowInterfaceStatusRow = {
    description: '',
    interfaceStatus: 'connected',
    lineProtocolStatus: 'up',
    mtu: 9216,
    hardware: 'ethernet',
  }
  const capInterfacesStatusSibling: ShowInterfacesStatusReply = { interfaces: { Management1: capStatusRowSiblingSpelling } }

  it('the 7050TX-64 version capture types, and its switch-only keys read', () => {
    expect(capVersion7050tx.hostname).toBe('sw1')
    expect(capVersion7050tx.modelName).toBe('DCS-7050TX-64')
    expect(capVersion7050tx.versionInfo).toHaveLength(1)
  })

  it('the cEOS-lab version capture types, and the screens required keys are the shared intersection', () => {
    expect(capVersionCeos.hostname).toBeUndefined()
    expect(capVersionCeos.mem).toBeUndefined()
    for (const reply of [capVersion7050tx, capVersionCeos]) {
      expect(typeof reply.version).toBe('string')
      expect(typeof reply.modelName).toBe('string')
      expect(typeof reply.systemMacAddress).toBe('string')
      expect(typeof reply.internalVersion).toBe('string')
      expect(typeof reply.architecture).toBe('string')
      expect(typeof reply.bootupTimestamp).toBe('number')
      expect(typeof reply.uptime).toBe('number')
    }
  })

  it('the vlan capture types with decimal-string map keys and an unknown-member map', () => {
    const entry = capVlan.vlans['1']
    expect(entry?.name).toBe('default')
    expect(entry?.dynamic).toBe(false)
    expectTypeOf(entry).toEqualTypeOf<ShowVlanEntry>()
    expect(entry?.interfaces).toEqual({})
  })

  it('the mlag capture types, keys present while MLAG is disabled', () => {
    expect(capMlag.state).toBe('disabled')
    expect(capMlag.mlagPorts['Active-full']).toBe(0)
    expect(capMlag.peerLink).toBe('')
  })

  it('the supplied NTP status and associations captures type their live fields', () => {
    expect(capNtpStatus.status).toBe('unsynchronised')
    expect(capNtpAssociations.peers['ntp1.net.unc.edu']?.peerIpAddr).toBe('152.2.253.126')
    expect(capNtpAssociations.peers['ntp1.net.unc.edu']?.reachabilityHistory).toEqual([true, true, true])
  })

  // `…/recordings/7050tx-64-r-4.28.13.1M/show-management-api-http-commands--hw-inventory.json`,
  // capture 1's second `result` entry. Two deliberate departures from a byte-exact copy, both F8 (#70)
  // contract (d): the `users` map is empty here because the real capture keys it by the **operator's
  // login** with byte/counter values, and the endpoint host stays the capture lane's `<hw-redacted>`.
  // The key *shape* — `users` is an object, `urls` names `Management1` — is what the contract pins.
  const capMgmtApiHardware: ShowManagementApiHttpCommandsReply = {
    httpServer: { running: false, configured: false, port: 80 },
    users: {},
    bytesOut: 11620105,
    logLevel: 'none',
    dscpValue: 0,
    corsOrigins: [],
    hitCount: 75,
    vrf: 'default',
    lastHitTime: 1794184543.7545743,
    tlsProtocol: ['1.0', '1.1', '1.2'],
    localHttpServer: { running: false, configured: false, port: 8080 },
    executionTime: 68.98355392968551,
    enabled: true,
    fipsEnabled: false,
    httpsServer: { running: true, configured: true, port: 443 },
    requestCount: 66,
    vrfs: ['default'],
    urls: ['Management1 : https://<hw-redacted>:443'],
    unixSocketServer: { running: false, configured: false },
    bytesIn: 12169,
    commandCount: 172,
    iframeAncestors: [],
  }

  // `…/live/ceos-4.28.14M/show-management-api-http-commands.json` → `result`. Note the device pads the
  // interface token with SPACES before the colon — a screen parser cannot assume one space.
  const capMgmtApiCeos: ShowManagementApiHttpCommandsReply = {
    tlsProtocol: ['1.0', '1.1', '1.2'],
    urls: ['Vlan100     : https://10.0.100.1:443'],
    httpServer: { running: false, configured: false, port: 80 },
    users: {},
    localHttpServer: { running: false, configured: false, port: 8080 },
    executionTime: 0,
    dscpValue: 0,
    bytesOut: 0,
    enabled: true,
    fipsEnabled: false,
    httpsServer: { running: true, configured: true, port: 443 },
    corsOrigins: [],
    hitCount: 0,
    vrf: 'default',
    iframeAncestors: [],
    unixSocketServer: { running: false, configured: false },
    requestCount: 0,
    vrfs: ['default'],
    commandCount: 0,
    logLevel: 'none',
    bytesIn: 0,
  }

  it('both management-api captures type, and the serving interface is readable from each', () => {
    expect(capMgmtApiHardware.urls[0]).toContain('Management1')
    expect(capMgmtApiCeos.urls[0]).toContain('Vlan100')
    expect(capMgmtApiHardware.lastHitTime).toBeTypeOf('number')
    // The cEOS answer carries no `lastHitTime` key, so the contract cannot promise it.
    expect(capMgmtApiCeos.lastHitTime).toBeUndefined()
    for (const reply of [capMgmtApiHardware, capMgmtApiCeos]) {
      expect(reply.enabled).toBe(true)
      expect(reply.vrf).toBe('default')
      expect(reply.httpsServer.running).toBe(true)
      expect(Array.isArray(reply.urls)).toBe(true)
    }
    // @ts-expect-error - `urls` is a string list, not a map, so a screen cannot index it by interface
    const notAMap = capMgmtApiHardware.urls.Management1
    expect(notAMap).toBeUndefined()
  })

  it('both interface-status spellings type, empty map included', () => {
    expect(capInterfacesStatusEmpty.interfaceStatuses).toEqual({})
    expect(capInterfacesStatusSibling.interfaces?.Management1.interfaceStatus).toBe('connected')
    // @ts-expect-error - `.status` is the client's normalised column, not a device column in the raw reply
    const notARawColumn = capStatusRowEthernet1.status
    expect(notARawColumn).toBeUndefined()
    expect(capStatusRowEthernet1.linkStatus).toBe('connected')
    expect(capStatusRowEthernet1.autoNegotigateActive).toBe(false)
  })

  // `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-port-channel-dense.json` → `result`
  // (CLI-format capture, `hardwareEvidence: none` — container evidence only, DR-043).
  const capDenseCeos: ShowPortChannelDenseReply = {
    numberOfAggregators: 0,
    numberOfChannelsInUse: 0,
    portChannels: {
      'Port-Channel1': {
        inactive: false,
        protocol: 'lacp',
        lacpMode: 'active',
        linkState: 'down',
        ports: {
          Ethernet2: {
            staticLag: false,
            lacpState: { collecting: false, distributing: false, synchronization: false, defaulted: true, timeout: false, activity: true, expired: false, aggregation: true },
            intf: 'Ethernet2',
            suspended: false,
            lagMember: false,
            lacpMisconfig: { status: 'noAgg' },
            exceedsMaxWeight: false,
            linkDown: false,
          },
        },
      },
    },
  }

  // `arista-api-client/test/fixtures/recordings/7050tx-64-r-4.28.13.1M/show-port-channel-dense--hw-inventory.json`
  // → the sweep's `captures[]` entry for `['enable','show port-channel dense']`, `result[1]` (the
  // `result[0]` slot is that request's own `enable` ack).
  const capDenseHw: ShowPortChannelDenseReply = {
    numberOfAggregators: 1,
    numberOfChannelsInUse: 1,
    portChannels: {
      'Port-Channel10': {
        inactive: false,
        protocol: 'lacp',
        lacpMode: 'active',
        linkState: 'up',
        ports: {
          Ethernet4: {
            staticLag: false,
            lacpState: { collecting: true, distributing: true, synchronization: true, defaulted: false, timeout: false, activity: true, expired: false, aggregation: true },
            intf: 'Ethernet4',
            suspended: false,
            lagMember: true,
            lacpMisconfig: { status: 'bundled' },
            exceedsMaxWeight: false,
            linkDown: false,
          },
          Ethernet5: {
            staticLag: false,
            lacpState: { collecting: true, distributing: true, synchronization: true, defaulted: false, timeout: false, activity: true, expired: false, aggregation: true },
            intf: 'Ethernet5',
            suspended: false,
            lagMember: true,
            lacpMisconfig: { status: 'bundled' },
            exceedsMaxWeight: false,
            linkDown: false,
          },
        },
      },
    },
  }

  it('both dense captures type verbatim, and its vocabularies stay device answers', () => {
    expect(capDenseHw.numberOfChannelsInUse).toBe(1)
    expect(capDenseCeos.numberOfChannelsInUse).toBe(0)
    expect(capDenseHw.portChannels['Port-Channel10']?.ports['Ethernet4']?.lagMember).toBe(true)
    expect(capDenseCeos.portChannels['Port-Channel1']?.ports['Ethernet2']?.lacpMisconfig.status).toBe('noAgg')
    // @ts-expect-error - `lacpMode` is the device's string, not the client's `LacpMode` union: an
    // answer like `fast` (rejected at the config-table read, DR-079) must still type here.
    const coerced: 'active' | 'passive' | 'on' = capDenseHw.portChannels['Port-Channel10']!.lacpMode
    expect(coerced).toBe('active')
  })
})

describe('show ip interface brief — modelled from the two committed positives (the #76 correction)', () => {
  // `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-ip-interface-brief.json` → `result`
  // verbatim (CLI-capture path, run-owned container; identity pins travel with the file).
  const capBriefCeos: ShowIpInterfaceBriefReply = {
    interfaces: {
      Vlan110: { name: 'Vlan110', interfaceStatus: 'notconnect', interfaceAddress: { ipAddr: { maskLen: 24, address: '10.0.110.1' } }, ipv4Routable240: false, lineProtocolStatus: 'lowerLayerDown', mtu: 1500 },
      Vlan100: { name: 'Vlan100', interfaceStatus: 'connected', interfaceAddress: { ipAddr: { maskLen: 24, address: '10.0.100.1' } }, ipv4Routable240: false, lineProtocolStatus: 'up', mtu: 1500 },
    },
  }

  // `recordings/7050tx-64-r-4.28.13.1M/show-ip-interface-brief--hw-inventory.json` → the sweep's
  // `captures[]` entry for `['enable','show ip interface brief']`, `result[1]` (`result[0]` is the
  // enable ack). The address VALUE is redacted in the fixture; the SHAPE is hardware evidence.
  const capBriefHw: ShowIpInterfaceBriefReply = {
    interfaces: {
      Management1: { name: 'Management1', interfaceStatus: 'connected', interfaceAddress: { ipAddr: { maskLen: 24, address: '<hw-redacted>' } }, ipv4Routable240: false, lineProtocolStatus: 'up', mtu: 1500 },
    },
  }

  it('both brief captures type verbatim, and the no-address spelling stays an unknown', () => {
    expect(capBriefCeos.interfaces['Vlan110']?.lineProtocolStatus).toBe('lowerLayerDown')
    expect(capBriefHw.interfaces['Management1']?.interfaceAddress.ipAddr?.maskLen).toBe(24)
    // @ts-expect-error - `ipAddr` is optional because NO capture carries the no-address spelling of
    // `interfaceAddress`; the screen must branch on its absence instead of assuming `{}` fields.
    const assumed: number = capBriefCeos.interfaces['Vlan100']!.interfaceAddress.ipAddr.maskLen
    expect(assumed).toBe(24)
    // Device vocabulary stays the device's: status strings are open spellings, not unions.
    const status: string = capBriefCeos.interfaces['Vlan110']?.interfaceStatus as string
    expect(status).toBe('notconnect')
  })
})

describe('S16 (#90): `vrf` is modelled from positive captures on BOTH targets', () => {
  it('the augmentation lands on ShowReply<\'vrf\'>', () => {
    expectTypeOf<Exactly<ShowReply<'vrf'>, ShowVrfReply>>().toEqualTypeOf<true>()
  })

  // The two payloads below are verbatim copies of the recorded replies: the 7050TX-64 hardware
  // inventory capture (`show-vrf--hw-inventory.json`, capture `['enable','show vrf']`, `result[1]`)
  // and the cEOS-lab 4.28.14M live capture (`live/ceos-4.28.14M/show-vrf.json`, `result`). Both
  // carries exactly the `default` VRF — the contract notes that no capture proves a named-VRF entry.
  const capVrfHw: ShowVrfReply = {
    vrfs: {
      default: {
        routeDistinguisher: '',
        vrfState: 'up',
        interfacesV6: [],
        interfacesV4: ['Management1'],
        interfaces: ['Management1'],
        protocols: {
          ipv4: { routingState: 'down', protocolState: 'up', supported: true },
          ipv6: { routingState: 'down', protocolState: 'up', supported: true },
        },
      },
    },
  }

  const capVrfCeos: ShowVrfReply = {
    vrfs: {
      default: {
        routeDistinguisher: '',
        vrfState: 'up',
        interfacesV6: [],
        interfacesV4: ['Vlan100', 'Vlan110'],
        interfaces: ['Vlan100', 'Vlan110'],
        protocols: {
          ipv4: { routingState: 'up', protocolState: 'up', supported: true },
          ipv6: { routingState: 'down', protocolState: 'up', supported: true },
        },
      },
    },
  }

  it('both captures type verbatim, and the default-VRF-only truth stays visible', () => {
    expect(capVrfHw.vrfs['default']?.interfacesV4).toEqual(['Management1'])
    expect(capVrfCeos.vrfs['default']?.protocols.ipv4.routingState).toBe('up')
    expect(capVrfHw.vrfs['default']?.protocols.ipv4.routingState).toBe('down')
    // Nothing besides `default` appears in either capture — the record type is open (device keys),
    // but no screen may assume a named entry exists. @ts-expect-error below pins the REQUIRED entry
    // keys: inventing a wider section shape fails compilation.
    // @ts-expect-error - `vrfState` is required because both captures carry it; a partial entry is a contract violation
    const partial: ShowVrfReply = { vrfs: { default: { interfaces: [] } } }
    expect(partial.vrfs['default']?.interfaces).toEqual([])
    // @ts-expect-error - `routeTargets` appears in no capture and is therefore not modelled at all
    const invented: ShowVrfReply = { vrfs: {}, routeTargets: [] }
    expect(invented.vrfs).toEqual({})
  })
})

describe('B3 (#88) step 1: `spanning-tree` is modelled from positive JSON captures on BOTH targets', () => {
  it('the augmentation lands on ShowReply<\'spanning-tree\'>', () => {
    expectTypeOf<Exactly<ShowReply<'spanning-tree'>, ShowSpanningTreeReply>>().toEqualTypeOf<true>()
  })

  // Verbatim `result[1]` of the 7050TX-64 hw inventory capture (`show-spanning-tree--hw-inventory.json`)
  // and `result` of the configured cEOS-lab capture (`live/ceos-4.28.14M/show-spanning-tree.json`,
  // the 2026-11-19 refresh — MST0 at the provisioned priority 4096, Ethernet1 forwarding).
  const capStpHw: ShowSpanningTreeReply = {
    spanningTreeInstances: {
      MST0: {
        protocol: 'mstp',
        bridge: { priority: 32768, macAddress: '00:00:00:00:00:00', systemIdExtension: 0, forwardDelay: 15, helloTime: 2, maxAge: 20 },
        rootBridge: { priority: 28672, macAddress: '00:00:00:00:00:00', systemIdExtension: 4095, forwardDelay: 2, helloTime: 2, maxAge: 20 },
        rootPort: { portNumber: 13, interface: 'Ethernet13', cost: { internalCost: 0, externalCost: 2000 } },
        interfaces: {
          'Port-Channel10': {
            priority: 128, linkType: 'p2p', state: 'forwarding', cost: 1999, role: 'designated',
            inconsistentFeatures: { loopGuard: false, rootGuard: false, mstPvstBorder: false, bridgeAssurance: false },
            portNumber: 100, isEdgePort: true, boundaryType: 'none',
          },
        },
      },
    },
  }

  const capStpCeos: ShowSpanningTreeReply = {
    spanningTreeInstances: {
      MST0: {
        protocol: 'mstp',
        bridge: { priority: 4096, macAddress: '00:00:00:00:00:00', systemIdExtension: 0, forwardDelay: 15, helloTime: 2, maxAge: 20 },
        interfaces: {
          Ethernet1: {
            priority: 128, linkType: 'p2p', state: 'forwarding', cost: 20000, role: 'designated',
            inconsistentFeatures: { loopGuard: false, rootGuard: false, mstPvstBorder: false, bridgeAssurance: false },
            portNumber: 1, isEdgePort: true, boundaryType: 'none',
          },
        },
      },
    },
  }

  it('both captures type verbatim, and the hw-only rootBridge/rootPort stay optional', () => {
    expect(capStpHw.spanningTreeInstances['MST0']?.rootPort?.interface).toBe('Ethernet13')
    expect(capStpCeos.spanningTreeInstances['MST0']?.rootBridge).toBeUndefined()
    expect(capStpCeos.spanningTreeInstances['MST0']?.interfaces['Ethernet1']?.state).toBe('forwarding')
    // @ts-expect-error - `protocol` is required (both captures carry it); a partial instance is a contract violation
    const partial: ShowSpanningTreeReply = { spanningTreeInstances: { MST0: { bridge: capStpCeos.spanningTreeInstances['MST0']!.bridge, interfaces: {} } } }
    expect(partial.spanningTreeInstances['MST0']?.protocol).toBeUndefined()
  })
})

describe('B2 (#87): the routing status reads land on their literals with capture-honest floors', () => {
  it('each modelled routing literal resolves to this file\'s contract', () => {
    expectTypeOf<Exactly<ShowReply<'ip ospf'>, ShowIpOspfReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'ip ospf neighbor'>, ShowIpOspfNeighborReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'route-map'>, ShowRouteMapReply>>().toEqualTypeOf<true>()
    expectTypeOf<Exactly<ShowReply<'vrrp'>, ShowVrrpReply>>().toEqualTypeOf<true>()
  })

  // `ip ospf` / `ip ospf neighbor`: the cEOS-lab JSON captures ONLY (the hw sweep captured these in
  // TEXT form with empty output — the command runs on the switch, its JSON field set is not
  // established there, DR-043). The instance literal below is the modelled-key subset of
  // `live/ceos-4.28.14M/show-ip-ospf.json` `vrfs.default.instList['1']` (the capture carries more
  // keys; narrowing is the floor this file's header defines).
  const capOspfCeos: ShowIpOspfReply = {
    vrfs: { default: { instList: { '1': { instanceId: 1, vrf: 'default', routerId: '10.0.110.1', shutDown: false, numAreas: 1, numBackboneNeighbors: 0 } } } },
  }
  const capOspfNbrCeos: ShowIpOspfNeighborReply = {
    vrfs: { default: { instList: { '1': { ospfNeighborEntries: [] } } } },
  }

  // `route-map`: hw capture `result[1]` (empty — none configured on the switch) and the populated
  // cEOS capture `result`. `vrrp`: BOTH captures answer `virtualRouters: []` verbatim.
  const capRouteMapHw: ShowRouteMapReply = { routeMaps: {} }
  const capRouteMapCeos: ShowRouteMapReply = {
    routeMaps: {
      'RM-LAB-IMPORT': {
        entries: {
          '10': { filterType: 'permit', matchRules: { prefixList: 'PL-LAB-STATIC' }, setRules: {}, subRouteMap: { name: '', invert: false }, description: [] },
          '20': { filterType: 'deny', matchRules: {}, setRules: {}, subRouteMap: { name: '', invert: false }, description: [] },
        },
      },
    },
  }
  const capVrrpHw: ShowVrrpReply = { virtualRouters: [] }
  const capVrrpCeos: ShowVrrpReply = { virtualRouters: [] }

  it('the routing captures type verbatim and the empty-container truths stay visible', () => {
    expect(capOspfCeos.vrfs['default']?.instList?.['1']?.routerId).toBe('10.0.110.1')
    expect(capOspfNbrCeos.vrfs['default']?.instList?.['1']?.ospfNeighborEntries).toEqual([])
    expect(capRouteMapHw.routeMaps).toEqual({})
    expect(capRouteMapCeos.routeMaps['RM-LAB-IMPORT']?.entries?.['10']?.filterType).toBe('permit')
    expect(capVrrpHw.virtualRouters).toEqual([])
    expect(capVrrpCeos.virtualRouters).toEqual([])
    // @ts-expect-error - `vrfs` is required on the ospf reply; a bare object is a contract violation
    const partial: ShowIpOspfReply = {}
    expect(partial.vrfs).toBeUndefined()
  })

  it('`bgp summary`/`bgp neighbors` stay UNMODELLED — the double negative stands (audit #87)', () => {
    // hw: `% Not supported` (code 1000, show-bgp-summary--hw-inventory.json); cEOS: `errors: ["Not
    // supported"]` (show-bgp-summary.json). A refusal is recorded, never modelled — same standing as
    // `lag` above. The routing screen renders this negative as copy, not as a typed read.
    expectTypeOf<ShowReply<'bgp summary'>>().toEqualTypeOf<unknown>()
    expectTypeOf<ShowReply<'bgp neighbors'>>().toEqualTypeOf<unknown>()
    expectTypeOf<ShowReply<'bgp summary'>>().not.toBeAny()
  })
})
