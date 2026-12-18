<script setup lang="ts">
import { withBase } from "vitepress";
const gate = withBase("/privacy/anonymity-gate");
</script>

<template>
  <div class="up-banner" role="note">
    <span class="up-banner-dot" aria-hidden="true" />
    <span class="up-banner-long">
      Underpass runs on BNB Chain mainnet and is new. Start with small amounts, and read
      <a :href="gate">how long a bridge takes</a> before you begin.
    </span>
    <span class="up-banner-short">
      New on mainnet. Start small. <a :href="gate">How long it takes</a>
    </span>
  </div>
</template>
