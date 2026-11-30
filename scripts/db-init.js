#!/usr/bin/env node
// Idempotent PostgreSQL bootstrap for singuage.
// Creates every table declared in src/lib/server/database/schema.ts so a cold
// container can start against an empty database without drizzle-kit.
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

export const DEFAULT_DATABASE_URL = 'postgresql://localhost:5432/singuage';

/** Minimal .env loader: never overrides variables already present in the environment. */
export function loadEnvFile(path = join(process.cwd(), '.env')) {
	if (!existsSync(path)) return;

	const content = readFileSync(path, 'utf8');
	for (const line of content.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;

		const eq = trimmed.indexOf('=');
		if (eq <= 0) continue;

		const key = trimmed.slice(0, eq).trim();
		let value = trimmed.slice(eq + 1).trim();
		value = value.replace(/^["']|["']$/g, '');

		if (key && process.env[key] === undefined) {
			process.env[key] = value;
		}
	}
}

export const INIT_STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS "users" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"username" text NOT NULL,
		"email" text NOT NULL,
		"password_hash" text,
		"display_name" text,
		"created_at" timestamp NOT NULL DEFAULT now(),
		CONSTRAINT "users_username_unique" UNIQUE("username"),
		CONSTRAINT "users_email_unique" UNIQUE("email")
	)`,
	`CREATE TABLE IF NOT EXISTS "sessions" (
		"id" text PRIMARY KEY NOT NULL,
		"user_id" uuid NOT NULL,
		"expires_at" timestamp NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS "lyrics" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"user_id" uuid NOT NULL,
		"title" text NOT NULL,
		"artist" text,
		"original_lyrics" text NOT NULL,
		"processed_data" text NOT NULL,
		"source_language" text NOT NULL,
		"target_language" text NOT NULL,
		"is_public" boolean DEFAULT false,
		"created_at" timestamp DEFAULT now(),
		"updated_at" timestamp DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS "learning_progress" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"user_id" uuid NOT NULL,
		"lyric_id" uuid NOT NULL,
		"practice_count" integer DEFAULT 0,
		"last_practiced_at" timestamp,
		"mastered_words" text,
		"created_at" timestamp DEFAULT now(),
		"updated_at" timestamp DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS "user_preferences" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"user_id" uuid NOT NULL,
		"preferred_source_language" text DEFAULT 'en',
		"preferred_target_language" text DEFAULT 'zh',
		"phonetic_style" text DEFAULT 'ipa',
		"show_pinyin" boolean DEFAULT true,
		"auto_save" boolean DEFAULT true,
		"default_voices" text,
		"created_at" timestamp DEFAULT now(),
		"updated_at" timestamp DEFAULT now(),
		CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
	)`,
	`CREATE TABLE IF NOT EXISTS "analyzed_lyrics" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"user_id" text,
		"title" text,
		"artist" text,
		"lyrics" text NOT NULL,
		"source_language" text NOT NULL,
		"target_language" text NOT NULL,
		"analysis_json" text NOT NULL,
		"is_public" boolean DEFAULT false,
		"created_at" timestamp DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS "word_grammar_analysis" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"word" text NOT NULL,
		"language" text NOT NULL,
		"part_of_speech" text,
		"grammar_rules" text,
		"examples" text,
		"analysis_json" text NOT NULL,
		"created_at" timestamp DEFAULT now(),
		"updated_at" timestamp DEFAULT now()
	)`,
	`CREATE TABLE IF NOT EXISTS "recordings" (
		"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
		"user_id" uuid NOT NULL,
		"lyric_id" uuid NOT NULL,
		"word" text,
		"line_number" integer,
		"audio_data" text NOT NULL,
		"audio_type" text DEFAULT 'audio/wav' NOT NULL,
		"duration" integer,
		"created_at" timestamp DEFAULT now(),
		"updated_at" timestamp DEFAULT now()
	)`,
	// Columns added after the original tables; harmless on fresh databases.
	`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text`,
	`ALTER TABLE "user_preferences" ADD COLUMN IF NOT EXISTS "default_voices" text`,
	`ALTER TABLE "analyzed_lyrics" ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT false`,
	// Foreign keys (skip if already present).
	`DO $$ BEGIN
		ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "lyrics" ADD CONSTRAINT "lyrics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "learning_progress" ADD CONSTRAINT "learning_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "learning_progress" ADD CONSTRAINT "learning_progress_lyric_id_lyrics_id_fk" FOREIGN KEY ("lyric_id") REFERENCES "public"."lyrics"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "recordings" ADD CONSTRAINT "recordings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`,
	`DO $$ BEGIN
		ALTER TABLE "recordings" ADD CONSTRAINT "recordings_lyric_id_analyzed_lyrics_id_fk" FOREIGN KEY ("lyric_id") REFERENCES "public"."analyzed_lyrics"("id") ON DELETE cascade ON UPDATE no action;
	EXCEPTION WHEN duplicate_object THEN null; END $$`
];

/**
 * Run every bootstrap statement sequentially. Each statement is a single query.
 * @param {any} sql postgres.js client
 */
export async function initDatabase(sql) {
	for (const statement of INIT_STATEMENTS) {
		await sql.unsafe(statement);
	}
}

export function getDatabaseUrl() {
	return process.env.DATABASE_URL || DEFAULT_DATABASE_URL;
}

/**
 * Bootstrap with a short retry loop so a cold container start survives
 * PostgreSQL still warming up (e.g. Coolify/docker-compose).
 * @param {() => any} [createClient]
 * @param {{ attempts?: number, delayMs?: number }} [options]
 */
export async function initDatabaseWithRetry(
	createClient = () => postgres(getDatabaseUrl(), { max: 1, onnotice: () => {} }),
	{ attempts = 5, delayMs = 2000 } = {}
) {
	for (let attempt = 1; ; attempt++) {
		const sql = createClient();
		let failure;
		try {
			await initDatabase(sql);
		} catch (error) {
			failure = error;
		}
		await sql.end({ timeout: 1 }).catch(() => {});

		if (!failure) return;
		if (attempt >= attempts) throw failure;

		console.warn(`⏳ Database not ready (attempt ${attempt}/${attempts}); retrying in ${delayMs}ms`);
		await new Promise((resolve) => setTimeout(resolve, delayMs));
	}
}

async function main() {
	loadEnvFile();
	await initDatabaseWithRetry();
	console.log('✅ singuage database schema ready');
}

const invokedDirectly =
	process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
	main().catch((error) => {
		console.error('❌ Database init failed:', error.message);
		process.exit(1);
	});
}
