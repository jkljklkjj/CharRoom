<template>
  <div class="actions-overlay" @click.self="emit('close')">
    <section ref="dialog" class="actions-dialog" role="dialog" aria-modal="true" aria-labelledby="contact-actions-title" tabindex="-1">
      <header>
        <h2 id="contact-actions-title">{{ t(kind === 'friend' ? 'journey.addFriend' : 'journey.groups') }}</h2>
        <button type="button" class="cancel-btn" :aria-label="t('social.close')" @click="emit('close')">×</button>
      </header>
      <template v-if="kind === 'friend'">
        <form class="action-form" @submit.prevent="lookupFriend">
          <label for="exact-friend">{{ t('journey.friendId') }}</label>
          <input id="exact-friend" v-model.trim="friendInput" class="profile-input" inputmode="numeric" maxlength="10" required />
          <button class="save-btn" :disabled="busy">{{ t('journey.findFriend') }}</button>
        </form>
        <section v-if="foundFriend">
          <h3>{{ foundFriend.username }} · {{ foundFriend.id }}</h3>
          <div class="action-buttons">
            <button v-if="foundFriend.relation === 'FRIEND'" type="button" class="save-btn" @click="emit('friendChat', foundFriend)">{{ t('social.chat') }}</button>
            <span v-else-if="foundFriend.relation === 'PENDING'" role="status">{{ t('social.pending') }}</span>
            <button v-else type="button" class="save-btn" :disabled="busy" @click="applyFriend">{{ t('social.sendRequest') }}</button>
            <button type="button" class="cancel-btn" :aria-expanded="showFriendProfile" @click="showFriendProfile = !showFriendProfile">
              {{ t(showFriendProfile ? 'journey.hideProfile' : 'journey.viewProfile') }}
            </button>
          </div>
          <SocialProfileCard v-if="showFriendProfile" :key="foundFriend.id" :user-id="foundFriend.id" :initial-profile="foundFriend"
            @chat="emit('friendChat', $event)" @changed="refreshFoundFriend" @blocked="foundFriend = undefined" />
        </section>
      </template>
      <template v-else>
        <form class="action-form" @submit.prevent="lookupGroup">
          <label for="exact-group">{{ t('journey.groupId') }}</label>
          <input id="exact-group" v-model.trim="groupInput" class="profile-input" inputmode="numeric" maxlength="10" required />
          <button class="save-btn" :disabled="busy">{{ t('journey.findGroup') }}</button>
        </form>
        <section v-if="foundGroup">
          <h3>{{ foundGroup.name || foundGroup.groupName }} · {{ foundGroup.id }}</h3>
          <p v-if="foundGroup.description">{{ foundGroup.description }}</p>
          <button v-if="joinResult === 'JOINED'" class="save-btn" @click="openGroup(foundGroup)">{{ t('journey.openGroup') }}</button>
          <button v-else-if="joinResult !== 'PENDING'" class="save-btn" :disabled="busy" @click="joinGroup">{{ t('journey.applyGroup') }}</button>
          <template v-else>
            <p role="status">{{ t('journey.joinPending') }}</p>
            <button type="button" class="cancel-btn" :disabled="busy" @click="checkGroupMembership">{{ t('journey.checkGroup') }}</button>
          </template>
        </section>
        <details>
          <summary>{{ t('journey.createGroup') }}</summary>
          <form class="action-form" @submit.prevent="submitGroup">
            <label for="new-group-name">{{ t('journey.groupName') }}</label>
            <input id="new-group-name" v-model.trim="groupName" class="profile-input" required maxlength="20" />
            <label for="new-group-description">{{ t('journey.groupDescription') }}</label>
            <textarea id="new-group-description" v-model.trim="description" class="profile-input" rows="2" maxlength="500"></textarea>
            <button class="save-btn" :disabled="busy || !groupName">{{ t('journey.createGroup') }}</button>
          </form>
        </details>
        <label v-if="store.state.groups.length" class="action-form">
          {{ t('journey.shareGroup') }}
          <select v-model="shareGroupId" class="profile-input">
            <option value="">{{ t('journey.chooseGroup') }}</option>
            <option v-for="group in store.state.groups" :key="group.id" :value="String(group.id)">{{ group.name || group.groupName }} · {{ group.id }}</option>
          </select>
        </label>
        <section>
          <h3>{{ t('journey.groupRequests') }}</h3>
          <button type="button" class="cancel-btn" :disabled="busy" @click="loadRequests">{{ t('journey.refreshRequests') }}</button>
          <p v-if="requestsLoaded && !requests.length">{{ t('journey.noGroupRequests') }}</p>
          <ul v-else class="request-list">
            <li v-for="item in requests" :key="`${item.groupId}:${item.userId}`">
              <span>{{ item.username }} · {{ item.groupName }} ({{ item.groupId }})</span>
              <button type="button" class="save-btn" :disabled="busy" @click="decide(item, true)">{{ t('sidebar.frAccept') }}</button>
              <button type="button" class="cancel-btn" :disabled="busy" @click="decide(item, false)">{{ t('sidebar.frReject') }}</button>
            </li>
          </ul>
        </section>
      </template>
      <div v-if="shareId" class="action-form">
        <label for="contact-invite">{{ t('journey.inviteLink') }}</label>
        <input id="contact-invite" class="profile-input" readonly :value="inviteLink" @focus="selectLink" />
        <button type="button" class="cancel-btn" @click="copyLink">{{ t('journey.copyLink') }}</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" class="action-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStore } from '../store'
import { invalidateContacts } from '../store/contactDirectory'
import { sessionEpoch } from '../services/sessionEpoch'
import { useDialog } from '../composables/useDialog'
import { contactInvite, inviteId, type InviteKind } from '../utils/contactInvite'
import { createGroup, decideGroupRequest, findGroup, listGroupMemberships, listGroupRequests, requestGroupMembership, type GroupRequest } from '../api/groupMembership'
import { getSocialProfile, sendSocialFriendRequest } from '../api/social'
import type { Group } from '../types/chat'
import type { SocialProfile } from '../types/social'
import SocialProfileCard from './SocialProfileCard.vue'

const props = defineProps<{ kind: InviteKind; initialId: string }>()
const emit = defineEmits<{ close: []; groupChat: [group: Group]; friendChat: [profile: SocialProfile] }>()
const { t } = useI18n()
const store = useStore()
const dialog = ref<HTMLElement | null>(null)
useDialog(dialog, () => emit('close'))

const friendInput = ref(props.kind === 'friend' ? props.initialId : '')
const foundFriend = ref<SocialProfile>()
const showFriendProfile = ref(false)
const groupInput = ref(props.kind === 'group' ? props.initialId : '')
const foundGroup = ref<Group>()
const shareGroupId = ref('')
const groupName = ref('')
const description = ref('')
const busy = ref(false)
const error = ref('')
const notice = ref('')
const requests = ref<GroupRequest[]>([])
const requestsLoaded = ref(false)
const joinResult = ref<'JOINED' | 'PENDING'>()
const shareId = computed(() => props.kind === 'friend' ? String(store.state.accountId ?? '') : shareGroupId.value)
const inviteLink = computed(() => shareId.value ? contactInvite(window.location.origin, props.kind, shareId.value) : '')
const session = sessionEpoch.capture()
let mounted = true
const current = () => mounted && session.isCurrent()
onBeforeUnmount(() => { mounted = false })

function lookupFriend() {
  return run(async () => {
    foundFriend.value = undefined
    showFriendProfile.value = false
    const id = inviteId(friendInput.value)
    if (!id || id === String(store.state.accountId)) {
      throw new Error(t(id ? 'journey.selfInvite' : 'journey.invalidId'))
    }
    const friend = await getSocialProfile(id)
    if (current()) foundFriend.value = friend
  })
}

function applyFriend() {
  return run(async () => {
    const friend = foundFriend.value
    if (!friend) return
    await sendSocialFriendRequest(friend.id, '')
    if (current()) foundFriend.value = { ...friend, relation: 'PENDING' }
  })
}

function refreshFoundFriend() {
  return run(async () => {
    const id = foundFriend.value?.id
    if (!id) return
    const friend = await getSocialProfile(id)
    if (current() && foundFriend.value?.id === id) foundFriend.value = friend
  })
}

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try { await action() }
  catch (failure) {
    if (current()) error.value = (failure instanceof Error && failure.message) || t('journey.actionFailed')
  } finally { busy.value = false }
}

function lookupGroup() {
  return run(async () => {
    foundGroup.value = undefined
    joinResult.value = undefined
    const id = inviteId(groupInput.value)
    if (!id) throw new Error(t('journey.invalidId'))
    const group = await findGroup(id)
    if (!current()) return
    foundGroup.value = group
    if (store.state.groups.some(known => String(known.id) === id)) {
      joinResult.value = 'JOINED'
      shareGroupId.value = id
    }
  })
}

function joinGroup() {
  return run(async () => {
    const group = foundGroup.value
    if (!group) return
    const result = await requestGroupMembership(String(group.id))
    if (!current()) return
    joinResult.value = result
    if (result === 'JOINED') {
      shareGroupId.value = String(group.id)
      invalidateContacts()
    }
  })
}

function checkGroupMembership() {
  return run(async () => {
    const group = foundGroup.value
    if (!group) return
    const groups = await listGroupMemberships()
    if (!current()) return
    store.setGroups(groups)
    if (groups.some(item => String(item.id) === String(group.id))) {
      joinResult.value = 'JOINED'
      shareGroupId.value = String(group.id)
    }
  })
}

function submitGroup() {
  return run(async () => {
    const name = groupName.value
    const text = description.value
    const id = await createGroup(name, text)
    if (!current()) return
    const group = { id, name, description: text }
    store.setGroups([...store.state.groups.filter(item => String(item.id) !== String(id)), group])
    invalidateContacts()
    foundGroup.value = group
    groupInput.value = String(id)
    shareGroupId.value = String(id)
    joinResult.value = 'JOINED'
    groupName.value = ''
    description.value = ''
    notice.value = t('journey.groupCreated')
  })
}

function loadRequests() {
  return run(async () => {
    const result = await listGroupRequests()
    if (current()) { requests.value = result; requestsLoaded.value = true }
  })
}

function decide(item: GroupRequest, accept: boolean) {
  return run(async () => {
    await decideGroupRequest(item, accept)
    if (!current()) return
    requests.value = requests.value.filter(row => row.groupId !== item.groupId || row.userId !== item.userId)
    notice.value = t(accept ? 'journey.groupApproved' : 'journey.groupRejected')
  })
}

function openGroup(group: Group) { emit('groupChat', group) }
function selectLink(event: FocusEvent) { (event.target as HTMLInputElement).select() }
async function copyLink() {
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    if (current()) notice.value = t('journey.linkCopied')
  } catch {
    if (current()) dialog.value?.querySelector<HTMLInputElement>('#contact-invite')?.focus()
  }
}

onMounted(async () => {
  if (props.kind === 'friend' && friendInput.value) await lookupFriend()
  if (props.kind === 'group') {
    if (groupInput.value) await lookupGroup()
    if (current() && !error.value) await loadRequests()
  }
})
</script>

<style scoped>
.actions-overlay{position:fixed;inset:0;z-index:1100;background:#25201988;display:grid;place-items:center;padding:16px}
.actions-dialog{width:min(100%,540px);max-height:calc(100dvh - 32px);overflow:auto;padding:20px;background:var(--panel);color:var(--text-primary);border:1px solid var(--surface-border);border-radius:18px}
.actions-dialog header,.request-list li{display:flex;align-items:center;justify-content:space-between;gap:10px}
.actions-dialog h2,.actions-dialog h3{margin:0}
.actions-dialog section,.actions-dialog details{margin-top:16px}
.action-form{display:grid;gap:8px;margin:14px 0}
.action-form button{justify-self:start}
.action-buttons{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0}
.request-list{list-style:none;padding:0;display:grid;gap:8px}
.request-list span{flex:1}
.action-error{color:#b53b27}
summary{cursor:pointer}
</style>
