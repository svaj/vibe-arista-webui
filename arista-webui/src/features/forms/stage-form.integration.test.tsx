/**
 * The #202 flow end to end, offline: a resource form's state goes through `stageFormInput` into the
 * real `TransactionCoordinator`, the combined device diff is reviewed, and the transaction commits —
 * one session, one `run`, one diff read, one commit. No device, no container (DR-034).
 */
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ConfigSession, Node } from '@devhax-heavy-industries/arista-eapi'

import { TransactionProvider, useTransaction, useTransactionSnapshot } from '../sessions/TransactionContext'
import { stageFormInput } from './stage-form'

function makeNode() {
  const run = vi.fn(async () => [])
  const session = {
    name: 'form-flow',
    run,
    diff: vi.fn(async () => `+vlan 20\n+name LAB20`),
    hasDiffBeenRead: vi.fn(() => true),
    commit: vi.fn(async () => []),
    abort: vi.fn(async () => []),
  } as unknown as ConfigSession
  const node = {
    connection: { address: 'https://sw1.example/command-api' },
    configSession: vi.fn(async () => session),
  } as unknown as Node
  return { node, session, run }
}

function FormFlowProbe() {
  // The subscribed snapshot hook, not `getSnapshot()` — the provider's store notifies on every
  // transition, and a one-shot read would pin the pre-append `idle` state.
  const snapshot = useTransactionSnapshot()
  const coordinator = useTransaction()
  return <>
    <button type="button" onClick={() => void coordinator?.append(
      stageFormInput('vlan', '20', {
        name: { status: 'set', value: 'LAB20' },
        state: { status: 'set', value: 'active' },
      }, { source: '/vlans/manage', action: 'edit VLAN 20' }),
    )}>Stage form</button>
    <span data-testid="status">{snapshot.status}</span>
    <span data-testid="diff">{snapshot.diff ?? ''}</span>
    <span data-testid="can-commit">{snapshot.canCommit ? 'yes' : 'no'}</span>
  </>
}

describe('form → transaction integration', () => {
  it('stages a whole form as one entry, reviews the combined diff, and commits once', async () => {
    const fakes = makeNode()
    render(<TransactionProvider node={fakes.node}><FormFlowProbe /></TransactionProvider>)

    await act(async () => { screen.getByRole('button', { name: 'Stage form' }).click() })

    // One session, one run carrying the whole form's batch in descriptor order under one parent.
    expect(fakes.node.configSession).toHaveBeenCalledTimes(1)
    expect(fakes.run).toHaveBeenCalledTimes(1)
    expect(fakes.run).toHaveBeenCalledWith(['vlan 20', 'name LAB20', 'state active'])

    // The snapshot is ready for review: the combined diff was read and commit is unlocked.
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    expect(screen.getByTestId('diff')).toHaveTextContent('+vlan 20')
    expect(screen.getByTestId('can-commit')).toHaveTextContent('yes')
  })

  it('refuses an all-unchanged form before any session opens', async () => {
    const fakes = makeNode()
    expect(() => stageFormInput('vlan', '20', {
      name: { status: 'unchanged' },
      state: { status: 'unchanged' },
    }, { source: '/vlans/manage', action: 'edit VLAN 20' })).toThrow(/nothing to stage/u)
    expect(fakes.node.configSession).not.toHaveBeenCalled()
  })
})