const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path')
const { loadTs } = require('./helpers.cjs')
const source = file => path.resolve(__dirname, '../src', file)

test('request abort immediately releases other source listeners and its deadline', async () => {
  let listeners = 0, timers = 0
  const signal = () => ({aborted:false, addEventListener(){listeners++}, removeEventListener(){listeners--}})
  const {exports:{requestScope}} = await loadTs(source('utils/requestScope.ts'), {
    setTimeout(){timers++;return 1}, clearTimeout(){timers--}
  })
  const first = new AbortController(), second = signal()
  const scope = requestScope([first.signal, second])
  first.abort()
  assert.equal(scope.signal.aborted, true)
  assert.equal(listeners, 0); assert.equal(timers, 0)
  scope.close(); assert.equal(timers, 0)
})

test('unchanged draft edits retain the submitted revision', async () => {
  const {exports:{ComposerDrafts}} = await loadTs(source('services/composerDrafts.ts'))
  const drafts = new ComposerDrafts()
  drafts.edit('A:user:2','fixture',{sender:'x',content:'quoted',messageId:'1'})
  const sent = drafts.snapshot('A:user:2')
  drafts.edit('A:user:2','fixture',{sender:'x',content:'quoted',messageId:'1'})
  assert.equal(drafts.snapshot(sent.key).revision, sent.revision)
  drafts.commit(sent); assert.equal(drafts.snapshot(sent.key).text, '')
})

test('server search cooldown works before the first local reservation', async () => {
  const {exports:{ContactSearchBudget}} = await loadTs(source('services/contactSearchBudget.ts'))
  let now = 1000; const budget = new ContactSearchBudget(()=>now)
  budget.defer('A',5000); assert.equal(budget.reserve('A'),5000)
  assert.equal(budget.reserve('B'),0)
  now+=5000; assert.equal(budget.reserve('A'),0)
})

test('social page snapshots serialize only once and retain byte/count eviction', async () => {
  let serialized=0
  const {exports:{SocialViewCache}} = await loadTs(source('services/socialViewCache.ts'), {
    JSON:{parse:JSON.parse,stringify(value){serialized++;return JSON.stringify(value)}}
  })
  const cache=new SocialViewCache(()=>1000,2,1000), token=cache.activate('A',1)
  cache.put(token,'1','people',{users:[],nextCursor:null})
  assert.equal(serialized,1)
  cache.put(token,'2','people',{users:[],nextCursor:null});cache.get(token,'1','people')
  cache.put(token,'3','people',{users:[],nextCursor:null})
  assert.equal(cache.get(token,'2','people'),undefined)
  cache.invalidate();cache.put(cache.capture(),'4','people',{users:[],nextCursor:null})
  assert.ok(cache.get(cache.capture(),'4','people'))
})

test('terminal agent sessions release sequence indexes without evicting an active stream', async () => {
  const {exports:{AgentStreamReducer}} = await loadTs(source('services/agentStreamReducer.ts'))
  const {exports:{AGENT_STREAM_TYPE:T}} = await loadTs(source('proto/constants.ts'))
  const reducer=new AgentStreamReducer()
  reducer.accept({requestId:'active',seq:1,type:T.STREAM_TEXT,text:'hello'})
  for(let i=0;i<200;i++)reducer.accept({requestId:`done-${i}`,seq:1,type:T.STREAM_DONE})
  assert.equal(reducer.accept({requestId:'active',seq:2,type:T.STREAM_TEXT,text:' world'}).text,'hello world')
  assert.equal(reducer.sessions.get('done-199').seen.size,0)
})

test('unchanged row measurements do not rewrite Fenwick nodes', async () => {
  const {exports:{IncrementalVirtualLayout}} = await loadTs(source('utils/virtualLayout.ts'))
  const layout=new IncrementalVirtualLayout();layout.reset(['a','b'],new Map([['a',80]]))
  let writes=0;layout.tree=new Proxy(layout.tree,{set(target,key,value){writes++;target[key]=value;return true}})
  layout.update('a',80);assert.equal(writes,0)
  layout.update('a',90);assert.equal(layout.total,190)
})

test('directory refresh resumes after a wall-clock rollback', async () => {
  const {exports:{ContactDirectorySync}}=await loadTs(source('services/contactDirectorySync.ts'))
  let now=100000, fetches=0
  const sync=new ContactDirectorySync({
    capture:()=>({key:'session',accountId:'A',isCurrent:()=>true}),
    load:async()=>null,save:async()=>{},apply(){},status(){},now:()=>now,
    fetch:async()=>{fetches++;return {version:'v1',unchanged:false,users:[],groups:[]}}
  })
  await sync.refresh();assert.equal(fetches,1)
  now+=1000;await sync.refresh();assert.equal(fetches,1)
  now=50000;await sync.refresh();assert.equal(fetches,2)
})

test('encounter merging replaces authoritative rows and hides blocked room payloads', async () => {
  const {exports:{mergeEncounterMessages}}=await loadTs(source('utils/encounterMessages.ts'))
  const old={state:'ACTIVE',roomId:'room',messages:[{seq:1,content:'old'}]}
  const next={state:'ACTIVE',roomId:'room',messages:[{seq:1,content:'new'}]}
  assert.equal(mergeEncounterMessages(old,next)[0].content,'new')
  assert.equal(mergeEncounterMessages(old,{...next,reason:'BLOCKED'}).length,0)
})
