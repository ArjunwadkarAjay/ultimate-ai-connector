<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

/** Accent colours a reader can pick; the first is the site default. */
const ACCENTS = [
    { id: 'emerald', label: 'Emerald', swatch: '#0d9488' },
    { id: 'indigo', label: 'Indigo', swatch: '#4f46e5' },
    { id: 'blue', label: 'Blue', swatch: '#2563eb' },
    { id: 'violet', label: 'Violet', swatch: '#7c3aed' },
    { id: 'rose', label: 'Rose', swatch: '#e11d48' },
    { id: 'amber', label: 'Amber', swatch: '#d97706' },
    { id: 'slate', label: 'Slate', swatch: '#475569' },
];
const KEY = 'uac-docs-accent';

const open = ref(false);
const current = ref('emerald');
const root = ref<HTMLElement>();

function choose(id: string) {
    current.value = id;
    if (id === 'emerald') delete document.documentElement.dataset.accent;
    else document.documentElement.dataset.accent = id;
    try {
        if (id === 'emerald') localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, id);
    } catch {
        // Storage blocked: the choice lasts for this page only.
    }
    open.value = false;
}

function onDocumentClick(event: MouseEvent) {
    if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false;
}

function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') open.value = false;
}

onMounted(() => {
    current.value = document.documentElement.dataset.accent ?? 'emerald';
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('keydown', onKey);
});
</script>

<template>
    <div ref="root" class="accent-picker">
        <button
            type="button"
            class="accent-trigger"
            aria-label="Change accent colour"
            :aria-expanded="open"
            aria-haspopup="true"
            data-testid="accent-trigger"
            @click="open = !open"
        >
            <span class="accent-dot" />
        </button>
        <div v-if="open" class="accent-menu" role="menu" aria-label="Accent colour">
            <button
                v-for="accent in ACCENTS"
                :key="accent.id"
                type="button"
                role="menuitemradio"
                class="accent-option"
                :aria-checked="current === accent.id"
                :data-accent-option="accent.id"
                @click="choose(accent.id)"
            >
                <span class="accent-swatch" :style="{ background: accent.swatch }" />
                {{ accent.label }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.accent-picker {
    position: relative;
    display: flex;
    align-items: center;
    margin-left: 8px;
}
.accent-trigger {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    transition: background-color 0.2s;
}
.accent-trigger:hover,
.accent-trigger:focus-visible {
    background: var(--vp-c-default-soft);
}
.accent-dot {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: conic-gradient(var(--vp-c-brand-1), var(--vp-c-brand-3), var(--vp-c-brand-1));
    box-shadow: 0 0 0 2px var(--vp-c-bg), 0 0 0 3px var(--vp-c-brand-1);
}
.accent-menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 30;
    min-width: 160px;
    padding: 6px;
    border: 1px solid var(--vp-c-divider);
    border-radius: 12px;
    background: var(--vp-c-bg-elv);
    box-shadow: var(--vp-shadow-3);
}
.accent-option {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 6px 10px;
    border-radius: 8px;
    font-size: 14px;
    color: var(--vp-c-text-1);
    text-align: left;
}
.accent-option:hover,
.accent-option:focus-visible {
    background: var(--vp-c-default-soft);
}
.accent-option[aria-checked='true'] {
    font-weight: 600;
    color: var(--vp-c-brand-1);
}
.accent-swatch {
    width: 14px;
    height: 14px;
    border-radius: 50%;
}
</style>
