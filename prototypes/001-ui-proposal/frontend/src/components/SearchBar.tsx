import { useState } from 'react'

type Props = {
  big: boolean // まだ何も入れていないとき、真ん中に大きく出す
  onSubmit: (word: string) => void
}

export function SearchBar({ big, onSubmit }: Props) {
  const [value, setValue] = useState('')
  const submit = () => {
    const word = value.trim()
    if (!word) return
    onSubmit(word)
    setValue('')
  }
  return (
    <div className={big ? 'search big' : 'search'}>
      {big && <p className="hint">言葉をひとつ入れてください</p>}
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          // 日本語の変換を確定する Enter では飛ばない
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit()
        }}
        placeholder="言葉を入れる…"
        aria-label="言葉を入れる"
        maxLength={50}
        autoFocus={big}
      />
    </div>
  )
}
