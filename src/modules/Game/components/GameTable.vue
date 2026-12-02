<script setup lang="ts">
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import ProgressBar from 'primevue/progressbar'
import ProgressSpinner from 'primevue/progressspinner'
import { computed, ref, watch } from 'vue'
import AppTopbar from '@/common/ui/AppTopbar.vue'
import { useOnlineGame } from '../composables/useOnlineGame'
import MatchResult from './MatchResult.vue'
import RefillBoard from './RefillBoard.vue'
import RoundBoard from './RoundBoard.vue'
import RoundReveal from './RoundReveal.vue'
import TrainerPick from './TrainerPick.vue'

const props = defineProps<{ matchId: string }>()
const emit = defineEmits<{ exit: [] }>()

const game = useOnlineGame(props.matchId)
const { state } = game

const surrenderOpen = ref(false)

function confirmSurrender() {
  surrenderOpen.value = false
  game.surrender()
}

// «Соперник переподключается»: мы свой ход сделали, а соперник офлайн.
// Дедлайн фазы приходит из состояния; когда он истечёт, сервер завершит матч.
const opponentGone = computed(() =>
  !state.opponentOnline && state.waiting && !state.finished && state.screen !== 'loading' && state.screen !== 'result',
)
const windowSec = ref(60)
watch(() => game.secondsLeft.value, (left) => {
  if (left !== null && left > windowSec.value) windowSec.value = left
})
const reconnectProgress = computed(() => {
  const left = game.secondsLeft.value
  return left === null ? 0 : Math.round((left / windowSec.value) * 100)
})
</script>

<template>
  <AppTopbar v-if="state.screen !== 'round' && state.screen !== 'reveal' && state.screen !== 'refill'">
    <slot name="player" />
  </AppTopbar>

  <div v-if="state.loading" class="center-screen">
    <div class="panel" style="align-items: center">
      <ProgressSpinner style="width: 56px; height: 56px" stroke-width="4" />
      <h1>Тасуем колоды…</h1>
      <p class="sub">Сервер раздаёт карты</p>
    </div>
  </div>
  <template v-else>
    <TrainerPick v-if="state.screen === 'trainer'" :game="game" />
    <RoundBoard v-else-if="state.screen === 'round'" :game="game" @surrender="surrenderOpen = true" />
    <RoundReveal v-else-if="state.screen === 'reveal'" :game="game" />
    <RefillBoard v-else-if="state.screen === 'refill'" :game="game" />
    <MatchResult v-else :game="game" @exit="emit('exit')" />
  </template>

  <Dialog v-model:visible="surrenderOpen" modal header="Сдаться?" :style="{ width: 'min(420px, 92vw)' }">
    <p style="margin: 0; color: var(--muted)">Матч закончится, победа достанется {{ state.op?.name }}. Отменить это нельзя.</p>
    <template #footer>
      <Button label="Продолжить игру" variant="text" severity="secondary" @click="surrenderOpen = false" />
      <Button label="Сдаться" severity="danger" @click="confirmSurrender" />
    </template>
  </Dialog>

  <Dialog :visible="opponentGone" modal :closable="false" :draggable="false" :resizable="false" header="Соперник переподключается" :style="{ width: 'min(420px, 92vw)' }">
    <p style="margin: 0 0 12px; color: var(--muted)">{{ state.op.name }} не отвечает. Если он не вернётся до конца таймера, сервер засчитает победу вам.</p>
    <ProgressBar :value="reconnectProgress" :show-value="false" style="height: 10px" />
    <p style="margin: 8px 0 0; text-align: center; color: var(--muted)">
      0:{{ String(game.secondsLeft.value ?? 0).padStart(2, '0') }}
    </p>
  </Dialog>
</template>
