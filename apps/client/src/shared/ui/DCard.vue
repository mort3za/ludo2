<script setup lang="ts">
defineProps<{
  /** Strong glass for sheets and dialogs; the light glass is the default. */
  strong?: boolean;
}>();
</script>

<template>
  <div :class="['rounded-card', strong ? 'glass-strong' : 'glass']">
    <slot />
  </div>
</template>
