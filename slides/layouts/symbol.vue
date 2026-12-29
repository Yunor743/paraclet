<template>
  <div class="slidev-layout layout-symbol">
    <div class="symbol-text"><slot /></div>
    <figure class="symbol-figure">
      <img :src="$frontmatter.image" :alt="$frontmatter.alt || ''" />
      <figcaption v-if="$frontmatter.caption">{{ $frontmatter.caption }}</figcaption>
    </figure>
  </div>
</template>
