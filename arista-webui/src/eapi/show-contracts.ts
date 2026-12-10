/**
 * M13 (#15) typed show contracts for the screens this webui needs
 * (`arista-api-client/docs/PLAN.md` M13: `show version`, `show interfaces status`, `show vlan`,
 * `show mlag`, `show lag`).
 *
 * The client deliberately ships an **empty** {@link ShowContracts} map (ARCHITECTURE.md §9.1:
 * consumers widen it by declaration merging "so app code gets typed `show` output without waiting
 * for upstream releases"), and `Node#show` keys the map on the command literal **without** its
 * `show ` prefix (`command-layer.ts`'s `showCommand`, pinning MIGRATION.md §2 / USAGE.md §4:
 * `node.show('vlan 20')`, contract key `'lag counters'`). So the M13 keys are `version`,
 * `'interfaces status'`, `vlan`, `mlag`, and `lag` — and S1 (#71) adds
 * `'management api http-commands'`, also capture-backed on both targets.
 *
 * **Evidence rule, identical to the client's capture discipline (DR-043):** every field below was
 * read out of a recorded reply, not out of documentation prose. A key present with the same type
 * in every capture of that command is required; a key seen in only one capture is optional; a key
 * no capture carries is not modelled at all. Value *sets* stay the device's — these are `string`,
 * never invented enums (DR-032/DR-057). "Absent" on a screen means "this model does not promise
 * it", not "the device cannot send it": EOS models answer more fields than any single capture, so
 * narrowing here is a floor, and the screens below only ever read modelled keys.
 *
 * This augmentation is in the app's own compilation (imported for its side effect by
 * `src/features/vlans/VlanAssignment.tsx` since F6/#68),
 * so `node.show('version')` types end-to-end; `src/eapi/show-contracts.test.ts` pins each shape
 * against verbatim capture payloads, and `src/eapi-show-contracts.test.ts` proves the consumer
 * spelling still merges through the package's published types.
 */

/**
 * `show version`. Two recorded replies:
 * - DCS-7050TX-64 / EOS **4.28.13.1M** (the target hardware):
 *   `arista-api-client/test/fixtures/show/show-version--4.28.13.1M-dcs-7050tx-64.json`
 * - cEOS-lab **4.28.14M** (`hardwareEvidence: "none"`, DR-043):
 *   `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-version.json`
 *
 * The required keys are exactly the intersection of those two captures. The two optional groups
 * name which single capture each came from — cEOS-lab carries container-only facts
 * (`cEosToolsVersion`, `kernelVersion`, …) and the switch carries image/hardware facts
 * (`hostname`, `versionInfo`, `mem`, …) the container answer omits, so no screen may treat either
 * group as always present.
 */
export interface ShowVersionReply {
  // --- required: present with the same name and type in BOTH captures -----------------------------
  /** e.g. `"4.28.13.1M"`; the cEOS capture's is an engineering-build string — pin the base, not the build. */
  readonly version: string
  /** MAC-shaped; zeroed by capture redaction in both files (the shape, not the value, is pinned). */
  readonly systemMacAddress: string
  /** `"DCS-7050TX-64"` on the switch, `"cEOSLab"` in the container. */
  readonly modelName: string
  /** Empty string on the cEOS-lab image (kept verbatim) — never assume a readable serial. */
  readonly serialNumber: string
  /** Full build string, e.g. `"4.28.14M-50015774.42814M"`. */
  readonly internalVersion: string
  /** `"x86_64"` on the 7050TX capture, `"i686"` on this WSL-hosted container capture. */
  readonly architecture: string
  /** Seconds since epoch; the 7050TX capture is a redacted `0`. */
  readonly bootupTimestamp: number
  /** Seconds up; the 7050TX capture is a redacted `0`. */
  readonly uptime: number

  // --- seen only in the 7050TX-64 hardware capture ------------------------------------------------
  readonly hostname?: string
  /** Free+used memory in KiB on the switch spelling. The container spell it `memFree`/`memTotal` instead. */
  readonly mem?: number
  readonly uptimeString?: string
  /** The switch capture spells this `"short"`; the container answer carries no `versionFormat` key. */
  readonly versionFormat?: string
  readonly internalArch?: string
  readonly aristaHardwareModel?: string
  readonly aristaHardwareVersion?: string
  /** Per-image entries; one entry object observed (`version`/`imageType`/`email`/`timestamp`), entry shape not pinned further — no screen reads it. */
  readonly versionInfo?: readonly unknown[]

  // --- seen only in the cEOS-lab 4.28.14M capture --------------------------------------------------
  /** Container-only identity fields; a 7050TX reply is not promised to carry them (and the reverse holds too). */
  readonly mfgName?: string
  readonly hwMacAddress?: string
  readonly configMacAddress?: string
  readonly hardwareRevision?: string
  readonly kernelVersion?: string
  readonly memFree?: number
  readonly memTotal?: number
  readonly isIntlVersion?: boolean
  readonly imageFormatVersion?: string
  readonly imageOptimization?: string
  readonly internalBuildId?: string
  readonly cEosToolsVersion?: string
}

/**
 * One `show interfaces status` row. Key set from the **only recorded reply of this command**
 * (`…/show-interfaces-status.json`, cEOS-lab 4.28.14M) as captured at M10a time: its `Ethernet1`
 * row is pinned verbatim in `arista-api-client/src/resources/interfaces.test.ts`
 * (`LAB_ROW_ETHERNET1`) and copied here. The 2026-11-06 M12c re-capture of the same command
 * answered an **empty** `interfaceStatuses` map, so no row key is required: a row proves its keys
 * only when the device writes them.
 *
 * `autoNegotigateActive` is not a typo on our side — the captured row carries both spellings,
 * and the mis-cased key is device data (see the client's note on `LAB_ROW_ETHERNET1`).
 */
export interface ShowInterfaceStatusRow {
  /** The operational column this command's recorded spelling uses (`"connected"`). */
  readonly linkStatus?: string
  /** The sibling `show interfaces` capture's spelling of the same column — read as a fallback by the client (divergence 12). */
  readonly interfaceStatus?: string
  /** `"up"` in both spellings; still optional because the current capture of this command has zero rows. */
  readonly lineProtocolStatus?: string
  /** Verbatim, quotes and all; `""` when the port has an empty description. */
  readonly description?: string
  /** Interface bandwidth in bits/s as captured (`1000000000`). */
  readonly bandwidth?: number
  /** Device vocabulary (`"duplexFull"` in the capture). */
  readonly duplex?: string
  /** PHY name from the capture (`"EbraTestPhyPort"`) — deliberately NOT the sibling's `hardware` class. */
  readonly interfaceType?: string
  readonly autoNegotiateActive?: boolean
  /** Captured duplicate of the key above under the device's mis-cased spelling. */
  readonly autoNegotigateActive?: boolean
  readonly mtu?: number
  /** Sibling-capture port class (`ethernet`, `loopback`, …); the recorded row for *this* command has no such key. */
  readonly hardware?: string
  readonly vlanInformation?: {
    readonly interfaceMode?: string
    readonly vlanId?: number
    readonly interfaceForwardingModel?: string
  }
}

/**
 * `show interfaces status`. The recorded cEOS-lab answer models only the map wrapper, and the map
 * itself was `{}` in the 2026-11-06 capture (its `Ethernet1` row above comes from the earlier
 * capture, pinned in the client suite). The client's reader also accepts the sibling command's
 * `interfaces` spelling for the same table ({@link ShowInterfaceStatusRow}, capture-order first),
 * so both maps are modelled and a screen must not assume a JSON `show interfaces status` answer
 * cannot also carry `output` — a unit without the model answers the text fallback after the
 * client's 1003 retry (DR-012), which is exactly why `interfaces.getStatus()` exists as the
 * failure-reporting verb in this app.
 */
export interface ShowInterfacesStatusReply {
  /** Recorded spelling of *this* command's table, keyed by interface name. */
  readonly interfaceStatuses?: Readonly<Record<string, ShowInterfaceStatusRow>>
  /** Sibling `show interfaces` spelling, accepted by the reader as the labelled fallback. */
  readonly interfaces?: Readonly<Record<string, ShowInterfaceStatusRow>>
  /** The `format:'text'` fallback envelope (DR-012 1003 retry) — present means "no JSON model here". */
  readonly output?: string
}

/**
 * One entry of `show vlan`'s map, from the cEOS-lab 4.28.14M capture
 * (`…/show-vlan.json`): `{"status":"active","name":"default","interfaces":{},"dynamic":false}`.
 * The VLAN screen's member map is not settled by the capture (`interfaces` is `{}` there), so its
 * values stay `unknown` until a configured-port capture lands; the VLAN *table* this screen
 * renders comes from the client's `vlans` resource, not from this contract.
 */
export interface ShowVlanEntry {
  /** Device vocabulary (`"active"` captured); absent does not mean "down". */
  readonly status: string
  readonly name: string
  /** Member map keyed by interface name; the only capture carries an empty map, so members are `unknown`. */
  readonly interfaces: Readonly<Record<string, unknown>>
  readonly dynamic: boolean
}

/**
 * `show vlan` — cEOS-lab 4.28.14M capture. Map keys are decimal VLAN ids as **strings**
 * (`"1"`), exactly as EOS writes JSON object keys.
 */
export interface ShowVlanReply {
  /** Captured as `""`; prose from the CLI footer area — never parsed. */
  readonly sourceDetail: string
  readonly vlans: Readonly<Record<string, ShowVlanEntry>>
}

/**
 * `show mlag` — cEOS-lab 4.28.14M capture (`state: "disabled"`, empty `peerLink`/`localInterface`,
 * `mlagPorts` keyed by state-label with integer counts). Every key in the capture is required
 * here because the capture is the only evidence — the whole model came back, MLAG merely off.
 * Statuses stay raw device strings (DR-032); the MLAG panel narrows them for display.
 */
export interface ShowMlagReply {
  /** Captured `"disabled"`; the enabled vocabularies need a real-MLAG capture before an screen branches on them. */
  readonly state: string
  /** MLAG local interface; `""` while disabled. */
  readonly localInterface: string
  /** Peer-link interface; `""` while disabled. */
  readonly peerLink: string
  /** Captured 300 (seconds). */
  readonly reloadDelay: number
  /** Captured 300 (seconds). */
  readonly reloadDelayNonMlag: number
  /** Captured key set while disabled — the labels are the device's count buckets, not ours. */
  readonly mlagPorts: Readonly<Record<string, number>>
  readonly portsErrdisabled: boolean
  readonly dualPrimaryDetectionState: string
  readonly dualPrimaryPortsErrdisabled: boolean
}

/**
 * The five literals M13 names, augmented onto the client's map (consumer spelling, USAGE.md §4).
 * **`lag` stays deliberately NOT augmented — permanently, as a recorded refusal**: the #14 §3
 * hardware sweep is DONE 2026-11-09 (probe runs 1-6) with the cEOS catalog regenerated the same day
 * (`lab-1637825-9bbb4b`), and both targets answered the `show lag` family with negatives: cEOS-lab
 * `% Incomplete` (probe-note transcripts, never files) and the 7050TX-64 `invalid command` for
 * `show lag resources` and `show port-channel detail` (committed *negative captures*
 * `show-lag-resources--hw-inventory.json`, `show-port-channel-detail--hw-inventory.json`). No
 * positive reply exists on either target, so publishing a field list would be exactly the invented
 * shape DR-011/DR-043's evidence discipline refuses — `node.show('lag')` stays `unknown` by design,
 * and the LAG screen (#75) reads the real evidence instead: `show port-channel dense` is a
 * committed positive on cEOS (`show-port-channel-dense.json`) and answered on the box
 * (`show-port-channel-dense--hw-inventory.json`), with the channel-group relation as the config-side
 * source (the Port-Channel field group in `resources/interfaces.ts`, M10c/DR-075). This is closed
 * territory, not a pending capture.
 */
/**
 * `show management api http-commands` — added for S1 (#71), because the shutdown guard asks a question
 * no config read can answer: **which interface is eAPI actually being served on?** The device answers
 * that about itself, in `urls[]`, so this is the strongest readable in-band signal the repo has.
 *
 * Two captures, both positive:
 * - DCS-7050TX-64 / **4.28.13.1M**:
 *   `arista-api-client/test/fixtures/recordings/7050tx-64-r-4.28.13.1M/show-management-api-http-commands--hw-inventory.json`
 *   → `urls: ["Management1 : https://<hw-redacted>:443"]` (the host is redacted by the capture lane),
 *   `vrf: "default"`, `httpsServer.running: true`.
 * - cEOS-lab **4.28.14M** (`hardwareEvidence: "none"`, DR-043):
 *   `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-management-api-http-commands.json`
 *   → `urls: ["Vlan100     : https://10.0.100.1:443"]` — same key, and the interface token is padded
 *   with spaces before the colon, so a parser must not assume single spacing.
 *
 * Every key below is required because both captures carry it with the same type; the one optional key
 * names which capture it came from. `users` stays `Readonly<Record<string, unknown>>` on purpose: the
 * hardware capture's entries are per-username counters (`requestCount`/`bytesOut`/`lastHitTime` under a
 * login name), which is exactly the operator-identifying data F8 (#70) contract (d) scrubs from
 * artifacts — and no screen reads it. `urls` is the only member S1 consumes.
 */
export interface ShowManagementApiHttpCommandsReply {
  /** One entry per serving endpoint, `"<interface> : <scheme>://<host>:<port>"` — device-padded. */
  readonly urls: readonly string[]
  /** The VRF the API is bound to (`"default"` in both captures). */
  readonly vrf: string
  readonly vrfs: readonly string[]
  readonly enabled: boolean
  readonly httpsServer: { readonly running: boolean; readonly configured: boolean; readonly port: number }
  readonly httpServer: { readonly running: boolean; readonly configured: boolean; readonly port: number }
  readonly localHttpServer: { readonly running: boolean; readonly configured: boolean; readonly port: number }
  readonly unixSocketServer: { readonly running: boolean; readonly configured: boolean }
  readonly tlsProtocol: readonly string[]
  /** Per-username usage counters — deliberately not modelled further (F8 contract d). */
  readonly users: Readonly<Record<string, unknown>>
  readonly corsOrigins: readonly unknown[]
  readonly iframeAncestors: readonly unknown[]
  readonly logLevel: string
  readonly dscpValue: number
  readonly fipsEnabled: boolean
  readonly bytesIn: number
  readonly bytesOut: number
  readonly commandCount: number
  readonly executionTime: number
  readonly hitCount: number
  readonly requestCount: number
  /** Hardware capture only (the cEOS answer carries no `lastHitTime` key). */
  readonly lastHitTime?: number
}

/**
 * `show port-channel dense` — added for S5 (#75). `arista-api-client/docs/STATUS.md:143` routes the
 * LAG screens here specifically (and keeps `show lag` a permanent recorded refusal — this file's
 * `lag` note above). Two positive captures, both committed:
 * - DCS-7050TX-64 / **4.28.13.1M** (inside the hw-inventory sweep envelope, `captures[]` entry with
 *   commands `["enable","show port-channel dense"]`):
 *   `arista-api-client/test/fixtures/recordings/7050tx-64-r-4.28.13.1M/show-port-channel-dense--hw-inventory.json`
 *   → one aggregator `Port-Channel10`, members `Ethernet4`/`Ethernet5` with `lagMember: true`,
 *   `lacpMisconfig.status: "bundled"`, `numberOfChannelsInUse: 1`.
 * - cEOS-lab **4.28.14M** (CLI-format capture, `hardwareEvidence: "none"`, DR-043):
 *   `arista-api-client/test/fixtures/live/ceos-4.28.14M/show-port-channel-dense.json`
 *   → `Port-Channel1` with `linkState: "down"`, `Ethernet2` `lagMember: false`,
 *   `lacpMisconfig.status: "noAgg"`, counts both `0`.
 *
 * Every key below appears with the same type in BOTH captures, so all are required; the value sets
 * (`protocol`/`lacpMode`/`linkState`/`lacpMisconfig.status`) stay `string` — device vocabulary, never
 * an app enum (DR-032). The two count members are rendered ONLY as device answers to this command —
 * issue #75's capacity rule forbids the screen pairing them with any invented platform limit
 * (DECISIONS open item 6: the 16-ports/64-members prose is wrong-SKU matrix text).
 */
export interface ShowPortChannelDenseLacpState {
  readonly collecting: boolean
  readonly distributing: boolean
  readonly synchronization: boolean
  readonly defaulted: boolean
  readonly timeout: boolean
  readonly activity: boolean
  readonly expired: boolean
  readonly aggregation: boolean
}

export interface ShowPortChannelDenseLacpMisconfig {
  /** Captured values `"bundled"` and `"noAgg"`; the vocabulary is the device's. */
  readonly status: string
}

export interface ShowPortChannelDensePort {
  readonly staticLag: boolean
  readonly lacpState: ShowPortChannelDenseLacpState
  /** The physical port name as the device spells it in this reply. */
  readonly intf: string
  readonly suspended: boolean
  /** The bundling answer this screen shows per member — this is "bundled?" as data, not inference. */
  readonly lagMember: boolean
  readonly lacpMisconfig: ShowPortChannelDenseLacpMisconfig
  readonly exceedsMaxWeight: boolean
  readonly linkDown: boolean
}

export interface ShowPortChannelDenseAggregator {
  readonly inactive: boolean
  /** Captured `"lacp"` in both; other spellings are possible device answers. */
  readonly protocol: string
  /** Captured `"active"` in both. */
  readonly lacpMode: string
  /** Captured `"up"` (hardware) and `"down"` (cEOS). */
  readonly linkState: string
  readonly ports: Readonly<Record<string, ShowPortChannelDensePort>>
}

export interface ShowPortChannelDenseReply {
  readonly numberOfAggregators: number
  readonly portChannels: Readonly<Record<string, ShowPortChannelDenseAggregator>>
  readonly numberOfChannelsInUse: number
}

/**
 * One entry of `show ip interface brief`'s JSON `interfaces` map. Field set and value spellings come
 * from the committed captures — the hardware inventory recording
 * (`7050tx-64-r-4.28.13.1M/show-ip-interface-brief--hw-inventory.json`, Management1 only; its address
 * VALUE is redacted in the fixture) and the cEOS live capture (`ceos-4.28.14M/show-ip-interface-brief.json`,
 * Vlan100/Vlan110; its `--text.json` sibling is the paired text form). The **no-address** spelling of
 * `interfaceAddress` is NOT in either capture, so `ipAddr` is modelled optional and the screen says
 * "the answer carried no ipAddr" rather than inventing `{}` semantics.
 */
export interface ShowIpInterfaceBriefInterface {
  readonly name: string
  /** Captured `"connected"` / `"notconnect"`; other spellings are device answers. */
  readonly interfaceStatus: string
  /** Captured `"up"` / `"lowerLayerDown"`; other spellings are device answers. */
  readonly lineProtocolStatus: string
  readonly mtu: number
  /** Captured `false` in every entry; an IPv4-class-D fact from the device, echoed not interpreted. */
  readonly ipv4Routable240: boolean
  readonly interfaceAddress: ShowIpInterfaceBriefAddress
}

export interface ShowIpInterfaceBriefAddress {
  /** Present in every captured entry; its ABSENT spelling is uncaptured on this platform. */
  readonly ipAddr?: {
    readonly maskLen: number
    readonly address: string
  }
}

export interface ShowIpInterfaceBriefReply {
  readonly interfaces: Readonly<Record<string, ShowIpInterfaceBriefInterface>>
}

/**
 * One protocol block inside a `show vrf` entry. Both captures carry `ipv4` and `ipv6` with the
 * same three keys, so they are required — value sets stay the device's open spellings.
 */
export interface ShowVrfProtocolState {
  /** `"up"` / `"down"` in the captures — whether routing is active for this family in this VRF. */
  readonly routingState: string
  /** `"up"` in every capture seen; open spelling. */
  readonly protocolState: string
  /** Whether the family is supported in this VRF — captured `true` four times, still a boolean floor. */
  readonly supported: boolean
}

/**
 * One VRF section of the `show vrf` reply. Both recorded replies carry exactly the **`default`**
 * VRF and nothing else, so every key here is an intersection-of-two-captures key seen in that one
 * section; a non-default VRF is expected to answer the same keys but no capture proves it.
 */
export interface ShowVrfEntry {
  /** `""` in both captures (the default VRF has no rd) — a string floor, not an enum. */
  readonly routeDistinguisher: string
  /** `"up"` in both captures; open spelling. */
  readonly vrfState: string
  /** The interfaces in this VRF — `["Management1"]` on the switch, `["Vlan100","Vlan110"]` in the lab. */
  readonly interfaces: readonly string[]
  readonly interfacesV4: readonly string[]
  readonly interfacesV6: readonly string[]
  readonly protocols: { readonly ipv4: ShowVrfProtocolState; readonly ipv6: ShowVrfProtocolState }
}

/**
 * `show vrf` — captured on BOTH targets: the 7050TX-64 hardware inventory
 * (`arista-api-client/test/fixtures/recordings/7050tx-64-r-4.28.13.1M/show-vrf--hw-inventory.json`)
 * and the cEOS-lab 4.28.14M live capture
 * (`arista-api-client/test/fixtures/live/ceos-4.28.14M/show-vrf.json`).
 * Keys are RAW device keys — `node.show()` does not re-key the reply (the `default` VRF arrives
 * under `default`, same standing as the http-commands contract's `vrf: "default"` above).
 */
export interface ShowVrfReply {
  /** Map VRF name → entry; both captures contain exactly the `default` key. */
  readonly vrfs: Readonly<Record<string, ShowVrfEntry>>
}

/**
 * One instance's bridge block inside `show spanning-tree`. Every key below appears with the same
 * name and type in BOTH captures — the 7050TX-64 hardware inventory
 * (`…/show-spanning-tree--hw-inventory.json`, capture `['enable','show spanning-tree']`, `result[1]`,
 * `MST0` at priority 32768) and the configured cEOS-lab 4.28.14M live capture
 * (`…/live/ceos-4.28.14M/show-spanning-tree.json`, `MST0` at the provisioned priority 4096).
 */
export interface ShowSpanningTreeBridge {
  readonly priority: number
  /** MAC-shaped; zeroed by capture redaction in both files (the shape, not the value, is pinned). */
  readonly macAddress: string
  readonly systemIdExtension: number
  readonly forwardDelay: number
  readonly helloTime: number
  readonly maxAge: number
}

/**
 * One port row of a `show spanning-tree` instance. The key set is the intersection of the two
 * captures' rows (hw `Port-Channel10`, cEOS `Ethernet1`) — identical nine keys, so all are required.
 * Value sets stay the device's: `state`/`role`/`linkType`/`boundaryType` are open strings.
 */
export interface ShowSpanningTreePortRow {
  readonly priority: number
  readonly linkType: string
  /** Captured `"forwarding"`; `blocking`/`learning`/`listening`/`disabled` are device answers this floor does not enumerate. */
  readonly state: string
  readonly cost: number
  /** Captured `"designated"`; `root`/`alternate`/`backup` are device answers. */
  readonly role: string
  readonly inconsistentFeatures: {
    readonly loopGuard: boolean
    readonly rootGuard: boolean
    readonly mstPvstBorder: boolean
    readonly bridgeAssurance: boolean
  }
  readonly portNumber: number
  readonly isEdgePort: boolean
  readonly boundaryType: string
}

/**
 * One spanning-tree instance. `bridge`/`interfaces`/`protocol` are in both captures; `rootBridge`
 * and `rootPort` were seen ONLY in the 7050TX hardware capture, so they are optional and no screen
 * may treat their absence as "not root" — the cEOS answer simply does not carry them.
 * `protocol` is the device's own spelling: captured `"mstp"` on both; the 2026-11-19 blast run
 * (docs/evidence/stp-mode-change.ceos.json) proved a committed `spanning-tree mode rapid-pvst`
 * answers `"rapidPvst"` (camelCase) and swaps the instance keys from `MST0` to per-VLAN `VL<n>`.
 */
export interface ShowSpanningTreeInstance {
  readonly bridge: ShowSpanningTreeBridge
  readonly interfaces: Readonly<Record<string, ShowSpanningTreePortRow>>
  readonly protocol: string
  /** Hardware-capture-only block; same shape as {@link ShowSpanningTreeBridge}. */
  readonly rootBridge?: ShowSpanningTreeBridge
  /** Hardware-capture-only; the interface name and cost of this instance's root port. */
  readonly rootPort?: {
    readonly portNumber: number
    readonly interface: string
    readonly cost: { readonly internalCost: number; readonly externalCost: number }
  }
}

/**
 * `show spanning-tree` — positive JSON captures on BOTH targets (see {@link ShowSpanningTreeInstance}).
 * The instance KEY set is the device's: `MST0` in both committed captures, per-VLAN `VL<n>` after a
 * rapid-pvst mode change (blast evidence above), so no screen may key on a literal.
 */
export interface ShowSpanningTreeReply {
  readonly spanningTreeInstances: Readonly<Record<string, ShowSpanningTreeInstance>>
}

/**
 * One OSPF instance inside `show ip ospf`'s per-VRF `instList`. The JSON shape is captured on
 * **cEOS-lab 4.28.14M only** (`…/live/ceos-4.28.14M/show-ip-ospf.json`); the 7050TX hardware sweep
 * captured this command in **text form with empty output**
 * (`…/show-ip-ospf--hw-inventory.json`), so per DR-043 the container shape does not establish the
 * switch's JSON field set — every instance key is optional and the screen renders "the answer
 * carried no …" rather than guessing. The keys below are exactly what the one capture's instance
 * carries that a status screen reads.
 */
export interface ShowIpOspfInstance {
  readonly instanceId?: number
  readonly vrf?: string
  readonly routerId?: string
  readonly shutDown?: boolean
  readonly numAreas?: number
  readonly numBackboneNeighbors?: number
}

/**
 * `show ip ospf` — modelled from the single cEOS-lab JSON capture; the hardware capture is a text
 * empty output (a different format, not a JSON negative). Unmodelled here means "no JSON capture on
 * this target", never "the switch refuses" — the text capture proves the command RUNS on the switch.
 */
export interface ShowIpOspfReply {
  readonly vrfs: Readonly<Record<string, { readonly instList?: Readonly<Record<string, ShowIpOspfInstance>> }>>
}

/**
 * `show ip ospf neighbor` — modelled from the single cEOS-lab JSON capture
 * (`…/live/ceos-4.28.14M/show-ip-ospf-neighbor.json`: `vrfs.default.instList['1'].ospfNeighborEntries: []`
 * — the lab box had no adjacency at capture time). The hardware capture is text-form empty output,
 * same standing as {@link ShowIpOspfReply}. The NEIGHBOR ENTRY shape is carried by no capture (both
 * are empty arrays), so entries stay `unknown` — the two-node blast evidence
 * (`docs/evidence/ospf-two-node.ceos.json`) records an entry shape from a live adjacency, but that is
 * review evidence, not a committed fixture, so no screen reads into these elements.
 */
export interface ShowIpOspfNeighborReply {
  readonly vrfs: Readonly<Record<string, { readonly instList?: Readonly<Record<string, { readonly ospfNeighborEntries?: readonly unknown[] }>> }>>
}

/**
 * One clause of a route-map entry. Seen in both clauses (`10`, `20`) of the single populated capture
 * (cEOS-lab `…/live/ceos-4.28.14M/show-route-map.json`); the 7050TX hardware capture's `routeMaps`
 * is `{}` (no route-maps configured on the switch), so no hardware clause proves this shape —
 * DR-043 floor, every key optional at the clause level.
 */
export interface ShowRouteMapClause {
  readonly filterType?: string
  readonly matchRules?: Readonly<Record<string, unknown>>
  readonly setRules?: Readonly<Record<string, unknown>>
  readonly subRouteMap?: { readonly name?: string; readonly invert?: boolean }
  readonly description?: readonly unknown[]
}

/**
 * `show route-map` — positive JSON captures on BOTH targets: the hardware capture answers
 * `routeMaps: {}` (command runs, none configured) and the cEOS capture carries one populated map.
 * Clause contents are cEOS-only (see {@link ShowRouteMapClause}).
 */
export interface ShowRouteMapReply {
  readonly routeMaps: Readonly<Record<string, { readonly entries?: Readonly<Record<string, ShowRouteMapClause>> }>>
}

/**
 * `show vrrp` — positive JSON captures on BOTH targets, and BOTH answer `virtualRouters: []`
 * (hardware `…/show-vrrp--hw-inventory.json`; cEOS `…/live/ceos-4.28.14M/show-vrrp.json`). The
 * command is proven to answer; the ELEMENT shape is carried by no capture, so elements stay
 * `unknown` and the VRRP screen's configured-state columns come from the typed
 * `node.vrrp.getAll()` config reader instead.
 */
export interface ShowVrrpReply {
  readonly virtualRouters: readonly unknown[]
}

/**
 * `show ntp status` — one captured reply, with status kept as the device's raw string.
 * The supplied capture answers `"unsynchronised"`; no status vocabulary is invented here.
 */
export interface ShowNtpStatusReply {
  readonly status: string
}

/** One peer from `show ntp associations`. Numeric fields and peer identity are from the supplied capture. */
export interface ShowNtpPeerAssociation {
  readonly delay: number
  readonly jitter: number
  readonly lastReceived: number
  readonly peerType: string
  readonly reachabilityHistory: readonly boolean[]
  readonly condition: string
  readonly offset: number
  readonly peerIpAddr: string
  readonly pollInterval: number
  readonly refid: string
  readonly stratumLevel: number
}

/** `show ntp associations` — peers keyed by hostname or address. */
export interface ShowNtpAssociationsReply {
  readonly peers: Readonly<Record<string, ShowNtpPeerAssociation>>
}

declare module '@devhax-heavy-industries/arista-eapi' {
  interface ShowContracts {
    version: ShowVersionReply
    'interfaces status': ShowInterfacesStatusReply
    vlan: ShowVlanReply
    mlag: ShowMlagReply
    // S1 (#71): the in-band/management-path read. Positive captures on BOTH targets, so this is a
    // modelled command, not a `lag`-style recorded refusal.
    'management api http-commands': ShowManagementApiHttpCommandsReply
    // S5 (#75): the LAG status read — positive on both targets (hw sweep + cEOS CLI capture), same
    // evidence standing as the line above. `lag`/`lag resources` stay unmodelled recorded refusals.
    'port-channel dense': ShowPortChannelDenseReply
    // S6 (#76): the corrected record — issue #76 claimed the JSON form was "never captured", but the
    // repo already carries positive JSON captures on BOTH targets (the hw inventory recording and the
    // cEOS live capture), which is why this key is modelled and the screen can render a captured
    // device-status column. The correction is stated on issue #76 itself.
    'ip interface brief': ShowIpInterfaceBriefReply
    // S16 (#90): the VRF operational read behind the VRF manager's device columns. Positive JSON
    // captures on BOTH targets (hw inventory recording + cEOS live capture), same evidence standing
    // as the line above; both entries are the `default` VRF — see the contract's capture note.
    vrf: ShowVrfReply
    // B3 (#88) step 1: the operational STP read the S15 screen's summary panel was permanently
    // muted on. Positive JSON captures on BOTH targets since the configured-shape cEOS capture
    // (2026-11-19 refresh, MST0/mstp/priority 4096) and the hw inventory (MST0/mstp/32768); the
    // mode-change blast (docs/evidence/stp-mode-change.ceos.json) proved the rapidPvst spelling.
    'spanning-tree': ShowSpanningTreeReply
    // B2 (#87): the routing status reads. `ip ospf`/`ip ospf neighbor` are modelled from the cEOS
    // JSON capture ONLY (the hw sweep captured text-form empty output — the command runs on the
    // switch, its JSON field set is not established there, DR-043). `route-map` and `vrrp` are
    // positive on BOTH targets (hw answers empty containers). `bgp summary`/`bgp neighbors` stay
    // UNMODELLED: the double negative stands (hw `% Not supported` code 1000, cEOS `errors[]` —
    // docs/BLOCKED-ISSUES-AUDIT.md), same standing as `lag` above.
    'ip ospf': ShowIpOspfReply
    'ip ospf neighbor': ShowIpOspfNeighborReply
    'route-map': ShowRouteMapReply
    vrrp: ShowVrrpReply
    'ntp status': ShowNtpStatusReply
    'ntp associations': ShowNtpAssociationsReply
  }
}
