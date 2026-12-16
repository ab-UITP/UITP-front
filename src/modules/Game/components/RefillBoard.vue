<script setup lang="ts">
import Button from 'primevue/button'
import Message from 'primevue/message'
import Tag from 'primevue/tag'
import { computed } from 'vue'
import type { OnlineGame } from '../composables/useOnlineGame'
import GameCard from './GameCard.vue'
import ScoreLine from './ScoreLine.vue'

const props = defineProps<{ game: OnlineGame }>()
const state = computed(() => props.game.state)
const busy = computed(() => state.value.waiting || state.value.submitting)
const isPlaced = (id: number) => state.value.placed.some((card) => card.id === id)
// размер добора приходит с сервера (событие deal): обычно 2 игрока + 1 эффект, перед 4-м раундом эффектов нет
const drawText = computed(() => {
  const players = state.value.lastDraw?.players ?? 2
  const effects = state.value.lastDraw?.effects ?? 0
  const effectPart = effects > 0 ? ` и ${effects} ${effects === 1 ? 'эффект' : 'эффекта'}` : '. Эффектов в этот раз нет'
  return `Вы добрали ${players} игроков${effectPart}.`
})
</script>

<template>
  <div class="table" style="grid-template-rows: auto auto auto auto auto">
    <div class="scorebar">
      <Tag :value="`Конец раунда ${state.round}`" severity="secondary" />
      <ScoreLine :my-name="state.me.name" :opponent-name="state.op.name" :my-wins="state.me.wins" :opponent-wins="state.op.wins" />
      <div class="steps">
        <span class="step" :class="{ on: state.refillStep === 1, done: state.refillStep > 1 }">1. Сбросить 1</span>
        <span class="step" :class="{ on: state.refillStep === 2 }">2. Выложить 2</span>
      </div>
    </div>
    <Message severity="info">
      {{ drawText }} {{ state.refillStep === 1 ? 'Выберите игрока, которого уберёте со стола.' : 'Выберите двух игроков из руки — они встанут на стол.' }}
    </Message>
    <Message v-if="state.waiting" severity="warn">Добор подтверждён. Ждём соперника.</Message>
    <div>
      <div class="zone-label">Стол · после раунда будет {{ state.me.table.length + 1 }} игроков</div>
      <div class="row">
        <GameCard
          v-for="card in state.me.table"
          :key="card.id"
          :card="card"
          interactive
          :selected="state.discarded?.id === card.id"
          :style="state.discarded?.id === card.id ? 'opacity: .5; box-shadow: 0 0 0 2px var(--danger)' : ''"
          :disabled="busy || state.refillStep !== 1"
          @click="game.discard(card)"
        >
          <span v-if="state.discarded?.id === card.id" class="flag" style="color: var(--danger); left: auto; right: 6px">Сброс</span>
        </GameCard>
      </div>
    </div>
    <div>
      <div class="zone-label">Рука · игроки</div>
      <div class="row">
        <GameCard
          v-for="card in state.me.handP"
          :key="card.id"
          :card="card"
          interactive
          :selected="isPlaced(card.id)"
          :disabled="busy || state.refillStep !== 2"
          @click="game.place(card)"
        >
          <span v-if="isPlaced(card.id)" class="flag" style="color: var(--primary); left: auto; right: 6px">На стол</span>
        </GameCard>
      </div>
    </div>
    <div class="actions">
      <Button v-if="state.refillStep === 2" label="Назад" variant="text" severity="secondary" :disabled="busy" @click="game.refillBack()" />
      <Button v-if="state.refillStep === 1" label="Сбросить и дальше" :disabled="busy || !state.discarded" @click="game.refillForward()" />
      <Button v-else :label="`Начать раунд ${state.round + 1}`" :loading="state.submitting" :disabled="busy || state.placed.length < 2" @click="game.nextRound()" />
    </div>
  </div>
</template>
