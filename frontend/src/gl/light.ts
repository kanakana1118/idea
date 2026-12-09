// 探索の網の「光」（GlStyle が light のとき）の部品。足し合わせの素材と、明るさ・地平線の高さの計算。
import { AddEquation, CustomBlending, OneFactor, SrcAlphaFactor, ZeroFactor, type Material } from 'three'
import type { FirstView } from '../first'

/**
 * 足し合わせ（重なるほど明るい）にする。色は SrcAlpha × 色 を足し、キャンバスの透明度は変えない（Zero, One）。
 * three の AdditiveBlending は透明度にも足すので、透明なキャンバスの後ろの CSS の背景が暗くなってしまう
 */
export function lightBlend<M extends Material>(m: M): M {
  m.blending = CustomBlending
  m.blendEquation = AddEquation
  m.blendSrc = SrcAlphaFactor
  m.blendDst = OneFactor
  m.blendSrcAlpha = ZeroFactor
  m.blendDstAlpha = OneFactor
  return m
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** 0（e0 以下）→ 1（e1 以上）の滑らかな階段 */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

/** 現在地からの世界の距離 d での明るさ（1 → 1 − falloff）。length は線の長さ */
export function brightness(d: number, length: number, falloff: number): number {
  return 1 - falloff * smoothstep(1.2 * length, 5 * length, d)
}

/** 一人称の地平線の、画面の高さ（px。y は下向き）。真上に近い（地平線が無限に遠い）ときは null */
export function horizonY(view: FirstView): number | null {
  const run = Math.hypot(view.f[0], view.f[1]) // 前の向きの、床の上の長さ
  if (run < 1e-3) return null
  return view.size.h / 2 + (view.focal * view.f[2]) / run // 見下ろすほど、地平線は上へ（f[2] は下向きで負）
}

/** 本体の線のにじみ（下に重ねる太く淡い線）の太さと濃さ。width は元の太さ（px か、世界の座標の長さ）、unit は世界の座標 1 あたりの画面の px（px の線は 1） */
export const HALO_WIDTH = (width: number, unit: number): number => width * 3 + 2 / unit
export const HALO_ALPHA = 0.22
