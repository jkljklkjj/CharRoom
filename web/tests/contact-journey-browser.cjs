// Run against the built site with two fixture accounts and intercepted REST/transport.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const protobuf = require('protobufjs')
const puppeteer = require('puppeteer-core')

const dist = path.resolve(__dirname, '../dist')
const proto = protobuf.loadSync(path.resolve(__dirname, '../src/proto/message.proto'))
const Wrapper = proto.lookupType('com.chatlite.proto.MessageWrapper')
const type = proto.lookupEnum('com.chatlite.proto.MessageWrapperType').values
const owner = 91001, guest = 91002, groupId = 501
const user = id => ({ id, username: id === owner ? 'Fixture Alice' : 'Fixture Bob' })
const group = { id: groupId, name: 'Fixture book club', description: '' }
const mime = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.proto': 'text/plain' }
let friendRequested = false, friends = false, groupCreated = false, groupRequested = false, groupApproved = false
const memberships = id => groupCreated && (id === owner || groupApproved) ? [group] : []
const other = id => id === owner ? guest : owner
const historyEnd = Date.now()
const olderSource = { id: '810', seqId: '10', senderId: String(owner), timestamp: historyEnd - 90_000, text: '提议先读第三章。' }
const recentSource = { id: '811', seqId: '11', senderId: String(owner), timestamp: historyEnd - 30_000, text: '最后定了先读第四章，周五再讨论。' }

function response(pathname, method, body, id) {
  if (pathname === '/api/cluster/owner') return { ownerGatewayId: 'fixture', ownerEndpoint: '', gateways: [{ gatewayId: 'fixture' }] }
  if (pathname === '/api/users/me') return user(id)
  if (pathname === '/api/users/online-status') return {}
  if (pathname === '/api/contacts/snapshot') return { version: [friends, groupCreated, groupApproved].join(),
    unchanged: false, users: friends ? [user(other(id))] : [], groups: memberships(id) }
  if (pathname === '/api/messages/recent') return { messages: groupApproved && id === guest
    ? [{ ...recentSource, message: recentSource.text, conversationId: `group:${groupId}` }] : [],
  windowEnd: historyEnd, hasMore: false }
  if (pathname === '/api/social/profiles/' + other(id)) return {
    ...user(other(id)), id: String(other(id)), bio: 'Optional fixture biography', interests: [],
    detailsVisible: true, cover: 'sunset', relation: friends ? 'FRIEND' : id === guest && friendRequested ? 'PENDING' : 'STRANGER'
  }
  if (pathname === '/api/social/friend-requests') {
    assert.equal(id, guest)
    assert.equal(body.targetId, String(owner))
    friendRequested = true
    return true
  }
  if (pathname === '/api/friends/requests') return id === owner && friendRequested && !friends ? [user(guest)] : []
  if (pathname === '/api/friends/accept') {
    assert.equal(id, owner)
    assert.equal(body.friendId, guest)
    friends = true
    return user(guest)
  }
  if (pathname === '/api/friends/' + other(id)) return user(other(id))
  if (pathname === '/api/groups' && method === 'POST') {
    assert.equal(id, owner)
    assert.equal(body.name, group.name)
    groupCreated = true
    return groupId
  }
  if (pathname === '/api/groups') return memberships(id)
  if (pathname === '/api/groups/' + groupId) return group
  if (pathname === '/api/groups/' + groupId + '/join-request') {
    assert.equal(id, guest)
    groupRequested = true
    return 'PENDING'
  }
  if (pathname === '/api/groups/requests/details') return id === owner && groupRequested && !groupApproved
    ? [{ groupId, groupName: group.name, userId: guest, username: user(guest).username }] : []
  if (pathname === '/api/groups/requests/accept') {
    assert.equal(id, owner)
    assert.deepEqual(body, { groupId: String(groupId), userId: String(guest) })
    groupApproved = true
    return true
  }
  if (pathname === `/api/groups/${groupId}/history-assistant`) {
    assert.equal(id, guest)
    const answer = body.text === '找一条不存在的消息' ? '' : '先读第四章，周五讨论。'
    return { answer, sources: answer ? [olderSource, recentSource] : [], examined: 2 }
  }
  if (pathname === `/api/groups/${groupId}/history-assistant/context`) return [olderSource, recentSource]
  return []
}

const server = http.createServer((request, reply) => {
  const pathname = new URL(request.url, 'http://localhost').pathname
  const file = path.resolve(dist, pathname === '/app' ? 'app/index.html' : pathname.slice(1))
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return reply.writeHead(404).end()
  reply.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' })
  reply.end(fs.readFileSync(file))
})

function payload(object) {
  const body = Wrapper.encode(Wrapper.fromObject(object)).finish()
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  return [...Buffer.concat([header, body])]
}

async function button(page, selector, label) {
  const handle = await page.waitForFunction((selector, label) =>
    [...document.querySelectorAll(selector)].find(element => element.textContent.trim() === label
      && !element.disabled && element.getClientRects().length), {}, selector, label)
  await handle.asElement().click()
}

async function fixturePage(browser, origin, id, supported = true) {
  const context = await browser.createIncognitoBrowserContext()
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  await page.setViewport({ width: supported ? 1180 : 390, height: 900 })
  await page.setBypassServiceWorker(true)
  await page.evaluateOnNewDocument((account, enabled, loginReply) => {
    const claims = btoa(JSON.stringify({ uid: String(account), exp: Math.floor(Date.now() / 1000) + 3600 }))
    sessionStorage.setItem('charroom_token', 'e30.' + claims + '.fixture')
    localStorage.setItem('locale', 'zh-CN')
    window.fixtureFrames = []
    if (!enabled) {
      Object.defineProperty(globalThis, 'WebTransport', { value: undefined })
      return
    }
    globalThis.WebTransport = class {
      constructor() {
        this.ready = Promise.resolve()
        this.closed = new Promise(() => {})
        this.incomingBidirectionalStreams = new ReadableStream()
        this.control = true
      }
      async createBidirectionalStream() {
        let reader
        const readable = new ReadableStream({ start(controller) { reader = controller } })
        const control = this.control
        this.control = false
        let firstWrite = true
        const writable = new WritableStream({ write(data) {
          window.fixtureFrames.push(Array.from(data))
          if (control && firstWrite) {
            window.fixtureControlReply = frame => reader.enqueue(new Uint8Array(frame))
            reader.enqueue(new Uint8Array(loginReply))
          }
          else if (!control) window.fixtureReply = frame => reader.enqueue(new Uint8Array(frame))
          firstWrite = false
        } })
        return { readable, writable }
      }
      close() {}
    }
  }, id, supported, payload({ type: type.RESPONSE, response: { clientId: String(id), success: true, message: '登录成功' } }))
  await page.setRequestInterception(true)
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.origin === origin) return request.continue()
    if (!url.pathname.startsWith('/api/')) return request.abort()
    const body = request.postData() ? JSON.parse(request.postData()) : {}
    const result = request.method() === 'OPTIONS' ? null : response(url.pathname, request.method(), body, id)
    return request.respond({ status: 200, contentType: 'application/json', headers: {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'
    }, body: JSON.stringify({ code: 0, data: result }) })
  })
  return page
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: 'new', args: ['--no-proxy-server'] })
  let phase = 'starting fixture browser pages'
  try {
    const a = await fixturePage(browser, origin, owner)
    const b = await fixturePage(browser, origin, guest)
    const unsupported = await fixturePage(browser, origin, owner, false)
    await unsupported.goto(origin + '/app')
    phase = 'unsupported browser notice'
    await unsupported.waitForSelector('.connection-notice a[href="/#downloads"]', { visible: true })
    await a.goto(origin + '/app')
    await a.click('#sidebar-tab-contacts')
    await button(a, '.contact-actions button', '添加好友')
    await a.waitForSelector('#contact-invite', { visible: true })
    const friendInvite = await a.$eval('#contact-invite', node => node.value)
    assert.match(friendInvite, /\/app\?friend=91001$/)
    await a.click('.actions-dialog header button')
    await b.setViewport({ width: 390, height: 900 })
    await b.goto(friendInvite)
    phase = 'friend invitation and optional profile'
    const modal = '.actions-dialog'
    await b.waitForSelector(modal + ' h3', { visible: true })
    assert.match(await b.$eval(modal + ' h3', node => node.textContent), /Fixture Alice · 91001/)
    assert.equal(await b.$(modal + ' .social-profile-card'), null)
    await button(b, modal + ' button', '查看名片')
    await b.waitForSelector(modal + ' .social-profile-card', { visible: true })
    await button(b, modal + ' button', '收起名片')
    await button(b, modal + ' button', '发送好友申请')
    phase = 'receiving and accepting a friend request'
    await a.click('[aria-label="好友申请"]')
    await button(a, '.request-actions button', '同意')
    await a.click('.friend-requests-modal .close-btn')
    await b.evaluate(frame => window.fixtureControlReply(frame), payload({
      type: type.FRIEND_ACCEPTED, ack: { clientId: String(owner) }
    }))
    const sentChats = async page => (await page.evaluate(() => window.fixtureFrames))
      .map(frame => Wrapper.decode(Uint8Array.from(frame).subarray(4))).filter(message => message.type === type.CHAT)
    await b.waitForFunction(() => document.body.textContent.includes('好友已添加'))
    assert.equal((await sentChats(a)).length + (await sentChats(b)).length, 0)
    await b.setViewport({ width: 1180, height: 900 })
    await b.goto(origin + '/app?friend=' + owner)
    phase = 'starting a conversation and prefilling the greeting'
    await button(b, modal + ' button', '发消息')
    await b.waitForSelector('.history-range', { visible: true })
    assert.match(await b.$eval('.history-range summary', node => node.textContent), /已同步/)
    await button(b, 'button.greeting', '写一句问候')
    assert.equal(await b.$eval('textarea[rows="1"]', node => node.value), '你好，很高兴认识你！')
    assert.equal((await sentChats(b)).length, 0)
    phase = 'explicit send and local removal'
    await b.click('button.send')
    for (let attempt = 0; attempt < 30 && !(await sentChats(b)).length; attempt++) await new Promise(resolve => setTimeout(resolve, 100))
    const [sent] = await sentChats(b)
    assert.equal(sent.chat.content, '你好，很高兴认识你！')
    phase = 'acknowledging the manually sent greeting'
    await b.evaluate(frame => window.fixtureReply(frame), payload({
      type: type.ACK, ack: { success: true, messageId: sent.chat.messageId, serverMessageId: '555', seqId: '1',
        conversationId: `user:${owner}:${guest}` }
    }))
    await b.waitForFunction(() => document.querySelector('.msg.me') && !document.querySelector('.msg.me .send-indicator'))
    phase = 'removing only the local copy'
    await b.click('.msg.me .text-content', { button: 'right' })
    await button(b, '.context-menu button', '仅从此设备移除')
    await b.waitForSelector('#remove-message-title', { visible: true })
    assert.match(await b.$eval('.confirm-dialog p', node => node.textContent), /对方仍能看到/)
    await button(b, '.confirm-dialog button.danger', '仅从此设备移除')
    await b.waitForSelector('.msg.me', { hidden: true })

    phase = 'creating a group'
    await a.click('#sidebar-tab-contacts')
    await button(a, '.contact-actions button', '群聊')
    phase = 'opening the group creation form'
    await button(a, modal + ' summary', '创建群聊')
    await a.type('#new-group-name', group.name)
    await button(a, modal + ' form button', '创建群聊')
    phase = 'getting the new group invitation'
    const invite = await a.waitForFunction(() => document.querySelector('#contact-invite')?.value)
    phase = 'requesting, approving and opening the group'
    await b.goto(await invite.jsonValue())
    await button(b, modal + ' button', '申请加入')
    await button(b, modal + ' button', '刷新入群状态')
    await button(a, modal + ' button', '刷新申请')
    await button(a, modal + ' .request-list button', '同意')
    await button(b, modal + ' button', '刷新入群状态')
    await button(b, modal + ' button', '进入群聊')
    await b.waitForFunction(name => document.querySelector('.chat-top-title')?.textContent === name, {}, group.name)
    phase = 'asking about group history and opening a source absent from the current window'
    await button(b, '.group-history-action button', '问群聊')
    await button(b, '.history-assistant button', '上次我们聊到哪了？')
    await b.waitForSelector('.assistant-answer', { visible: true })
    assert.equal(await b.$eval('.assistant-answer', node => node.textContent), '先读第四章，周五讨论。')
    await b.click('.source-list li:first-child button')
    await b.waitForSelector('.quoted-source', { visible: true })
    assert.match(await b.$eval('.quoted-source', node => node.textContent), /先读第三章/)
    await b.$eval('#history-question', node => {
      node.value = '找一条不存在的消息'
      node.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await button(b, '.history-assistant button', '提问')
    await b.waitForFunction(() => document.querySelector('.assistant-answer')?.textContent.includes('没有找到足够依据'))
    assert.equal(await b.$('.source-list'), null)
    phase = 'jumping to an original message in the group timeline'
    await b.goto(origin + '/app')
    await b.waitForSelector('#sidebar-tab-contacts', { visible: true })
    await b.click('#sidebar-tab-contacts')
    await b.waitForSelector(`[data-contact-id="group:${groupId}"]`, { visible: true })
    await b.click(`[data-contact-id="group:${groupId}"]`)
    phase = 'locating the hydrated group history'
    await b.waitForFunction(text => document.querySelector('.messages')?.textContent.includes(text), {}, recentSource.text)
    phase = 'opening the cited message directly in the virtual list'
    await button(b, '.group-history-action button', '问群聊')
    await button(b, '.history-assistant button', '上次我们聊到哪了？')
    await b.waitForSelector('.source-list li:nth-child(2) button', { visible: true })
    await b.click('.source-list li:nth-child(2) button')
    await b.waitForSelector('.active-history-source', { visible: true })
    assert.match(await b.$eval('.active-history-source', node => node.textContent), /最后定了先读第四章/)
    await b.waitForSelector('.history-assistant', { hidden: true })
    console.log('Contact journey passed: unsupported browser, optional profile, explicit greeting, local removal, history range, group invitation and approval')
    console.log('Group history assistant passed: bounded answer, exact source context, no evidence, and timeline jump')
  } catch (error) {
    throw new Error(phase, { cause: error })
  } finally { await browser.close() }
}

main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => server.close())
