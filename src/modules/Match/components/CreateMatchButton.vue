<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { createMatch } from '../api/matchApi'
import type { MatchState } from '../types/match.types'

// Отдаём всё состояние: ссылка-приглашение с кодом живёт в inviteLink.
const emit = defineEmits<{ created: [state: MatchState] }>()

const mutation = useMutation({
  mutationFn: createMatch,
  onSuccess: (state) => emit('created', state),
})
</script>

<template>
  <Button label="Создать матч" :loading="mutation.isPending.value" @click="mutation.mutate()" />
  <Message v-if="mutation.isError.value" severity="error">Не удалось создать матч. Попробуйте ещё раз.</Message>
</template>
