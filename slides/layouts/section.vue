<template>
  <div class="slidev-layout layout-section">
    <div class="halo-lines" />
    <div class="section-number">{{ $frontmatter.number }}</div>
    <div class="section-text"><slot /></div>
    <div class="thorns section-thorns" />
  </div>
</template>
