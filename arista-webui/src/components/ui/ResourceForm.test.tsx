/**
 * #203: the generic resource-form renderer, offline (DR-034 — no device, no proxy). The pins are the
 * contract with the client's descriptor layer and the #202 staging bridge:
 *
 * - every `valueType` renders its own control (text, number, enum dropdown, boolean checkbox)
 * - the four-state model transitions: unchanged → set → unset/default → unchanged, with the empty
 *   input meaning `unchanged` (DR-037: never an empty `set` value)
 * - the descriptor's own `validate` hook refuses as the value is typed, with the client's message,
 *   and the submit button stays disabled while any field carries a refusal
 * - a refused id disables every control and says why — the id is the container's decision, not the
 *   form's, so the form never lets the operator retype it
 * - `seed` starts a field `set` from the container's device read
 * - submit hands the whole form state to the container and never composes command text itself
 */
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FormState } from '@devhax-heavy-industries/arista-eapi'

import { ResourceForm } from './ResourceForm'

/** The VLAN descriptor's two fields: `name` (string) and `state` (enum active/suspend). */
function renderVlanForm(overrides: Partial<Parameters<typeof ResourceForm>[0]> = {}) {
  const onSubmit = vi.fn()
  render(<ResourceForm kind="vlan" id="20" onSubmit={onSubmit} label="Edit VLAN 20" {...overrides} />)
  return { onSubmit }
}

const fieldBlock = (name: string): HTMLElement => screen.getByLabelText(name, { selector: 'input, select' }).closest('.resource-form-field') as HTMLElement
const block = (name: string): ReturnType<typeof within> => within(fieldBlock(name))

describe('ResourceForm — field renderers by valueType', () => {
  it('renders the VLAN descriptor: a text input for name and an enum dropdown for state', () => {
    renderVlanForm()

    expect(screen.getByLabelText('name', { selector: 'input' })).toHaveAttribute('type', 'text')
    const state = screen.getByLabelText('state', { selector: 'select' })
    expect(within(state as HTMLElement).getByRole('option', { name: 'active' })).toBeInTheDocument()
    expect(within(state as HTMLElement).getByRole('option', { name: 'suspend' })).toBeInTheDocument()
  })

  it('renders a number field with numeric input mode (the switchport form’s accessVlan)', () => {
    render(<ResourceForm kind="switchport" id="Ethernet1" onSubmit={vi.fn()} />)
    expect(screen.getByLabelText('accessVlan')).toHaveAttribute('inputmode', 'numeric')
  })

  it('renders a boolean field as a checkbox (the interface form’s shutdown)', () => {
    render(<ResourceForm kind="interface" id="Ethernet1" onSubmit={vi.fn()} />)
    expect(screen.getByLabelText('shutdown')).toHaveAttribute('type', 'checkbox')
  })
})

describe('ResourceForm — the four-state model', () => {
  it('starts every field unchanged and says nothing will be staged', () => {
    renderVlanForm()
    expect(fieldBlock('name')).toHaveTextContent(/unchanged — nothing will be staged/u)
  })

  it('typing a value moves the field to set and the note names the value', async () => {
    renderVlanForm()
    await userEvent.type(screen.getByLabelText('name', { selector: 'input' }), 'LAB20')
    expect(fieldBlock('name')).toHaveTextContent(/set — .*LAB20.* will be staged/u)
  })

  it('clearing the input moves the field back to unchanged — never an empty set (DR-037)', async () => {
    renderVlanForm()
    const nameInput = screen.getByLabelText('name', { selector: 'input' })
    await userEvent.type(nameInput, 'LAB20')
    await userEvent.clear(nameInput)
    expect(fieldBlock('name')).toHaveTextContent(/unchanged/u)
  })

  it('the no-form and default-form buttons stage the explicit arms and lock the input', async () => {
    renderVlanForm()
    await userEvent.click(within(fieldBlock('name')).getByRole('button', { name: 'no form' }))
    expect(fieldBlock('name')).toHaveTextContent(/the .*no.* form will be staged/u)
    expect(screen.getByLabelText('name', { selector: 'input' })).toBeDisabled()

    await userEvent.click(within(fieldBlock('name')).getByRole('button', { name: 'default form' }))
    expect(fieldBlock('name')).toHaveTextContent(/the .*default.* form will be staged/u)

    await userEvent.click(within(fieldBlock('name')).getByRole('button', { name: 'leave unchanged' }))
    expect(fieldBlock('name')).toHaveTextContent(/unchanged/u)
    expect(screen.getByLabelText('name', { selector: 'input' })).toBeEnabled()
  })

  it('a seed from the container’s device read starts the field set', () => {
    renderVlanForm({ seed: { name: 'VOICE' } })
    expect(screen.getByLabelText('name', { selector: 'input' })).toHaveValue('VOICE')
    expect(fieldBlock('name')).toHaveTextContent(/set — .*VOICE.* will be staged/u)
  })

  it('current seeds stay unchanged while still showing the device value', async () => {
    const { onSubmit } = renderVlanForm({ seed: { name: 'VOICE' }, seedMode: 'current' })
    const name = screen.getByLabelText('name', { selector: 'input' })
    expect(name).toHaveValue('VOICE')
    expect(fieldBlock('name')).toHaveTextContent(/current value is .*VOICE.*nothing will be staged/u)

    await userEvent.click(screen.getByRole('button', { name: 'Add to transaction' }))
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: { status: 'unchanged' },
      state: { status: 'unchanged' },
    })
  })
})

describe('ResourceForm — validation is the descriptor’s own guard', () => {
  it('refuses a name with a control character as it is typed, with the client’s message', async () => {
    renderVlanForm()
    // A literal newline cannot reach a single-line input; the control character the guard refuses
    // is the DEL code point, which a text input does carry.
    await userEvent.type(screen.getByLabelText('name', { selector: 'input' }), 'LAB\u007f20')
    expect(block('name').getByText(/control character/u)).toBeInTheDocument()
    expect(screen.getByLabelText('name', { selector: 'input' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('the submit button stays shut while any field carries a refusal, and opens once clean', async () => {
    renderVlanForm()
    const submit = screen.getByRole('button', { name: 'Add to transaction' })
    expect(submit).toBeEnabled()
    await userEvent.type(screen.getByLabelText('name', { selector: 'input' }), 'LAB\u007f20')
    expect(submit).toBeDisabled()
    // Deleting the refused character (backspace over the whole value) clears the field back to
    // `unchanged`, which re-opens the submit button.
    await userEvent.click(screen.getByLabelText('name', { selector: 'input' }))
    await userEvent.keyboard('{Backspace>6}')
    expect(screen.getByLabelText('name', { selector: 'input' })).toHaveValue('')
    expect(submit).toBeEnabled()
  })

  it('a refused id disables every control and says why — the form never retypes its own id', () => {
    renderVlanForm({ id: '9999' })
    expect(screen.getByRole('alert')).toHaveTextContent(/refused by the client/u)
    expect(screen.getByLabelText('name', { selector: 'input' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add to transaction' })).toBeDisabled()
  })
})

describe('ResourceForm — submit hands the whole state to the container', () => {
  it('submits the form state and composes no command text itself', async () => {
    const { onSubmit } = renderVlanForm()
    await userEvent.type(screen.getByLabelText('name', { selector: 'input' }), 'LAB20')
    await userEvent.selectOptions(screen.getByLabelText('state', { selector: 'select' }), 'suspend')
    await userEvent.click(screen.getByRole('button', { name: 'Add to transaction' }))

    expect(onSubmit).toHaveBeenCalledOnce()
    const state = onSubmit.mock.calls[0][0] as FormState<string>
    expect(state).toEqual({
      name: { status: 'set', value: 'LAB20' },
      state: { status: 'set', value: 'suspend' },
    })
  })

  it('an all-unchanged form still submits — refusing the no-op batch is the bridge’s job (#202)', async () => {
    const { onSubmit } = renderVlanForm()
    await userEvent.click(screen.getByRole('button', { name: 'Add to transaction' }))
    expect(onSubmit).toHaveBeenCalledOnce()
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: { status: 'unchanged' },
      state: { status: 'unchanged' },
    })
  })

  it('the disabled gate holds the submit button and its label says why', () => {
    renderVlanForm({ disabled: true })
    expect(screen.getByRole('button', { name: 'Working…' })).toBeDisabled()
  })
})