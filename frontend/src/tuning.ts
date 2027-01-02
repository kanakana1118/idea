// 調整できる数と色（デバッグ画面。010）。初期値は tuning.json の1か所。デバッグ画面の「コードに書き込む」が、その json を書き換える。
// 計算（cleanTuning・stageCss など）は純粋な関数。015 から先の段は、自分の数を tuning.json と TUNING_FIELDS に足す。
import tuningJson from './tuning.json'
import type { LabelMode, WidthMethod } from './layout'
import type { AttrTuning } from './attrColor'
import type { EffectTuning } from './effects'
import type { ShelfTuning } from './shelf'
import type { VialTuning } from './vial'
import type { WireTuning } from './wire'
import type { Stage } from './stage'

export type { Stage }
export const STAGES: Stage[] = ['prep', 'explore', 'refine', 'done']
export const STAGE_LABELS: Record<Stage, string> = { prep: '準備（黒）', explore: '探索（白）', refine: '純化（黄）', done: '完成（赤）' }

export const COLOR_KEYS = ['bg', 'panel', 'text', 'word', 'accent', 'accentBase', 'current', 'trail', 'fav', 'line', 'lineFaint', 'ok', 'bad'] as const
export type ColorKey = (typeof COLOR_KEYS)[number]
/** 画面モードごとの色。純化の accent は「黄と灰の混ぜ方」なので、accent の代わりに、混ぜる灰（accentBase）を持つ */
export type StageColors = Partial<Record<ColorKey, string>>

/** 網と星座の見た目（021）。shade＝面の明暗の差・tag＝お気に入りの印（013 の荷札か、Material Symbols の sell） */
export type LookTuning = { shade: number; tag: 'tag' | 'symbol' }

/** lumen（見た目のデザイン案。docs/ideas/20261210-ui-lumen.md）の数（tuning.json の lumen。範囲と意味は TUNING_FIELDS。0 にすると、その項目が消える） */
export type LumenTuning = {
  glow: number // 光の強さ（点・線のにじみ、現在地の光）
  falloff: number // 遠くの暗さ（現在地から遠い言葉・線を暗くする量）
  lantern: number // ランタンで、ほかを沈める量
  horizon: number // 一人称の地平線の光
  trail: number // カテゴリの演出の残像の数
  wipeMs: number // 形の窓の長さ（ms）
  enterMs: number // 削る画面で、星座がほどける長さ（ms）
  bottleGlow: number // 棚の瓶の灯り
  gloss: number // 瓶の照りの濃さ
  settle: number // 粒を積む（0＝今までの置き方・1＝瓶とフラスコの中に落として積む）
  fly: number // 準備の円の点が、フラスコへ飛ぶ（0＝口の上から落ちる・1＝円の点の位置から弧を描いて口へ集まり、落ちる）
  grid: number // 純化の経緯線の濃さ
}

/** 次へ進む矢印「>」（022）の数（tuning.json の next。範囲と意味は TUNING_FIELDS） */
export type NextTuning = {
  alpha: number // ふだんの濃さ
  blockedAlpha: number // 進めないときの濃さ
  size: number // ふだんの高さ（px。幅はその半分）
  stroke: number // ふだんの線の太さ（px）
  hoverScale: number // 合わせたときの倍率
  hoverStroke: number // 合わせたときの線の太さ（px）
  hitW: number // 押せる場所の幅（px）
  hitH: number // 押せる場所の高さ（px）
  edge: number // 右端からの距離（px）
}

/** 一人称視点（017）の数（tuning.json の first。範囲と意味は TUNING_FIELDS） */
export type FirstTuning = {
  fade: number // 地平線のフェード距離（世界の座標。ここで消える。半分から薄くなる）
  fov: number // 視野の角度（度。縦）
  dist: number // 見る点からカメラまでの距離
  pitch: number // 最初の見下ろす角度（度）
  lead: number // 見る点の、現在地からの先
  moveMs: number // 次の語へ進む時間（ms）
  switchMs: number // 視点の切り替えの時間（ms）
  fxSize: number // カテゴリの演出の形の大きさ（世界の座標）
  fxSpeed: number // 演出の速さ
  fxAlpha: number // 演出の濃さ
  fxGap: number // つながる語の演出の、最初の3つの段のあとの間（秒）
  entryMs: number // フラスコに入る演出の長さ（ms）
  fanPerChild: number // 一人称の枝の扇の、1語あたりの角度（度）
  fanHalf: number // 一人称の枝の扇の、片側の上限（度）
}

export type Tuning = {
  net: { branches: number; randomRates: number[]; nearScore: number }
  line: { length: number; widthMethod: WidthMethod; widthMin: number; widthMax: number }
  text: { labelMode: LabelMode; startFont: number; wordFont: number; uiSpacing: number; wordSpacing: number } // uiSpacing・wordSpacing は字間（em）
  camera: { minScale: number; maxScale: number }
  cut: { gap: number; maxScale: number; dotAlpha: number; hoverAlpha: number; boneAlpha: number }
  attr: AttrTuning
  effect: EffectTuning
  vial: VialTuning
  shelf: ShelfTuning
  look: LookTuning
  first: FirstTuning
  wire: WireTuning
  lumen: LumenTuning
  next: NextTuning
  colors: { yellow: string; red: string; white: string; stages: Record<Stage, StageColors> }
}

export const RANDOM_LEVELS = 5 // 意外さのつまみの段の数（バックエンドの RANDOM_RATES と同じ）

/** 色の名前（パネルに出す）と、濃さを変えられるか */
export const COLOR_LABELS: Record<ColorKey, string> = {
  bg: '背景',
  panel: 'パネル',
  text: '文字',
  word: '言葉',
  accent: '辿った言葉・線',
  accentBase: '辿った言葉・線（黄に混ぜる灰）',
  current: '現在地',
  trail: '補助の色（点など）',
  fav: 'お気に入りの荷札',
  line: '網の線',
  lineFaint: '薄い線',
  ok: 'OK',
  bad: 'エラー',
}
export const ALPHA_KEYS: ColorKey[] = ['line', 'lineFaint']
/** 画面モードごとに持つ色の名前（並び順どおりにパネルへ） */
export const STAGE_COLOR_KEYS: Record<Stage, ColorKey[]> = {
  prep: ['bg', 'panel', 'text', 'word', 'accent', 'current', 'trail', 'fav', 'line', 'lineFaint', 'ok', 'bad'],
  explore: ['bg', 'panel', 'text', 'word', 'accent', 'current', 'trail', 'fav', 'line', 'lineFaint', 'ok', 'bad'],
  refine: ['bg', 'panel', 'text', 'word', 'accentBase', 'current', 'trail', 'fav', 'line', 'lineFaint', 'ok', 'bad'],
  done: ['bg', 'panel', 'text', 'word', 'accent', 'current', 'trail', 'fav', 'line', 'lineFaint', 'ok', 'bad'],
}

// ---- 数の一覧（範囲・刻み・名前）。スライダーは、これから作る ----
export type Path = (string | number)[]
export type NumberField = { kind: 'number'; group: Group; path: Path; label: string; min: number; max: number; step: number; now: boolean }
export type ChoiceField = { kind: 'choice'; group: Group; path: Path; label: string; options: [string, string][]; now: boolean }
export type Field = NumberField | ChoiceField
/** now は「その場で効く」（false は、次の生成・作り直しで効く） */
export type Group = '網' | '線' | '文字とカメラ' | '削る' | '属性の色' | 'エフェクト' | '小瓶' | '棚' | '網と星座の見た目' | '一人称' | '進む矢印' | 'ワイヤー'

const num = (group: Group, path: Path, label: string, min: number, max: number, step: number, now = true): NumberField => ({
  kind: 'number', group, path, label, min, max, step, now,
})

export const TUNING_FIELDS: Field[] = [
  num('進む矢印', ['next', 'alpha'], 'ふだんの濃さ', 0, 1, 0.05),
  num('進む矢印', ['next', 'blockedAlpha'], '進めないときの濃さ', 0, 1, 0.01),
  num('進む矢印', ['next', 'size'], 'ふだんの高さ（px。幅はその半分）', 12, 80, 1),
  num('進む矢印', ['next', 'stroke'], 'ふだんの線の太さ（px）', 0.5, 8, 0.5),
  num('進む矢印', ['next', 'hoverScale'], '合わせたときの倍率', 1, 5, 0.1),
  num('進む矢印', ['next', 'hoverStroke'], '合わせたときの線の太さ（px）', 1, 16, 0.5),
  num('進む矢印', ['next', 'hitW'], '押せる場所の幅（px）', 48, 200, 4),
  num('進む矢印', ['next', 'hitH'], '押せる場所の高さ（px）', 48, 300, 4),
  num('進む矢印', ['next', 'edge'], '右端からの距離（px）', 0, 64, 1),
  num('進む矢印', ['lumen', 'wipeMs'], '形の窓の長さ（ms）', 0, 1500, 50),
  num('網', ['net', 'branches'], '枝の本数', 1, 8, 1, false),
  ...Array.from({ length: RANDOM_LEVELS }, (_, i) =>
    num('網', ['net', 'randomRates', i], `意外な枝の確率（段 ${i}）`, 0, 1, 0.01, false),
  ),
  num('網', ['net', 'nearScore'], '始まりの言葉への補助線の閾値', 0.5, 1, 0.01, false),
  num('線', ['line', 'length'], '線の長さ', 40, 400, 5),
  { kind: 'choice', group: '線', path: ['line', 'widthMethod'], label: '太さの方式', options: [['minmax', 'minmax'], ['rank', 'rank']], now: true },
  num('線', ['line', 'widthMin'], '太さの最小（px）', 0.5, 10, 0.5),
  num('線', ['line', 'widthMax'], '太さの最大（px）', 1, 20, 0.5),
  { kind: 'choice', group: '文字とカメラ', path: ['text', 'labelMode'], label: '文字の間引き方式', options: [['step', 'N個に1個'], ['free', '重ならないものだけ'], ['all', '全部表示']], now: true },
  num('文字とカメラ', ['text', 'startFont'], '始まりの言葉のフォント（px）', 8, 48, 1),
  num('文字とカメラ', ['text', 'wordFont'], '言葉のフォント（px）', 8, 40, 1),
  num('文字とカメラ', ['text', 'uiSpacing'], '字間（画面の文字。em）', 0, 0.3, 0.01),
  num('文字とカメラ', ['text', 'wordSpacing'], '字間（網・星座の言葉。em）', 0, 0.3, 0.01),
  num('文字とカメラ', ['camera', 'minScale'], 'ズームの最小', 0.01, 0.9, 0.01),
  num('文字とカメラ', ['camera', 'maxScale'], 'ズームの最大', 1, 8, 0.1),
  num('削る', ['cut', 'gap'], '文字どうしの隙間（px）', 0, 30, 1),
  num('削る', ['cut', 'maxScale'], '星座の拡大率の上限', 0.5, 4, 0.1),
  num('削る', ['cut', 'dotAlpha'], '外した語の点の濃さ', 0, 1, 0.05),
  num('削る', ['cut', 'hoverAlpha'], '外した語にカーソルを当てたときの文字の濃さ', 0, 1, 0.05),
  num('削る', ['cut', 'boneAlpha'], '骨組みの線の濃さ', 0, 1, 0.05),
  num('削る', ['lumen', 'enterMs'], '星座がほどける長さ（ms）', 0, 1500, 50),
  num('削る', ['lumen', 'grid'], '純化の経緯線の濃さ', 0, 1, 0.05),
  num('属性の色', ['attr', 'chroma'], '彩度1あたりの鮮やかさ', 0, 10, 0.5),
  num('属性の色', ['attr', 'haloContrast'], '輪郭光を付ける明るさの比（これより小さい語に付く）', 1, 8, 0.1),
  num('属性の色', ['attr', 'haloAlpha'], '輪郭光の濃さ', 0, 1, 0.05),
  num('属性の色', ['attr', 'glowRadius'], 'まわりの光の広がり（px）', 0, 60, 1),
  num('属性の色', ['attr', 'glowAlpha'], 'まわりの光の濃さ', 0, 1, 0.05),
  { kind: 'choice', group: 'エフェクト', path: ['effect', 'motion'], label: '線の動き', options: [['always', '動き続ける'], ['grow', '伸びるときだけ']], now: true },
  num('エフェクト', ['effect', 'threshold'], '元素とみなす熱冷・湿乾の大きさ（これ未満は無し）', 0, 1, 0.01),
  num('エフェクト', ['effect', 'wobble'], '線の揺らぎ・変形の大きさ', 0, 40, 1),
  num('エフェクト', ['effect', 'lineSpeed'], '線の動きの速さ', 0, 4, 0.1),
  num('エフェクト', ['effect', 'lineTint'], '線に混ぜる属性の色の強さ', 0, 1, 0.05),
  num('エフェクト', ['effect', 'flameAlpha'], '火の炎の塗りの濃さ（小さいほど透明）', 0, 1, 0.05),
  num('エフェクト', ['effect', 'particleCount'], '粒子の数（現在地）', 0, 40, 1),
  num('エフェクト', ['effect', 'particleWords'], '粒子を出す、現在地の前のピックの数', 0, 5, 1),
  num('エフェクト', ['effect', 'particleSpeed'], '粒子の速さ', 0, 4, 0.1),
  num('エフェクト', ['effect', 'particleSize'], '粒子の大きさ（px）', 1, 12, 0.5),
  num('エフェクト', ['effect', 'particleRange'], '粒子が舞う範囲（px）', 10, 120, 5),
  num('ワイヤー', ['wire', 'width'], 'ワイヤーの太さ（世界の座標）', 0.5, 20, 0.5),
  num('ワイヤー', ['wire', 'tint'], 'ワイヤーに混ぜる属性の色の強さ', 0, 1, 0.05),
  num('ワイヤー', ['wire', 'ring'], '輪の半径（世界の座標）', 6, 60, 1),
  num('ワイヤー', ['wire', 'flatScale'], '候補の道の幅（線の太さの段に掛ける）', 0.1, 2, 0.05),
  num('ワイヤー', ['wire', 'flatAlpha'], '候補の輪と道の濃さ', 0, 1, 0.05),
  num('ワイヤー', ['wire', 'lift'], '文字が浮く高さ（世界の座標。一人称）', 0, 60, 1),
  num('ワイヤー', ['wire', 'bob'], '文字の揺れの幅（px）', 0, 12, 0.5),
  num('ワイヤー', ['wire', 'bobSpeed'], '文字の揺れの速さ（1秒あたりの往復）', 0, 3, 0.05),
  num('ワイヤー', ['wire', 'rough'], '金属のざらつき（0 で鏡）', 0, 1, 0.05),
  num('ワイヤー', ['wire', 'shine'], '映り込みの強さ', 0, 3, 0.1),
  num('ワイヤー', ['wire', 'senseGap'], '五感の動きの間（秒）', 1, 30, 0.5),
  num('ワイヤー', ['wire', 'senseAmount'], '五感の動きの大きさ', 0, 3, 0.1),
  num('小瓶', ['vial', 'blendSteps'], '液体の層の境目の中間色の段数', 0, 4, 1),
  num('小瓶', ['vial', 'pieceScale'], '粒の大きさ', 0.5, 2, 0.05),
  num('小瓶', ['vial', 'pieceLighten'], '粒の色を白へ寄せる割合', 0, 1, 0.05),
  num('小瓶', ['vial', 'facetShade'], '面の明暗の差', 0, 0.6, 0.01),
  num('小瓶', ['vial', 'sealMs'], '密閉の演出の長さ（ms）', 1500, 8000, 100),
  num('小瓶', ['lumen', 'gloss'], '瓶の照りの濃さ', 0, 1, 0.05),
  num('小瓶', ['lumen', 'settle'], '粒を積む（0＝今までの置き方）', 0, 1, 1),
  num('棚', ['shelf', 'depth'], '穴の奥行き', 0, 0.4, 0.01),
  num('棚', ['shelf', 'sideW'], '左右の飾りの場所の幅（px）', 120, 260, 4),
  num('棚', ['lumen', 'bottleGlow'], '棚の瓶の灯り', 0, 1, 0.05),
  num('棚', ['shelf', 'placeDeg'], '置くときの傾き（度。0＝揺れない）', 0, 20, 1),
  num('棚', ['shelf', 'placeMs'], '揺れの長さ（ms）', 0, 1500, 20),
  num('網と星座の見た目', ['look', 'shade'], '2.5D の明暗の差', 0, 0.6, 0.01),
  { kind: 'choice', group: '網と星座の見た目', path: ['look', 'tag'], label: 'お気に入りの印', options: [['tag', '荷札（013）'], ['symbol', 'sell（Material Symbols）']], now: true },
  num('網と星座の見た目', ['lumen', 'glow'], '光の強さ', 0, 2, 0.05),
  num('網と星座の見た目', ['lumen', 'falloff'], '遠くの暗さ', 0, 0.9, 0.05),
  num('網と星座の見た目', ['lumen', 'lantern'], 'ランタンで、ほかを沈める量', 0, 0.9, 0.05),
  num('一人称', ['first', 'fade'], '地平線のフェード距離', 200, 4000, 50),
  num('一人称', ['first', 'fov'], '視野の角度（度）', 30, 100, 1),
  num('一人称', ['first', 'dist'], '見る点からカメラまでの距離', 60, 800, 10),
  num('一人称', ['first', 'pitch'], '最初の見下ろす角度（度）', 5, 80, 1),
  num('一人称', ['first', 'lead'], '見る点の、現在地からの先', 0, 400, 10),
  num('一人称', ['first', 'moveMs'], '次の語へ進む時間（ms）', 200, 3000, 50),
  num('一人称', ['first', 'switchMs'], '視点の切り替えの時間（ms）', 0, 3000, 50),
  num('一人称', ['first', 'fxSize'], '演出の形の大きさ（世界の座標）', 10, 200, 5),
  num('一人称', ['first', 'fxSpeed'], '演出の速さ', 0.25, 4, 0.05),
  num('一人称', ['first', 'fxAlpha'], '演出の濃さ', 0, 1, 0.05),
  num('一人称', ['first', 'fxGap'], '演出と演出の間（秒）', 0, 5, 0.1),
  num('一人称', ['first', 'entryMs'], 'フラスコに入る演出の長さ（ms）', 800, 8000, 100),
  num('一人称', ['first', 'fanPerChild'], '枝の扇の、1語あたりの角度（度）', 4, 30, 1),
  num('一人称', ['first', 'fanHalf'], '枝の扇の、片側の上限（度）', 15, 180, 5),
  num('一人称', ['lumen', 'horizon'], '一人称の地平線の光', 0, 1, 0.05),
  num('一人称', ['lumen', 'trail'], '演出の残像の数', 0, 5, 1),
  num('一人称', ['lumen', 'fly'], '円の点がフラスコへ飛ぶ（0＝口の上から落ちる）', 0, 1, 1),
]

export function getPath(obj: unknown, path: Path): unknown {
  return path.reduce<unknown>((cur, k) => (cur as Record<string | number, unknown> | undefined)?.[k], obj)
}

/** path の値だけを置き換えた、新しいオブジェクト（元は変えない） */
export function setPath<T>(obj: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T
  const [head, ...rest] = path
  const copy = (Array.isArray(obj) ? [...obj] : { ...(obj as object) }) as Record<string | number, unknown>
  copy[head] = setPath(copy[head], rest, value)
  return copy as T
}

// ---- 掃除（足りない・範囲の外・形が違う値は、初期値か範囲に収める） ----

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** 初期値（tuning.json）をそのまま使うための型つきの読み込み。形は tuningJson と同じ */
const FILE = tuningJson as unknown as Tuning

/**
 * 読み込んだ値を、Tuning の形にそろえる。足りない数は fallback（省くと tuning.json の値）、範囲の外は範囲に収める。
 * widthMin ≤ widthMax、minScale < maxScale も守る
 */
export function cleanTuning(raw: unknown, fallback: Tuning = FILE): Tuning {
  const r = isRecord(raw) ? raw : {}
  const value = (path: Path): unknown => getPath(r, path)
  let out = fallback
  for (const f of TUNING_FIELDS) {
    const v = value(f.path)
    if (f.kind === 'number') {
      const base = getPath(fallback, f.path) as number
      out = setPath(out, f.path, typeof v === 'number' && Number.isFinite(v) ? clamp(v, f.min, f.max) : base)
    } else {
      const ok = f.options.some(([key]) => key === v)
      out = setPath(out, f.path, ok ? v : getPath(fallback, f.path))
    }
  }
  if (out.line.widthMin > out.line.widthMax) out = setPath(out, ['line', 'widthMin'], out.line.widthMax)
  if (out.camera.minScale >= out.camera.maxScale) out = setPath(out, ['camera', 'minScale'], out.camera.maxScale - 0.01)
  const colors = isRecord(r.colors) ? r.colors : {}
  const pick = (v: unknown, base: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : base)
  const stages = isRecord(colors.stages) ? colors.stages : {}
  const cleanStages = {} as Record<Stage, StageColors>
  for (const stage of STAGES) {
    const given = isRecord(stages[stage]) ? stages[stage] : {}
    const base = fallback.colors.stages[stage]
    const row: StageColors = {}
    for (const key of STAGE_COLOR_KEYS[stage]) row[key] = pick(given[key], base[key] ?? '#000000')
    cleanStages[stage] = row
  }
  return {
    ...out,
    colors: {
      yellow: pick(colors.yellow, fallback.colors.yellow),
      red: pick(colors.red, fallback.colors.red),
      white: pick(colors.white, fallback.colors.white),
      stages: cleanStages,
    },
  }
}

/** ファイル（tuning.json）の値。ブラウザで読み直すと、いつもここから始まる */
export const FILE_TUNING: Tuning = cleanTuning(tuningJson)

// ---- 字間 → CSS ----

/**
 * 画面の文字の字間（em）を、CSS の変数 --tracking の値にする。% にするのは、em だと、指定した所（body）で px に直ってから子に引き継がれ、
 * 大きい字にも小さい字にも同じ px が付くため。% は、それぞれの字の大きさに対する割合のまま引き継がれる
 */
export const trackingCss = (uiSpacing: number): string => `${Math.round(uiSpacing * 1000) / 10}%`

// ---- 色 → CSS ----

/** 色の <style> の id（main.tsx が入れて、App.tsx が書き換える） */
export const COLOR_STYLE_ID = 'tuning-colors'

const cssName = (key: ColorKey) => `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`

/**
 * 色を、<style> に入れる CSS の文字にする。角の丸み・accent-text・color-scheme は index.css に残す。
 * 純化の accent は、黄（yellow）と灰（accentBase）を、--refine-mix（0〜1）で混ぜる
 */
export function stageCss(colors: Tuning['colors']): string {
  const block = (selector: string, stage: Stage) => {
    const c = colors.stages[stage]
    const lines = STAGE_COLOR_KEYS[stage]
      .filter((key) => key !== 'accentBase')
      .map((key) => `  ${cssName(key)}: ${c[key]};`)
    if (stage === 'refine') {
      lines.push(`  --accent: color-mix(in srgb, var(--yellow) calc(var(--refine-mix, 0) * 100%), ${c.accentBase});`)
    }
    return `${selector} {\n${lines.join('\n')}\n}`
  }
  return [
    `:root {\n  --yellow: ${colors.yellow};\n  --red: ${colors.red};\n  --white: ${colors.white};\n}`,
    block(":root,\n:root[data-stage='prep']", 'prep'),
    block(":root[data-stage='explore']", 'explore'),
    block(":root[data-stage='refine']", 'refine'),
    block(":root[data-stage='done']", 'done'),
  ].join('\n')
}

// ---- 16進の色 ----

/** '#rrggbb' または '#rrggbbaa' → 色見本用の '#rrggbb' */
export const hexRgb = (hex: string): string => hex.slice(0, 7)
/** 濃さ（0〜1） */
export const hexAlpha = (hex: string): number => (hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1)
/** rgb と濃さから、'#rrggbbaa'（濃さ 1 のときは '#rrggbb'） */
export function joinHex(rgb: string, alpha: number): string {
  const a = Math.round(clamp(alpha, 0, 1) * 255)
  return a === 255 ? rgb : rgb + a.toString(16).padStart(2, '0')
}
