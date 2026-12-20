import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const TUNING_FILE = path.resolve(import.meta.dirname, 'src/tuning.json')
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i
const CHOICES = new Set(['minmax', 'rank', 'step', 'free', 'all', 'always', 'grow', 'facet', 'flat', 'tag', 'symbol', 'classic', 'lumen']) // 方式の値（tuning.ts の TUNING_FIELDS の選び方）
const MAX_BODY = 100_000 // 受け取る JSON の大きさの上限（バイト）
const OWN_WRITE_MS = 2000 // 自分で書いたファイルの変更を、読み直しの対象から外す時間

/** next が、current と同じ形（同じ名前・同じ型・同じ配列の長さ）で、値が正しいか。違うときは理由を返す（正しければ null） */
function checkShape(current: unknown, next: unknown, where: string): string | null {
  if (typeof current === 'number') {
    return typeof next === 'number' && Number.isFinite(next) ? null : `${where} は数にしてください`
  }
  if (typeof current === 'string') {
    if (typeof next !== 'string') return `${where} は文字にしてください`
    if (where.startsWith('colors.')) return HEX.test(next) ? null : `${where} は #rrggbb か #rrggbbaa にしてください`
    return CHOICES.has(next) ? null : `${where} の値が正しくありません`
  }
  if (Array.isArray(current)) {
    if (!Array.isArray(next) || next.length !== current.length) return `${where} は ${current.length} 個の並びにしてください`
    for (let i = 0; i < current.length; i++) {
      const bad = checkShape(current[i], next[i], `${where}[${i}]`)
      if (bad) return bad
    }
    return null
  }
  if (typeof current === 'object' && current !== null) {
    if (typeof next !== 'object' || next === null || Array.isArray(next)) return `${where} は入れ物にしてください`
    const a = Object.keys(current).sort().join(',')
    const b = Object.keys(next).sort().join(',')
    if (a !== b) return `${where} の名前がそろっていません`
    for (const key of Object.keys(current)) {
      const bad = checkShape(
        (current as Record<string, unknown>)[key],
        (next as Record<string, unknown>)[key],
        where ? `${where}.${key}` : key,
      )
      if (bad) return bad
    }
    return null
  }
  return `${where} の型が正しくありません`
}

/** 2文字の字下げ。数だけの並びは1行にする */
function formatJson(value: unknown): string {
  const text = JSON.stringify(value, null, 2).replace(/\[\n\s*([-\d.,\s]+?)\n\s*\]/g, (_, inner: string) =>
    `[${inner.replace(/\s*\n\s*/g, ' ')}]`,
  )
  return `${text}\n`
}

/**
 * 開発用のサーバーだけで動く。デバッグ画面の「コードに書き込む」（POST /__tuning）を受けて、src/tuning.json を書き換える。
 * 今の tuning.json と同じ形のときだけ書く。自分で書いた直後は、ページを読み直さない（画面の値がそのまま正しいため）
 */
function tuningWriter(): Plugin {
  let wroteAt = 0
  return {
    name: 'tuning-writer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__tuning', (req, res) => {
        const reply = (status: number, body: object) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return reply(405, { error: 'POST だけです' })
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          return reply(400, { error: 'JSON で送ってください' })
        }
        const chunks: Buffer[] = []
        let size = 0
        let tooBig = false
        req.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BODY) tooBig = true
          else chunks.push(chunk)
        })
        req.on('end', () => {
          if (tooBig) return reply(400, { error: '大きすぎます' })
          try {
            const next: unknown = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
            const current: unknown = JSON.parse(fs.readFileSync(TUNING_FILE, 'utf-8'))
            const bad = checkShape(current, next, '')
            if (bad) return reply(400, { error: bad })
            const text = formatJson(next)
            if (text !== fs.readFileSync(TUNING_FILE, 'utf-8')) {
              wroteAt = Date.now()
              fs.writeFileSync(TUNING_FILE, text, 'utf-8')
            }
            reply(200, { ok: true })
          } catch (e) {
            reply(400, { error: e instanceof Error ? e.message : String(e) })
          }
        })
      })
    },
    handleHotUpdate({ file, modules, server }) {
      if (path.resolve(file) === TUNING_FILE && Date.now() - wroteAt < OWN_WRITE_MS) {
        wroteAt = 0
        // 読み直さない（画面の値がそのまま正しい）。ただし、次に読み直したときに新しい値が出るよう、キャッシュは捨てる
        for (const mod of modules) server.moduleGraph.invalidateModule(mod)
        return []
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tuningWriter()],
  build: {
    license: true, // ビルドで dist/.vite/license.md に、中に入ったライブラリのライセンスを書き出す（frontend/NOTICE.md）
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
