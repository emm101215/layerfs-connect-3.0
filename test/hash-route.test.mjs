import assert from 'node:assert/strict'
import test from 'node:test'

import { parseHash, serializeHash } from '../src/shared/hash-route.ts'

test('hash routes parse session, project tab/branch/commit and legacy prefixes', () => {
  assert.deepEqual(parseHash('#/sessions/sess%20123'), { selected: { kind: 'session', id: 'sess 123' } })
  assert.deepEqual(parseHash('#sessions/s-1'), { selected: { kind: 'session', id: 's-1' } })
  assert.deepEqual(
    parseHash('#/projects/team%2Fshop/history/feature%2Fui?commit=abc123'),
    { selected: { kind: 'project', id: 'team/shop' }, location: { tab: 'history', branch: 'feature/ui', commit: 'abc123' } },
  )
  assert.deepEqual(
    parseHash('#projects/store%2Fapp?tab=workspaces&branch=main'),
    { selected: { kind: 'project', id: 'store/app' }, location: { tab: 'workspaces', branch: 'main' } },
  )
  assert.equal(parseHash('#compute?focus=machine%3Anative'), null)
  assert.equal(parseHash('#/machines'), null)
  assert.equal(parseHash('#/machines?focus=machine%3Anative'), null)
  assert.equal(parseHash('#chat?session=abc'), null)
  assert.equal(parseHash('#/chat'), null)
  assert.equal(parseHash('#/chat?session=abc'), null)
  assert.equal(parseHash('#/unknown-page'), null)
  assert.equal(parseHash(''), null)
})

test('serializeHash round-trips branches containing slashes and encoded project keys', () => {
  const target = {
    selected: { kind: 'project', id: 'team/shop app' },
    location: { tab: 'history', branch: 'feat/a b', commit: '12ab' },
  }
  const hash = serializeHash(target)
  assert.equal(hash, '#/projects/team%2Fshop%20app/history/feat/a%20b?commit=12ab')
  assert.deepEqual(parseHash(hash), target)
  assert.equal(serializeHash({ selected: { kind: 'session', id: 'a/b' } }), '#/sessions/a%2Fb')
  assert.deepEqual(parseHash(serializeHash({ selected: { kind: 'nav', id: 'settings' } })), { selected: { kind: 'nav', id: 'settings' } })
})

test('navigation routes and project-scoped module context round-trip through serializeHash', () => {
  for (const id of ['projects', 'storage', 'activity', 'log', 'sandbox', 'settings']) {
    assert.deepEqual(parseHash(serializeHash({ selected: { kind: 'nav', id } })), { selected: { kind: 'nav', id } })
  }
  assert.equal(serializeHash({ selected: { kind: 'nav', id: 'projects' } }), '#/projects')
  const sandbox = {
    selected: { kind: 'nav', id: 'sandbox' },
    location: { project: 'team/shop', workspace: 'box:/workspaces/review' },
  }
  assert.deepEqual(parseHash(serializeHash(sandbox)), sandbox)
  assert.deepEqual(parseHash('#/log?project=team%2Fshop'), {
    selected: { kind: 'nav', id: 'log' },
    location: { project: 'team/shop' },
  })
})
