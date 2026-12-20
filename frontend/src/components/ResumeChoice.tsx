import type { Work } from '../api'

type Props = {
  work: Work
  busy: boolean
  onContinue: () => void
  onDiscard: () => void
}

/** 作りかけの網（一時ストック）があるときの、「続きから／初めから」 */
export function ResumeChoice({ work, busy, onContinue, onDiscard }: Props) {
  return (
    <section className="start resume">
      <h1>作りかけの網があります</h1>
      <p className="hint">
        始まりの言葉: {work.start_words.join('・')}（ピック {work.picks.length} 個）
      </p>
      <div className="actions">
        <md-filled-button disabled={busy} onClick={onContinue}>
          続きから
        </md-filled-button>
        <md-outlined-button disabled={busy} onClick={onDiscard}>
          初めから
        </md-outlined-button>
      </div>
    </section>
  )
}
