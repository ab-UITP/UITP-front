<script setup lang="ts">
import Button from 'primevue/button'
import Message from 'primevue/message'
import { computed } from 'vue'
import type { OnlineGame } from '../composables/useOnlineGame'
import { elementName } from '../rules/strength'
import GameCard from './GameCard.vue'

const props = defineProps<{ game: OnlineGame }>()
const state = computed(() => props.game.state)
const startingPlayers = computed(() =>
  state.value.me.table.map((card) => `${card.name} (${elementName(card.el)}, ${card.str})`).join(', '),
)
</script>

<template>
  <div class="center-screen">
    <div class="panel center-wide">
      <h1>Выберите тренера</h1>
      <p class="sub">Тренер остаётся на всю игру и усиливает ваших игроков на столе</p>
      <div class="trainers">
        <div v-for="trainer in state.me.trainers" :key="trainer.id" class="trainer-pick">
          <GameCard :card="trainer" interactive :disabled="state.waiting || state.submitting || state.recoveringTrainer" :selected="state.me.trainer?.id === trainer.id" @click="game.selectTrainer(trainer)" />
          <span style="font-size: 13px; color: var(--muted)">{{ elementName(trainer.el) }} ×{{ trainer.coef }}</span>
        </div>
      </div>
      <Message severity="info">Ваши стартовые игроки: {{ startingPlayers }}</Message>
      <Message v-if="state.waiting" severity="warn">Тренер выбран. Ждём, пока {{ state.op.name }} сделает свой выбор…</Message>
      <Message v-if="state.trainerError" severity="error" role="alert">{{ state.trainerError }}</Message>
      <Button
        label="Взять тренера и начать"
        :loading="state.waiting || state.submitting || state.recoveringTrainer"
        :disabled="!state.me.trainer || state.waiting || state.submitting || state.recoveringTrainer"
        @click="game.startFirstRound()"
      />
    </div>
  </div>
</template>
