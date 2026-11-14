import { useMemo, useState } from 'react'
import { CENTER_FONT, cameraTransform, type Point } from '../layout'
import type { Size, useIdea } from '../useIdea'
import { Word } from './Word'

type Idea = ReturnType<typeof useIdea>
type Drag = { key: string; dx: number; dy: number }

type Props = { idea: Idea; size: Size }

/** 「場」。世界の座標で、線（svg）と言葉（button）を置き、カメラ用の div の transform で動かす */
export function Field({ idea, size }: Props) {
  const { camera, center, placed, leaving, stale, loading, trail, blend, blendShown } = idea
  const [drag, setDrag] = useState<Drag | null>(null)

  const offsetOf = (key: string) => (drag && drag.key === key ? drag : null)

  // 掛け合わせの相手を探すための、言葉の場所
  const positions = useMemo(() => {
    const map = new Map<string, Point>()
    for (const p of placed) map.set(p.text, p)
    if (center) map.set(center.word, center)
    return map
  }, [placed, center])

  /** ドラッグして離した: ストックの上ならストックへ。別の言葉の上なら掛け合わせ。どちらでもなければ戻る */
  const finish = (text: string, origin: Point, clientX: number, clientY: number) => {
    setDrag(null)
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      if (!(el instanceof HTMLElement)) continue
      if (el.dataset.drop === 'stock') {
        void idea.addToStock(text)
        return
      }
      const target = el.dataset.drop === 'word' ? el.dataset.word : undefined
      const at = target ? positions.get(target) : undefined
      if (target && target !== text && at) {
        void idea.blendWords(text, target, origin, at)
        return
      }
    }
  }

  const dragProps = (key: string, text: string, origin: Point) => ({
    offset: offsetOf(key),
    onDragMove: (dx: number, dy: number) => setDrag({ key, dx, dy }),
    onDragEnd: (x: number, y: number) => finish(text, origin, x, y),
    onDragCancel: () => setDrag(null),
  })

  const trailWords = Object.entries(trail.points).filter(([w]) => w !== center?.word)

  return (
    <div className="field">
      <div className="camera" style={{ transform: cameraTransform(camera, size) }}>
        <svg className="lines" width="1" height="1" aria-hidden="true">
          {trail.edges.map((e) => {
            const a = trail.points[e.from]
            const b = trail.points[e.to]
            if (!a || !b) return null
            return (
              <line
                key={`${e.from}>${e.to}:${e.kind}`}
                className={`edge ${e.kind}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
              />
            )
          })}
          {leaving
            .filter((p) => p.kind === 'link')
            .map((p) => (
              <line
                key={p.key}
                className="link-line leave"
                x1={p.origin.x}
                y1={p.origin.y}
                x2={p.x}
                y2={p.y}
              />
            ))}
          {placed
            .filter((p) => p.kind === 'link')
            .map((p) => {
              const o = offsetOf(p.key)
              return (
                <line
                  key={p.key}
                  className="link-line enter"
                  x1={p.origin.x}
                  y1={p.origin.y}
                  x2={p.x + (o?.dx ?? 0)}
                  y2={p.y + (o?.dy ?? 0)}
                />
              )
            })}
        </svg>

        {trailWords.map(([word, pos]) => (
          <Word
            key={`trail:${word}`}
            text={word}
            x={pos.x}
            y={pos.y}
            font={12}
            tone="trail"
            scale={camera.scale}
            onWalk={() => void idea.walkBack(word)}
          />
        ))}

        {leaving.map((p) => (
          <Word
            key={p.key}
            text={p.text}
            x={p.x}
            y={p.y}
            font={p.font}
            tone={p.kind}
            scale={camera.scale}
            animation="leave"
            inert
          />
        ))}

        {placed.map((p) => (
          <Word
            key={p.key}
            text={p.text}
            x={p.x}
            y={p.y}
            font={p.font}
            tone={p.kind}
            scale={camera.scale}
            animation="enter"
            inert={stale}
            stocked={idea.stocked.has(p.text)}
            onWalk={() => void idea.walkTo(p.text, p)}
            onStock={() => void idea.addToStock(p.text)}
            {...dragProps(p.key, p.text, p)}
          />
        ))}

        {center && (
          <Word
            key={`center:${center.word}`}
            text={center.word}
            x={center.x}
            y={center.y}
            font={CENTER_FONT}
            tone="center"
            scale={camera.scale}
            animation="enter"
            pulsing={loading}
            stocked={idea.stocked.has(center.word)}
            onStock={() => void idea.addToStock(center.word)}
            {...dragProps('center', center.word, center)}
          />
        )}

        {blend && (
          <>
            <span
              className="blend-label"
              style={{ transform: `translate(${blend.mid.x}px, ${blend.mid.y}px) translate(-50%, -50%)` }}
            >
              {blend.a} × {blend.b}
            </span>
            {blendShown.map((p) => (
              <Word
                key={`blend:${blend.a}:${blend.b}:${p.text}`}
                text={p.text}
                x={p.x}
                y={p.y}
                font={15}
                tone="blend"
                scale={camera.scale}
                animation="enter"
                stocked={idea.stocked.has(p.text)}
                onWalk={() => void idea.walkTo(p.text, p, 'blend')}
                onStock={() => void idea.addToStock(p.text)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  )
}
