const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const dir = path.join(__dirname, '../dotfiles/omarchy/plugins/nox.workspaces')
const script = fs.readFileSync(path.join(dir, 'Apps.js'), 'utf8')
const { appFor, groups, apps } = vm.runInNewContext(script + '\n;({appFor, groups, apps})')
const window = appId => ({ wayland: { appId } })

test('groups windows per workspace, skipping dialogs and not reading titles', () => {
  const windows = [window('Brave-Origin'), window('cursor'), window('brave-origin-beta'),
    { wayland: { appId: 'picker', parent: {} } }, { lastIpcObject: { initialClass: 'RexApp.exe' } }]
  Object.defineProperty(windows[1], 'lastIpcObject', { get() { throw Error('unnecessary IPC access') } })
  assert.deepEqual(Array.from(groups(windows), a => [a.name, a.count]), [['Brave', 2], ['Cursor', 1], ['Rex', 1]])
  assert.equal(groups([window('cursor')])[0].count, 1)
  assert.equal(groups([]).length, 0)
})

test('recognizes terminal IDs and web apps without exposing their URLs', () => {
  assert.equal(appFor('com.mitchellh.ghostty')[0], 'Ghostty')
  assert.equal(appFor('org.omarchy.btop')[0], 'btop')
  assert.equal(appFor('brave-127.0.0.1__-Default')[0], 'localhost')
  assert.equal(appFor('chrome-www.youtube.com__watch-Default')[0], 'YouTube')
  assert.equal(appFor('brave-example.org__private-Default')[0], 'Brave')
})

test('untrusted IDs can supply neither markup nor icon URLs', () => {
  for (const id of ['<img src="https://example.org">\n', '../../theme.svg', '__proto__', 'constructor', 'a'.repeat(500), '']) {
    const [app] = groups([window(id)])
    assert.match(app.name, /^[a-z0-9_. ?-]{1,48}$/)
    assert.equal(app.icon, '')
    assert.equal(app.letter.length, 1)
  }
})

test('every mapped icon is shipped locally or a single glyph', () => {
  for (const [name, icon] of Object.values(apps)) {
    if (icon.endsWith('.svg')) assert.ok(fs.statSync(path.join(dir, 'icons', icon)).size > 0, name)
    else assert.equal(Array.from(icon).length, 1, name)
  }
})
