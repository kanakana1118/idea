import { useState } from 'react'

type Props = {
  loading: boolean
  onSubmit: (word: string) => void
}

export function SearchBar({ loading, onSubmit }: Props) {
  const [value, setValue] = useState('')
  const submit = () => {
    if (value.trim()) onSubmit(value.trim())
  }
  return (
    <div>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          // 日本語の変換を確定する Enter では広げない
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit()
        }}
        placeholder="言葉を入れる"
        maxLength={50}
      />{' '}
      <button onClick={submit} disabled={loading || !value.trim()}>
        広げる
      </button>
    </div>
  )
}
