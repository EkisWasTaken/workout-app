<script setup lang="ts">
/** The board the cards sit on. */
</script>

<template>
	<div class="glass-board">
		<div class="glass-grid"><slot /></div>
	</div>
</template>

<style>
/* Sized by the board, not the window. */
.glass-board { container-type: inline-size; margin-bottom: 16px; }
.glass-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: 146px; grid-auto-flow: dense; gap: 16px; }
</style>
