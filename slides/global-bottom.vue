<template>
  <div v-if="!['cover', 'section', 'end'].includes($slidev.nav.currentLayout)" class="page-mark">
    PARACLET · {{ $slidev.nav.currentPage }} / {{ $slidev.nav.total }}
  </div>
</template>
