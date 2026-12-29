<template>
  <div class="slidev-layout layout-symbol">
    <div class="symbol-text"><slot /></div>
    <figure class="symbol-figure">
      <img :src="asset($frontmatter.image)" :alt="$frontmatter.alt || ''" />
      <figcaption v-if="$frontmatter.caption">{{ $frontmatter.caption }}</figcaption>
    </figure>
  </div>
</template>

<script setup lang="ts">
// Paths from the front matter (/img/...) follow the build's base, so the
// built deck also works from a subfolder or a file.
const asset = (path: string) => import.meta.env.BASE_URL + String(path || '').replace(/^\//, '')
</script>
