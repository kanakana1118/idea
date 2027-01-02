import { useState } from 'react'
import { CloseIcon } from '../icons'
import {
  ALPHA_KEYS,
  COLOR_LABELS,
  STAGES,
  STAGE_COLOR_KEYS,
  STAGE_LABELS,
  TUNING_FIELDS,
  getPath,
  hexAlpha,
  hexRgb,
  joinHex,
  setPath,
  type ColorKey,
  type Field,
  type Group,
  type Stage,
  type Tuning,
} from '../tuning'

type Props = {
  tuning: Tuning
  stage: Stage // 今の画面モード（色の切り替えの、はじめの選択）
  dirty: boolean // 書き込んでいない変更があるか
  canRebuild: boolean // 網の画面で、作業中か
  busy: boolean
  onChange: (next: Tuning) => void
  onReset: () => void
  onSave: () => void
  onRebuild: () => void
  onClose: () => void
}

const GROUPS: { name: Group; note: string }[] = [
  { name: '進む矢印', note: 'その場で効く' },
  { name: '網', note: '次の生成・作り直しで効く' },
  { name: '線', note: 'その場で効く' },
  { name: '文字とカメラ', note: 'その場で効く' },
  { name: '削る', note: 'その場で効く' },
  { name: '属性の色', note: 'その場で効く' },
  { name: 'エフェクト', note: 'その場で効く' },
  { name: 'ワイヤー', note: 'その場で効く' },
  { name: '小瓶', note: 'その場で効く' },
  { name: '棚', note: 'その場で効く' },
  { name: '網と星座の見た目', note: 'その場で効く' },
  { name: '一人称', note: 'その場で効く（見下ろす角度・距離・先は、今のカメラにも当てる）' },
]

/** デバッグ画面（右側。Ctrl+Alt+Shift+D で開閉）。数と色を変えて、「コードに書き込む」で tuning.json に残す */
export function DebugPanel({ tuning, stage, dirty, canRebuild, busy, onChange, onReset, onSave, onRebuild, onClose }: Props) {
  const [colorStage, setColorStage] = useState<Stage>(stage)

  const row = (f: Field) => {
    const value = getPath(tuning, f.path)
    const id = `debug-${f.path.join('-')}`
    if (f.kind === 'choice') {
      return (
        <div key={id} className="debug-row debug-choice-row" role="group" aria-label={f.label}>
          <span>{f.label}</span>
          <md-chip-set className="debug-choice">
            {f.options.map(([key, label]) => (
              <md-filter-chip key={key} label={label} selected={value === key} onClick={() => onChange(setPath(tuning, f.path, key))} />
            ))}
          </md-chip-set>
        </div>
      )
    }
    return (
      <div key={id} className="debug-row">
        <span>{f.label}</span>
        <md-slider
          id={id}
          min={f.min}
          max={f.max}
          step={f.step}
          value={value as number}
          labeled
          aria-label={f.label}
          oninput={(e) => onChange(setPath(tuning, f.path, (e.currentTarget as unknown as { value: number }).value))}
        />
        <output>{value as number}</output>
      </div>
    )
  }

  const stageColors = tuning.colors.stages[colorStage]
  const setStageColor = (key: ColorKey, hex: string) =>
    onChange(setPath(tuning, ['colors', 'stages', colorStage, key], hex))

  const swatch = (label: string, hex: string, onHex: (hex: string) => void, alpha: boolean, id: string) => (
    <div key={id} className="debug-row debug-color">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="color" value={hexRgb(hex)} onChange={(e) => onHex(joinHex(e.target.value, hexAlpha(hex)))} />
      {alpha ? (
        <md-slider
          min={0}
          max={1}
          step={0.01}
          value={hexAlpha(hex)}
          aria-label={`${label}の濃さ`}
          oninput={(e) => onHex(joinHex(hexRgb(hex), (e.currentTarget as unknown as { value: number }).value))}
        />
      ) : (
        <span />
      )}
      <output>{hex}</output>
    </div>
  )

  return (
    <aside className="debug-panel panel" role="dialog" aria-label="デバッグ画面">
      <header>
        <h2>デバッグ画面</h2>
        <md-icon-button onClick={onClose} aria-label="閉じる">
          <md-icon>
            <CloseIcon />
          </md-icon>
        </md-icon-button>
      </header>
      <div className="debug-body">
        {GROUPS.map((g) => (
          <section key={g.name}>
            <h3>
              {g.name}
              <small>（{g.note}）</small>
            </h3>
            {TUNING_FIELDS.filter((f) => f.group === g.name).map(row)}
            {g.name === '網' && (
              <md-outlined-button disabled={!canRebuild || busy} onClick={onRebuild}>
                この数で作り直す
              </md-outlined-button>
            )}
          </section>
        ))}
        <section>
          <h3>
            色<small>（その場で効く）</small>
          </h3>
          <md-tabs
            className="debug-stages"
            aria-label="画面モード"
            activeTabIndex={STAGES.indexOf(colorStage)}
            onchange={(e) => setColorStage(STAGES[(e.currentTarget as unknown as { activeTabIndex: number }).activeTabIndex] ?? colorStage)}
          >
            {STAGES.map((s) => (
              <md-secondary-tab key={s}>{STAGE_LABELS[s]}</md-secondary-tab>
            ))}
          </md-tabs>
          {STAGE_COLOR_KEYS[colorStage].map((key) =>
            swatch(COLOR_LABELS[key], stageColors[key] ?? '#000000', (hex) => setStageColor(key, hex), ALPHA_KEYS.includes(key), `debug-color-${colorStage}-${key}`),
          )}
          {swatch('黄', tuning.colors.yellow, (hex) => onChange(setPath(tuning, ['colors', 'yellow'], hex)), false, 'debug-color-yellow')}
          {swatch('赤', tuning.colors.red, (hex) => onChange(setPath(tuning, ['colors', 'red'], hex)), false, 'debug-color-red')}
          {swatch('白', tuning.colors.white, (hex) => onChange(setPath(tuning, ['colors', 'white'], hex)), false, 'debug-color-white')}
        </section>
      </div>
      <footer>
        {dirty && <p className="debug-dirty">書き込んでいない変更があります</p>}
        <div className="actions">
          <md-outlined-button onClick={onReset} disabled={!dirty}>
            ファイルの値に戻す
          </md-outlined-button>
          <md-filled-button onClick={onSave}>コードに書き込む</md-filled-button>
        </div>
      </footer>
    </aside>
  )
}
