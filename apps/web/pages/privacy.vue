<script setup lang="ts">
useSeoMeta({
  title: 'Privacy policy',
  description:
    'What StreamBox stores, why, how long for, and the choices you have over analytics and advertising.',
})
</script>

<template>
  <LegalPage title="Privacy policy" updated="August 2026">
    <p>
      StreamBox is built to collect as little personal data as it can while still working as a
      streaming service. This page describes exactly what is stored and what you control.
    </p>

    <h2>What we store</h2>
    <table>
      <thead>
        <tr><th>Data</th><th>Why</th><th>Kept for</th></tr>
      </thead>
      <tbody>
        <tr><td>Email address</td><td>Identifies your account, password resets, service notices</td><td>Until you delete the account</td></tr>
        <tr><td>Password hash (Argon2id)</td><td>Sign-in. The password itself is never stored or recoverable</td><td>Until changed or deleted</td></tr>
        <tr><td>Display name (optional)</td><td>Shown in the interface</td><td>Until you clear it</td></tr>
        <tr><td>Watch progress</td><td>Resume playback and build the "continue watching" row</td><td>Until you clear your history</td></tr>
        <tr><td>Favourites</td><td>Your saved list</td><td>Until you remove them</td></tr>
        <tr><td>Subscription status</td><td>Decides whether you see ads and which quality you can stream</td><td>Legally required retention for billing records</td></tr>
        <tr><td>Session hash</td><td>Salted hash of a random browser id. Used for ad frequency capping and analytics</td><td>Rolling, capped by the analytics retention window</td></tr>
        <tr><td>IP hash</td><td>Salted hash only. Rate limiting, abuse prevention, audit trail</td><td>Short-lived</td></tr>
      </tbody>
    </table>

    <p>
      We do <strong>not</strong> store raw IP addresses, raw user-agent strings, or any device
      identifier alongside your activity. Those values are hashed with a server-side salt before
      they touch the database, which is what makes our telemetry pseudonymous.
    </p>

    <h2>Analytics</h2>
    <p>
      Analytics is first-party: events are written to our own database and never forwarded to an
      advertising platform. If you decline analytics, we still count aggregate events (for example
      "a title was opened") but strip every field that could link the event back to you or your
      session.
    </p>

    <h2>Advertising</h2>
    <p>
      The free plan is funded by advertising. No advertising SDK is loaded and no ad request is made
      until you allow the advertising category in
      <NuxtLink to="/cookie-policy">cookie preferences</NuxtLink>. When you allow it, our advertising
      partner receives what its SDK needs to serve and measure an ad; we do not send them your email
      address or your watch history. Premium accounts see no advertising at all and no ad request is
      made for them. Details on the <NuxtLink to="/advertising">advertising page</NuxtLink>.
    </p>

    <h2>Cookies</h2>
    <p>
      See the <NuxtLink to="/cookie-policy">cookie policy</NuxtLink> for the full list. In short:
      a sign-in cookie, a CSRF cookie and a cookie recording your consent choice are essential;
      anything else depends on your choices.
    </p>

    <h2>Your rights</h2>
    <ul>
      <li>Access and export: ask us for a copy of your account data.</li>
      <li>Correction: change your display name and email from your account page.</li>
      <li>Deletion: deleting your account removes your profile, history and favourites.</li>
      <li>Withdraw consent: change or revoke analytics and advertising consent at any time from the footer.</li>
      <li>Object and restrict: contact us and we will explain the legal basis we rely on.</li>
    </ul>

    <h2>Sharing</h2>
    <p>
      Data is shared only with the service providers needed to run the platform: our hosting and
      database provider, our video delivery provider, our payment provider (which handles card data
      directly — we never see it), and our advertising partner where you have consented.
    </p>

    <h2>Children</h2>
    <p>
      Accounts are not intended for children under the age at which consent is valid in your
      country. Age ratings are shown on every title so guardians can make informed choices.
    </p>

    <h2>Contact</h2>
    <p>Data protection enquiries: <a href="mailto:privacy@streambox.local">privacy@streambox.local</a></p>
  </LegalPage>
</template>
