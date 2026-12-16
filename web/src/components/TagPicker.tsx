import type { Tag } from '../types'
import { Segmented } from './ui'

export function TagPicker({ value, onChange }: { value: Tag; onChange: (t: Tag) => void }) {
  return (
    <Segmented<Tag>
      label="Tag"
      value={value}
      onChange={onChange}
      options={[
        { value: 'buy', label: 'Buy', className: 'bg-[#003d0a] text-gain' },
        { value: 'hold', label: 'Hold', className: 'bg-[#0d2a3a] text-[#4fc3f7]' },
        { value: 'sell', label: 'Sell', className: 'bg-loss-bg text-loss' },
      ]}
    />
  )
}
