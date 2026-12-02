import './styles/main.css'
import Aura from '@primevue/themes/aura'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import PrimeVue from 'primevue/config'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'

// Вместо чёрного экрана: если рендер упал (не совместимая схема БД, битый кэш,
// старый браузер), показываем панель на чистом DOM — она не зависит от дерева Vue.
function showCrashPanel(message: string) {
  if (document.getElementById('crash-panel')) return
  const panel = document.createElement('div')
  panel.id = 'crash-panel'
  panel.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#1b1b1f;z-index:99999;padding:16px'
  panel.innerHTML = `
    <div style="max-width:420px;width:100%;background:#25252b;border-radius:12px;padding:24px;color:#eee;font-family:inherit;text-align:center">
      <h1 style="margin:0 0 8px;font-size:20px">Что-то сломалось</h1>
      <p style="margin:0 0 16px;color:#aaa;font-size:14px;word-break:break-word">${message.slice(0, 300)}</p>
      <button onclick="location.reload()" style="padding:10px 24px;border:0;border-radius:8px;background:#7c5cff;color:#fff;font-size:15px;cursor:pointer">Перезагрузить</button>
      <p style="margin:12px 0 0;color:#777;font-size:12px">Обновите образ: docker compose up -d --build (если ошибка повторяется — очистите кэш страницы Ctrl+F5)</p>
    </div>`
  document.body.appendChild(panel)
}

const app = createApp(App)
app.config.errorHandler = (error) => {
  console.error(error)
  showCrashPanel(error instanceof Error ? error.message : String(error))
}
router.onError((error) => {
  console.error(error)
  showCrashPanel(error instanceof Error ? error.message : String(error))
})
app.use(createPinia())
app.use(router)
app.use(VueQueryPlugin, { queryClient: new QueryClient() })
app.use(PrimeVue, { theme: { preset: Aura, options: { darkModeSelector: '.app-dark' } } })
app.mount('#app')
