<template>
  <div class="history-assistant-overlay" @click.self="emit('close')">
    <section ref="dialog" class="history-assistant" role="dialog" aria-modal="true" aria-labelledby="history-assistant-title" tabindex="-1">
      <header>
        <h2 id="history-assistant-title">{{ t('groupAsk.title') }}</h2>
        <button type="button" class="cancel-btn" :aria-label="t('social.close')" @click="emit('close')">×</button>
      </header>
      <p class="muted">{{ t('groupAsk.trialScope') }}</p>
      <form class="history-question" @submit.prevent="ask">
        <label for="history-question">{{ t('groupAsk.question') }}</label>
        <textarea id="history-question" v-model="question" class="profile-input" rows="2" maxlength="240" required />
        <div class="history-question-actions">
          <button class="save-btn" type="submit" :disabled="busy || sourceBusy || !question.trim()">{{ t('groupAsk.submit') }}</button>
          <button class="cancel-btn" type="button" :disabled="busy || sourceBusy" @click="askSample">{{ t('groupAsk.sample') }}</button>
        </div>
      </form>
      <p v-if="busy" role="status">{{ t('groupAsk.loading') }}</p>
      <p v-if="error" class="assistant-error" role="alert">{{ error }}</p>
      <div v-if="result" aria-live="polite">
        <p class="assistant-answer">{{ result.answer || t('groupAsk.noEvidence') }}</p>
        <p class="muted">{{ t('groupAsk.checked', { count: result.examined }) }}</p>
        <section v-if="result.sources.length" aria-labelledby="history-sources-title">
          <h3 id="history-sources-title">{{ t('groupAsk.sources') }}</h3>
          <ol class="source-list">
            <li v-for="source in result.sources" :key="source.id">
              <blockquote>{{ source.text }}</blockquote>
              <button type="button" class="cancel-btn" :disabled="sourceBusy"
                @click="openSource(source)">{{ t('groupAsk.openSource') }} · {{ time(source.timestamp) }}</button>
            </li>
          </ol>
        </section>
      </div>
      <p v-if="sourceBusy" role="status">{{ t('groupAsk.openingSource') }}</p>
      <p v-if="sourceError" class="assistant-error" role="alert">{{ sourceError }}</p>
      <section v-if="context" aria-labelledby="history-context-title">
        <h3 id="history-context-title" ref="contextTitle" tabindex="-1">{{ t('groupAsk.context') }}</h3>
        <ul class="source-list">
          <li v-for="row in context.rows" :key="row.id" :class="{ 'quoted-source': row.id === context.id }">
            <small>{{ sender(row.senderId) }} · {{ time(row.timestamp) }}</small>
            <p>{{ row.text }}</p>
          </li>
        </ul>
      </section>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { askGroupHistory, readGroupSource, type GroupHistoryAnswer, type GroupHistorySource } from '../api/groupHistoryAssistant'
import { sessionEpoch } from '../services/sessionEpoch'
import { useDialog } from '../composables/useDialog'

const props = defineProps<{ groupId: string; locate: (id: string) => boolean; sender: (id: string) => string }>()
const emit = defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
const dialog = ref<HTMLElement | null>(null), contextTitle = ref<HTMLElement | null>(null)
useDialog(dialog, () => emit('close'))
const question = ref(''), result = ref<GroupHistoryAnswer>(), error = ref(''), busy = ref(false)
const sourceBusy = ref(false), sourceError = ref('')
const context = ref<{ id: string; rows: GroupHistorySource[] }>()
const formatter = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }))
const time = (timestamp: number) => formatter.value.format(timestamp)
const controller = new AbortController()
const session = sessionEpoch.capture()
const current = () => !controller.signal.aborted && session.isCurrent()
onBeforeUnmount(() => controller.abort())

async function ask() {
  if (busy.value || sourceBusy.value || !question.value.trim()) return
  busy.value = true
  error.value = ''
  sourceError.value = ''
  result.value = undefined
  context.value = undefined
  try {
    const answer = await askGroupHistory(props.groupId, question.value.trim(), controller.signal)
    if (current()) result.value = answer
  } catch (failure) {
    if (current()) error.value = (failure instanceof Error && failure.message) || t('groupAsk.failed')
  } finally { busy.value = false }
}

function askSample() {
  question.value = t('groupAsk.sample')
  void ask()
}

async function openSource(source: GroupHistorySource) {
  if (sourceBusy.value) return
  sourceBusy.value = true
  sourceError.value = ''
  context.value = undefined
  try {
    const rows = await readGroupSource(props.groupId, source, controller.signal)
    if (!current()) return
    if (props.locate(source.id)) { emit('close'); return }
    context.value = { id: source.id, rows }
    await nextTick()
    if (current()) contextTitle.value?.focus()
  } catch {
    if (current()) sourceError.value = t('groupAsk.sourceUnavailable')
  } finally { sourceBusy.value = false }
}
</script>

<style scoped>
.history-assistant-overlay{position:fixed;inset:0;z-index:1100;display:grid;place-items:center;padding:16px;background:#25201988}
.history-assistant{box-sizing:border-box;width:min(100%,560px);max-height:calc(100dvh - 32px);overflow:auto;padding:20px;border:1px solid var(--surface-border);border-radius:18px;background:var(--panel);color:var(--text-primary)}
header,.history-question-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
header{justify-content:space-between}
h2,h3{margin:0}
.history-question,.source-list{display:grid;gap:8px;margin:12px 0}
.source-list li{padding:8px;border-bottom:1px solid var(--surface-border)}
.source-list blockquote,.source-list p{margin:0 0 6px}
.muted{color:var(--muted);font-size:13px}
.assistant-answer,blockquote,.source-list p{white-space:pre-wrap;overflow-wrap:anywhere}
.quoted-source{background:var(--hover);border-radius:8px}
.assistant-error{color:#b53b27}
</style>
