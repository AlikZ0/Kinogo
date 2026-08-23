<script setup lang="ts">
interface PolicyResponse {
  items: Array<{ id: string; slug: string; type: string; provider: string }>
  policy: {
    maxPrerollPerSession: number
    maxMidrollPerHour: number
    cooldownSeconds: number
    skipAfterSeconds: number | null
  }
}

const api = useApi()
const { data } = await useAsyncData('ad-policy', () =>
  api<PolicyResponse>('/ads/placements/list').catch(() => null),
)

useSeoMeta({
  title: 'Advertising',
  description:
    'How advertising works on StreamBox: which slots exist, how often ads appear, and how to opt out.',
})
</script>

<template>
  <LegalPage title="Advertising" updated="August 2026">
    <p>
      Advertising funds the free plan. We would rather explain it plainly than hide it, so this page
      documents every slot, the frequency limits enforced by the server, and how to turn it all off.
    </p>

    <h2>Where ads appear</h2>
    <ul>
      <li><strong>Banner</strong> — between content blocks on the home page, the catalogue and title pages. Never over the video.</li>
      <li><strong>Pre-roll</strong> — one short ad before playback starts.</li>
      <li><strong>Mid-roll</strong> — only inside long titles, spaced well apart.</li>
      <li><strong>Post-roll</strong> — after a title finishes, when enabled.</li>
      <li><strong>Native recommendation</strong> — a clearly labelled card in the catalogue.</li>
    </ul>

    <h2>How often</h2>
    <table v-if="data?.policy">
      <tbody>
        <tr><td>Pre-rolls per session</td><td>at most {{ data.policy.maxPrerollPerSession }}</td></tr>
        <tr><td>Mid-rolls per hour</td><td>at most {{ data.policy.maxMidrollPerHour }}</td></tr>
        <tr><td>Minimum gap between video ads</td><td>{{ Math.round(data.policy.cooldownSeconds / 60) }} minutes</td></tr>
        <tr>
          <td>Skippable after</td>
          <td>{{ data.policy.skipAfterSeconds === null ? 'not skippable' : `${data.policy.skipAfterSeconds} seconds` }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      These limits are enforced on the server, not in the browser, so they hold even if the page is
      manipulated. They are configuration values — an operator can tighten them, and a per-slot
      override can be stricter still.
    </p>

    <h2>What advertisers receive</h2>
    <p>
      When you allow the advertising category, our advertising partner's SDK runs in your browser and
      receives what it needs to serve and measure the ad. We do not send it your email address, your
      account id or your watch history. Where consent for personalisation is missing, ad requests are
      made in non-personalised mode.
    </p>

    <h2>Turning ads off</h2>
    <ul>
      <li>Decline the advertising category — no ad request is made and no ad script is loaded.</li>
      <li>Or take <NuxtLink to="/premium">Premium</NuxtLink>, which is ad-free by design: the server does not request an ad for a Premium account at all.</li>
    </ul>

    <h2>What we measure</h2>
    <p>
      For each ad we record the request, whether it loaded, whether it was actually visible, its
      start, quartile progress, completion, skip, click and any error. It is stored against a salted
      session hash, and against your account id only if you consented to advertising.
    </p>
  </LegalPage>
</template>
