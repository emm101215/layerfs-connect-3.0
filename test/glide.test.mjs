import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// The module takes its reduced-motion check through an alias; the step itself needs nothing.
const source = readFileSync(new URL('../src/renderer/src/components/motion/glide.ts', import.meta.url), 'utf8')
const body = source.slice(source.indexOf('export function springStep'), source.indexOf('const REST')).replace(/: \{ value: number; velocity: number \}|: number/g, '')
const { springStep } = await import(`data:text/javascript,${encodeURIComponent(body)}`)

const run = (dt, seconds, from = 0, target = 10) => {
  let s = { value: from, velocity: 0 }
  const path = []
  for (let t = 0; t < seconds - 1e-9; t += dt) { s = springStep(s.value, s.velocity, target, dt, 14); path.push(s.value) }
  return { ...s, path }
}

test('it reaches the target without passing it', () => {
  const { value, path } = run(1 / 60, 1)
  assert.ok(Math.abs(value - 10) < 0.01)
  path.reduce((before, now) => { assert.ok(now >= before && now <= 10); return now }, 0)
})

test('it takes the same path at any frame rate', () => {
  assert.ok(Math.abs(run(1 / 60, 0.2).value - run(1 / 240, 0.2).value) < 1e-9)
  assert.ok(Math.abs(run(1 / 60, 0.2).value - run(0.2, 0.2).value) < 1e-9)
})

test('a new target mid-way bends the path without a jump', () => {
  let s = { value: 0, velocity: 0 }
  for (let i = 0; i < 6; i++) s = springStep(s.value, s.velocity, 10, 1 / 60, 14)
  const turned = springStep(s.value, s.velocity, -10, 1 / 60, 14)
  assert.ok(Math.abs(turned.value - s.value) < 0.6)
  assert.ok(turned.velocity < s.velocity)
})
