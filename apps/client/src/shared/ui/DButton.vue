<script setup lang="ts">
defineProps<{
  /** primary = the one accent action; quiet = glass; ok = soft success (a toggled state). */
  variant?: "primary" | "quiet" | "ok";
  disabled?: boolean;
}>();
</script>

<template>
  <button :class="['d-btn', `d-btn--${variant ?? 'primary'}`]" :disabled="disabled">
    <slot />
  </button>
</template>
