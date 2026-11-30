<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';

	onMount(async () => {
		await fetch('/api/auth/logout', { method: 'POST' });
		await goto('/auth', { invalidateAll: true });
	});
</script>

<p>正在登出...</p>
