<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ROUTES } from '@/common/constants/routes'
import AppTopbar from '@/common/ui/AppTopbar.vue'
import { AuthForm, PlayerChip, useAccount } from '@/modules/Account'
import { GameTable } from '@/modules/Game'
import { MatchRoom } from '@/modules/Match'

const { account, isLoading } = useAccount()
const route = useRoute()
const router = useRouter()
const matchId = computed(() => String(route.params.id).toUpperCase())
// код приглашения из ссылки (/m/{id}?code=XXX) — нужен только до входа в матч
const inviteCode = computed(() => {
  const code = route.query.code
  return typeof code === 'string' && code ? code.toUpperCase() : undefined
})
</script>

<template>
  <template v-if="!isLoading">
    <template v-if="!account">
      <AppTopbar />
      <div class="center-screen">
        <AuthForm />
      </div>
    </template>
    <MatchRoom v-else :match-id="matchId" :code="inviteCode" @exit="router.push({ name: ROUTES.HOME })">
      <template #player>
        <PlayerChip />
      </template>
      <template #game="{ leave }">
        <GameTable :match-id="matchId" @exit="leave">
          <template #player>
            <PlayerChip />
          </template>
        </GameTable>
      </template>
    </MatchRoom>
  </template>
</template>
