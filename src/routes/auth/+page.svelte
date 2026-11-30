<script lang="ts">
	import { goto } from '$app/navigation';

	let mode: 'login' | 'register' = 'login';
	let email = '';
	let username = '';
	let password = '';
	let error = '';
	let loading = false;

	function toggleMode() {
		mode = mode === 'login' ? 'register' : 'login';
		error = '';
	}

	async function submit() {
		if (loading) return;
		error = '';
		loading = true;

		try {
			const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
			const payload =
				mode === 'login' ? { email, password } : { email, username, password };

			const response = await fetch(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});

			const data = await response.json().catch(() => ({}));

			if (!response.ok) {
				error = data.error || (mode === 'login' ? '登录失败' : '注册失败');
				return;
			}

			await goto('/library', { invalidateAll: true });
		} catch {
			error = '网络错误，请稍后重试';
		} finally {
			loading = false;
		}
	}
</script>

<div class="max-w-sm mx-auto mt-10 p-6 bg-white border border-gray-200 rounded-lg shadow-sm">
	<h2 class="text-xl font-bold mb-4">{mode === 'login' ? '登录 singuage' : '注册 singuage'}</h2>

	<form on:submit|preventDefault={submit} class="space-y-3">
		<input
			class="form-input w-full"
			type="email"
			bind:value={email}
			placeholder="邮箱"
			autocomplete="email"
			required
		/>

		{#if mode === 'register'}
			<input
				class="form-input w-full"
				type="text"
				bind:value={username}
				placeholder="用户名"
				autocomplete="username"
				required
			/>
		{/if}

		<input
			class="form-input w-full"
			type="password"
			bind:value={password}
			placeholder="密码"
			autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
			required
		/>

		<button type="submit" class="btn-primary w-full" disabled={loading}>
			{mode === 'login' ? '登录' : '注册'}
		</button>
	</form>

	<button class="mt-3 w-full text-sm text-primary-600 hover:text-primary-700" on:click={toggleMode}>
		{mode === 'login' ? '没有账号？注册' : '已有账号？登录'}
	</button>

	{#if error}
		<div class="mt-3 text-sm text-red-500">{error}</div>
	{/if}
</div>
