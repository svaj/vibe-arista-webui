/**
 * `useTransactionUnloadGuard` (#202) — the navigation guard for a staged-but-uncommitted
 * transaction.
 *
 * What it guards and what it deliberately does NOT:
 *
 * - In-app hash navigation is NOT guarded. The transaction coordinator is app-wide and one live
 *   config session survives navigation by design (docs/SPEC-transaction-staging.md, assumption 2);
 *   the shell's staged-count indicator is the in-app signal. Blocking route changes would fight the
 *   product contract.
 * - Leaving the page (reload, close, navigating to another origin) IS guarded. The coordinator is
 *   in-memory only (assumption 3): a reload loses the session handle, and the pending device
 *   session becomes an orphan the journal/recovery flow has to clean up. The browser's own
 *   `beforeunload` prompt is the honest warning — the app cannot suppress it, only ask for it.
 *
 * The listener is registered only while a transaction has staged entries, so an idle app never
 * prompts. jsdom does not implement the cancelable-prompt semantics, so the tests pin the
 * registration contract (listener attached/detached with the entry count), not the browser dialog.
 */
import { useEffect } from 'react'

import { useTransactionSnapshot } from '../sessions/TransactionContext'

const UNLOAD_WARNING = 'A configuration transaction is staged but not committed. Leaving this page loses the browser-side session handle; the pending device session will need recovery.'

/** Attach the browser's unload prompt while the shared transaction has staged entries. */
export function useTransactionUnloadGuard(): void {
  const snapshot = useTransactionSnapshot()
  const staged = snapshot.entries.length > 0

  useEffect(() => {
    if (!staged) return
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
      // The legacy contract: a non-empty returnValue asks the browser for its confirmation dialog.
      event.returnValue = UNLOAD_WARNING
    }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn) }
  }, [staged])
}