/**
 * `useTransactionUnloadGuard` (#202) — the registration contract: the browser's `beforeunload`
 * prompt is attached only while the shared transaction has staged entries, and detached when the
 * last entry leaves (commit or abort). jsdom does not implement the cancelable-prompt dialog, so
 * the tests pin the listener lifecycle through the real provider, not the browser's dialog.
 */
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Node } from '@devhax-heavy-industries/arista-eapi'

import { TransactionProvider, useTransaction } from '../sessions/TransactionContext'
import { useTransactionUnloadGuard } from './use-transaction-unload-guard'

function Probe() {
  const coordinator = useTransaction()
  useTransactionUnloadGuard()
  return <button type="button" onClick={() => void coordinator?.append({
    source: 'test',
    action: 'stage one',
    commands: ['vlan 20'],
    display: ['vlan 20'],
    risks: [],
  })}>Stage</button>
}

function makeNode() {
  const session = {
    name: 'guard-test',
    run: vi.fn(async () => []),
    diff: vi.fn(async () => '+vlan 20'),
    hasDiffBeenRead: vi.fn(() => true),
    commit: vi.fn(async () => []),
    abort: vi.fn(async () => []),
  }
  const node = {
    connection: { address: 'https://sw1.example/command-api' },
    configSession: vi.fn(async () => session),
  } as unknown as Node
  return { node, session }
}

describe('useTransactionUnloadGuard', () => {
  it('attaches no beforeunload listener while the transaction is idle', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const { node } = makeNode()
    render(<TransactionProvider node={node}><Probe /></TransactionProvider>)
    expect(add.mock.calls.filter(([event]) => event === 'beforeunload')).toHaveLength(0)
    add.mockRestore()
  })

  it('attaches the listener once an entry is staged', async () => {
    const add = vi.spyOn(window, 'addEventListener')
    const { node } = makeNode()
    render(<TransactionProvider node={node}><Probe /></TransactionProvider>)

    await act(async () => { screen.getByRole('button', { name: 'Stage' }).click() })
    expect(add.mock.calls.filter(([event]) => event === 'beforeunload')).toHaveLength(1)
    add.mockRestore()
  })

  it('detaches the listener when the guarded component unmounts with entries still staged', async () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { node } = makeNode()
    const view = render(<TransactionProvider node={node}><Probe /></TransactionProvider>)

    await act(async () => { screen.getByRole('button', { name: 'Stage' }).click() })
    view.unmount()
    expect(remove.mock.calls.filter(([event]) => event === 'beforeunload')).toHaveLength(1)
    remove.mockRestore()
  })
})