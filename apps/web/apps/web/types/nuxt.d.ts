import type { $Fetch } from 'nitropack'

/** `$api` is provided by plugins/01.api.ts. */
declare module '#app' {
  interface NuxtApp {
    $api: $Fetch
  }
}

declare module 'vue' {
  interface ComponentCustomProperties {
    $api: $Fetch
  }
}

export {}
