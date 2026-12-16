const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const chatWindow = fs.readFileSync(path.resolve(__dirname, '../src/components/ChatWindow.vue'), 'utf8')

// 顶部副标题曾经直接渲染 i18n 的 chatQuiet/chatPresence，看起来像固定的宣传文案，
// 而不是这位好友自己的个性签名。签名是用户数据； состояния 文案只能当兜底。
test('chat header subtitle renders the peer signature instead of fixed copy', () => {
  assert.ok(!/\{\{\s*\$t\(currentChatUser\?\.online [^)]*product\.chatQuiet/.test(chatWindow), '入口仍直接渲染固定状态文案')
  assert.match(chatWindow, /<small[^>]*>\{\{\s*chatSubtitle\s*\}\}<\/small>/, '顶部副标题应渲染 chatSubtitle')
})

test('signature wins over presence, presence stays the fallback', () => {
  const body = chatWindow.slice(chatWindow.indexOf('const chatSubtitle = computed'), chatWindow.indexOf('const currentChatTitle = computed'))
  assert.match(body, /peer\?\.signature\?\.trim\(\)/, '应读取当前会话用户的签名')
  assert.match(body, /if \(signature\) return signature/, '有签名时必须优先展示签名')
  assert.match(body, /product\.chatPresence/, '无签名时回落在在线文案')
  assert.match(body, /product\.chatQuiet/, '无签名且离线时回落在线下文案')
})

test('long signature cannot grow the header', () => {
  assert.match(chatWindow, /\.chat-identity small\{[^}]*text-overflow:ellipsis/, '签名超长需省略号截断')
  assert.match(chatWindow, /\.chat-identity small\{[^}]*white-space:nowrap/, '签名不能换行撑高顶部栏')
})

// 群聊没有签名，退回在线文案会出现「慢慢说，我们接着聊」这种对群无意义的话。
// 群用描述（groups.description），没有描述时用群号，与侧边栏同一套语义。
test('group subtitle uses the group description and falls back to the group number', () => {
  const body = chatWindow.slice(chatWindow.indexOf('const chatSubtitle = computed'), chatWindow.indexOf('const currentChatTitle = computed'))
  assert.match(body, /if \(isGroupChat\.value\)/, '群聊要走独立分支')
  assert.match(body, /peer\?\.description\?\.trim\(\) \|\| t\('sidebar\.groupId'/, '群描述优先，退回群号')
  assert.ok(body.indexOf('isGroupChat.value') < body.indexOf('product.chatQuiet'), '群分支必须先于在线/离线文案返回')
})
