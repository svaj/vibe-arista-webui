import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { EntityEditor, EntitySummary } from './EntityEditor'

describe('EntityEditor', () => {
  it('names the selected entity and keeps its current state separate from the editor', () => {
    render(
      <EntityEditor
        eyebrow="ROUTED INTERFACE"
        title="Edit interface"
        index="FORM"
        selector={<label>Interface<select aria-label="Interface"><option>Ethernet1</option></select></label>}
        summary={<EntitySummary
          eyebrow="SELECTED INTERFACE"
          title="Ethernet1"
          items={[
            { label: 'Address', value: '10.0.0.1/24' },
            { label: 'State', value: 'configured' },
          ]}
          note="Current values come from running-config."
        />}
      >
        <form aria-label="Interface changes"><label>New address<input aria-label="New address" /></label></form>
      </EntityEditor>,
    )

    const editor = screen.getByRole('region', { name: 'Edit interface' })
    expect(within(editor).getByRole('combobox', { name: 'Interface' })).toBeInTheDocument()
    expect(within(editor).getByRole('complementary', { name: 'Ethernet1 current state' })).toHaveTextContent('10.0.0.1/24')
    expect(within(editor).getByRole('form', { name: 'Interface changes' })).toBeInTheDocument()
  })
})
