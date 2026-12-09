<script setup lang="ts">
import Button from 'primevue/button'
import { useRouter } from 'vue-router'
import AppTopbar from '@/common/ui/AppTopbar.vue'
import { AuthForm, PlayerChip, useAccount } from '@/modules/Account'
import { CreateMatchButton } from '@/modules/Match'
import type { MatchState } from '@/modules/Match'

const { account, isLoading, logout } = useAccount()
const router = useRouter()

// В ссылку-приглашение входит код (?code=…) — сервер хранит только его хеш.
function openMatch(state: MatchState) {
  const url = new URL(state.inviteLink)
  router.push(`${url.pathname}${url.search}`)
}
</script>

<template>
  <template v-if="!isLoading">
    <AppTopbar>
      <PlayerChip v-if="account" />
    </AppTopbar>
    <div class="center-screen">
      <div v-if="account" class="panel">
        <div class="big-logo">ПОЛИКАРТЫ</div>
        <p class="sub" style="margin: 0">Привет, {{ account.name }}! Сыграем?</p>
        <CreateMatchButton @created="openMatch" />
        <Button label="Выйти из аккаунта" variant="text" severity="secondary" @click="logout()" />
      </div>
      <AuthForm v-else />
    </div>
  </template>
</template>
