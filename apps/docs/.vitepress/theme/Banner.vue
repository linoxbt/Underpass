<script setup lang="ts">
import { withBase } from "vitepress";
const wait = withBase("/privacy/anonymity-wait");
</script>

<template>
  <div class="up-banner" role="note">
    <span class="up-banner-dot" aria-hidden="true" />
    <span class="up-banner-long">
      Underpass runs on BNB Chain mainnet and is new. Start with small amounts, and read
      <a :href="wait">how long a bridge takes</a> before you begin.
    </span>
    <span class="up-banner-short">
      New on mainnet. Start small. <a :href="wait">How long it takes</a>
    </span>
  </div>
</template>
