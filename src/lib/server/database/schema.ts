import { pgTable, text, integer, timestamp, boolean, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Users table
export const users = pgTable('users', {
	id: uuid('id').primaryKey().defaultRandom(),
	username: text('username').notNull().unique(),
	email: text('email').notNull().unique(),
	passwordHash: text('password_hash'),
	display_name: text('display_name'),
	created_at: timestamp('created_at').notNull().defaultNow()
});

// Sessions table for Lucia Auth
export const sessions = pgTable('sessions', {
	id: text('id').primaryKey(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at').notNull()
});

// Lyrics table for storing processed songs
export const lyrics = pgTable('lyrics', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	title: text('title').notNull(),
	artist: text('artist'),
	originalLyrics: text('original_lyrics').notNull(),
	processedData: text('processed_data').notNull(), // JSON string of analysis
	sourceLanguage: text('source_language').notNull(),
	targetLanguage: text('target_language').notNull(),
	isPublic: boolean('is_public').default(false),
	createdAt: timestamp('created_at').defaultNow(),
	updatedAt: timestamp('updated_at').defaultNow()
});

// Learning progress table
export const learningProgress = pgTable('learning_progress', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	lyricId: uuid('lyric_id')
		.notNull()
		.references(() => lyrics.id, { onDelete: 'cascade' }),
	practiceCount: integer('practice_count').default(0),
	lastPracticedAt: timestamp('last_practiced_at'),
	masteredWords: text('mastered_words'), // JSON array of mastered word indices
	createdAt: timestamp('created_at').defaultNow(),
	updatedAt: timestamp('updated_at').defaultNow()
});

// User preferences table
export const userPreferences = pgTable('user_preferences', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' })
		.unique(),
	preferredSourceLanguage: text('preferred_source_language').default('en'),
	preferredTargetLanguage: text('preferred_target_language').default('zh'),
	phoneticStyle: text('phonetic_style').default('ipa'), // 'ipa' or 'simplified'
	showPinyin: boolean('show_pinyin').default(true),
	autoSave: boolean('auto_save').default(true),
	defaultVoices: text('default_voices'), // 新增，存储JSON
	createdAt: timestamp('created_at').defaultNow(),
	updatedAt: timestamp('updated_at').defaultNow()
});

// 历史分析结果表
export const analyzedLyrics = pgTable('analyzed_lyrics', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: text('user_id'), // 允许匿名用户，使用文本类型
	title: text('title'),
	artist: text('artist'),
	lyrics: text('lyrics').notNull(),
	sourceLanguage: text('source_language').notNull(),
	targetLanguage: text('target_language').notNull(),
	analysisJson: text('analysis_json').notNull(), // JSON string
	isPublic: boolean('is_public').default(false),
	createdAt: timestamp('created_at').defaultNow()
});

// 单词语法分析表
export const wordGrammarAnalysis = pgTable('word_grammar_analysis', {
	id: uuid('id').primaryKey().defaultRandom(),
	word: text('word').notNull(),
	language: text('language').notNull(),
	partOfSpeech: text('part_of_speech'), // 词性
	grammarRules: text('grammar_rules'), // JSON string 存储语法规则
	examples: text('examples'), // JSON string 存储例句
	analysisJson: text('analysis_json').notNull(), // 完整的分析结果JSON
	createdAt: timestamp('created_at').defaultNow(),
	updatedAt: timestamp('updated_at').defaultNow()
});

// 录音表 - 存储用户录制的发音
export const recordings = pgTable('recordings', {
	id: uuid('id').primaryKey().defaultRandom(),
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	lyricId: uuid('lyric_id')
		.notNull()
		.references(() => analyzedLyrics.id, { onDelete: 'cascade' }),
	word: text('word'), // 单词录音时为单词，整句录音时为null
	lineNumber: integer('line_number'), // 行号，整句录音时使用
	audioData: text('audio_data').notNull(), // Base64编码的音频数据
	audioType: text('audio_type').notNull().default('audio/wav'), // 音频格式
	duration: integer('duration'), // 录音时长（毫秒）
	createdAt: timestamp('created_at').defaultNow(),
	updatedAt: timestamp('updated_at').defaultNow()
});

// Types derived from schema
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type Lyric = typeof lyrics.$inferSelect;
export type NewLyric = typeof lyrics.$inferInsert;
export type LearningProgress = typeof learningProgress.$inferSelect;
export type UserPreferences = typeof userPreferences.$inferSelect; 
export type AnalyzedLyric = typeof analyzedLyrics.$inferSelect;
export type NewAnalyzedLyric = typeof analyzedLyrics.$inferInsert;
export type WordGrammarAnalysis = typeof wordGrammarAnalysis.$inferSelect;
export type NewWordGrammarAnalysis = typeof wordGrammarAnalysis.$inferInsert;
export type Recording = typeof recordings.$inferSelect;
export type NewRecording = typeof recordings.$inferInsert; 