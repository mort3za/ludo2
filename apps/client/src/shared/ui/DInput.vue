<script setup lang="ts">
defineProps<{
  modelValue?: string;
  placeholder?: string;
}>();

defineEmits<{
  "update:modelValue": [value: string];
}>();
</script>

<template>
  <input
    type="text"
    class="w-full h-12 rounded-field bg-fill px-3.5 text-body text-text-primary placeholder-text-faint outline-none border border-transparent transition-colors focus:border-focus"
    :value="modelValue"
    :placeholder="placeholder"
    @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
  />
</template>
