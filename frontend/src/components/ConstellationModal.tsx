import { useEffect } from 'react'
import type { PickItem } from '../api'
import type { Rgb } from '../attrColor'
import type { Size } from '../layout'
import type { Tuning } from '../tuning'
import { CutView } from './CutView'

type Props = {
  picks: PickItem[]
  targets: PickItem[]
  cut: string[]
  starts: string[]
  size: Size
  tuning: Tuning
  colorsKey: string
  glows: ReadonlyMap<string, Rgb>
  favorites: ReadonlySet<string>
  onClose: () => void
}

/** 詳細ページの右下ミニ星座を拡大した中央ポップアップ（削る画面と同じ星座表示・ホバー） */
export function ConstellationModal({ picks, targets, cut, starts, size, tuning, colorsKey, glows, favorites, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const modalW = Math.min(820, Math.max(320, size.w - 80))
  const modalH = Math.min(620, Math.max(280, size.h - 100))
  const viewH = Math.max(200, modalH - 46)

  return (
    <div
      className="constellation-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className="constellation-modal panel"
        role="dialog"
        aria-modal="true"
        aria-label="星座"
        style={{ width: modalW, height: modalH }}
      >
        <header className="constellation-modal-head">
          <h2>星座</h2>
          <button type="button" className="icon" onClick={onClose} aria-label="閉じる">
            ×
          </button>
        </header>
        <div className="constellation-modal-body" style={{ width: modalW, height: viewH }}>
          <CutView
            picks={picks}
            targets={targets}
            cut={cut}
            starts={starts}
            size={{ w: modalW, h: viewH }}
            left={16}
            right={16}
            top={16}
            bottom={16}
            startFont={tuning.text.startFont}
            wordFont={tuning.text.wordFont}
            cutTuning={tuning.cut}
            minScale={tuning.camera.minScale}
            colorsKey={colorsKey}
            glows={glows}
            attrTuning={tuning.attr}
            favorites={favorites}
            className="cut-view modal-cut-view"
          />
        </div>
      </section>
    </div>
  )
}
