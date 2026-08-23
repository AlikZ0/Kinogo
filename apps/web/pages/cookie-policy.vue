<script setup lang="ts">
import { SbButton } from '@streambox/ui'
const consent = useConsentStore()

useSeoMeta({
  title: 'Cookie policy',
  description: 'Every cookie and local storage key StreamBox uses, grouped by category.',
})
</script>

<template>
  <LegalPage title="Cookie policy" updated="August 2026">
    <p>
      We group storage into three categories. Essential storage is always active because the service
      cannot function without it; the other two are entirely your choice and can be changed at any
      time.
    </p>

    <h2>Essential</h2>
    <table>
      <thead><tr><th>Name</th><th>Purpose</th><th>Lifetime</th></tr></thead>
      <tbody>
        <tr><td><code>sb_refresh</code></td><td>Keeps you signed in. httpOnly, so scripts cannot read it</td><td>30 days, rotated on every use</td></tr>
        <tr><td><code>sb_csrf</code></td><td>Cross-site request forgery protection (double submit)</td><td>Matches the session</td></tr>
        <tr><td><code>sb_consent</code></td><td>Remembers this exact choice, so we do not ask again</td><td>180 days</td></tr>
        <tr><td><code>sb.session.id</code> (localStorage)</td><td>Random id used, as a salted hash, for ad frequency caps</td><td>Until you clear site data</td></tr>
        <tr><td><code>sb.autoplayNext</code> (localStorage)</td><td>Your autoplay preference in the player</td><td>Until you clear site data</td></tr>
      </tbody>
    </table>

    <h2>Analytics</h2>
    <p>
      First-party measurement only: which pages and titles are opened, and where playback stops. No
      third-party analytics script is loaded, and events are stored against a salted session hash
      rather than an identifier we can trace back to you. Declining analytics does not degrade the
      service.
    </p>

    <h2>Advertising</h2>
    <p>
      Allows us to request ads from our advertising partners and measure whether an ad was seen,
      completed, skipped or clicked. With this category off, no advertising script is loaded at all
      and the server does not even send an ad request; slots are simply left empty or filled with
      our own first-party promotions.
    </p>

    <h2>Change your choice</h2>
    <p>Your current choices:</p>
    <ul>
      <li>Analytics: <strong>{{ consent.analytics ? 'allowed' : 'off' }}</strong></li>
      <li>Advertising: <strong>{{ consent.advertising ? 'allowed' : 'off' }}</strong></li>
    </ul>
    <div class="not-prose">
      <SbButton @click="consent.openPreferences()">Manage cookie preferences</SbButton>
    </div>
  </LegalPage>
</template>
