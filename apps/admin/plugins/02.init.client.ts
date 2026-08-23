/** Restores the staff session before the first guarded navigation. */
export default defineNuxtPlugin(async () => {
  await useAuthStore().bootstrap()
})
