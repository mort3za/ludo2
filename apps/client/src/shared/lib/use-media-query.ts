import { onScopeDispose, ref, type Ref } from "vue";

/** Reactive `matchMedia(query).matches`, cleaned up with the calling scope. */
export function useMediaQuery(query: string): Ref<boolean> {
  const media =
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query) : null;
  const matches = ref(media?.matches ?? false);
  const onChange = (e: MediaQueryListEvent) => (matches.value = e.matches);
  media?.addEventListener("change", onChange);
  onScopeDispose(() => media?.removeEventListener("change", onChange));
  return matches;
}
