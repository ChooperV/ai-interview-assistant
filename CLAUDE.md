# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

AI Interview Assistant — a Chinese-language interview preparation app built with Next.js (App Router), Prisma/SQLite, and multiple AI models via OpenAI-compatible APIs (Poe, MiniMax, etc.). Single-user local app with no authentication; API keys are stored in the local SQLite database (server-side only, never sent to the browser).

## Commands

```bash
npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build
npm run lint         # ESLint
npx prisma db push   # Apply schema changes to SQLite database
npx prisma generate  # Regenerate Prisma client after schema changes
```

After `npm install`, `patch-package` runs automatically to apply patches in `/patches/`.

## Architecture

### Tech Stack
- **Next.js 16** (App Router) + React 19 + TypeScript
- **Prisma** with BetterSqlite3 adapter → `prisma/dev.db`
- **Vercel AI SDK** (`ai`, `@ai-sdk/react`, `@ai-sdk/openai-compatible`) for streaming chat
- **Shadcn UI** (New York style) + Tailwind CSS v4 + Radix primitives
- **Tiptap** rich text editor for interview input

### Key Directories
- `app/` — Pages, API routes, and server actions
- `app/actions.ts` — Server actions for questions, resume, JD, and AI-powered features
- `app/ai-config-actions.ts` — Server actions for AI model config CRUD (stored in DB)
- `app/api/chat/route.ts` — Streaming chat endpoint using `streamText`
- `app/api/parse-resume/route.ts` — PDF resume parsing endpoint
- `components/ui/` — Shadcn UI primitives
- `components/ai-model-selector.tsx` — Shared model selector dropdown
- `lib/db.ts` — Prisma client singleton (global cache pattern)
- `lib/interview-session.ts` — localStorage-based interview session persistence
- `prompts/` — Prompt templates (mock-interview, resume-questions, interview-report, jd-parse, voice-transcript)
- `prisma/schema.prisma` — Models: `Question`, `Resume`, `JobDescription`, `AIModelConfig`

### Data Flow
- **Questions**: Manual entry or AI-generated from parsed resume → stored in SQLite via Prisma
- **Interview**: User selects question → Interview Room streams chat via `/api/chat` using `useChat` hook → session persisted in localStorage → AI generates STAR-format report on completion
- **AI Config**: Multi-model configs stored in SQLite (`AIModelConfig` table). Client components only pass `configId` to server actions/API routes; the server reads the full config (including API key) from the database. API keys never leave the server.
- **JD (Job Description)**: Upload screenshot → AI parses to structured text → stored in DB → used to customize interview prompts

### AI Integration
The app uses `@ai-sdk/openai-compatible` to connect to any OpenAI-compatible API (Poe, MiniMax, etc.). Three difficulty levels (low/medium/high) control the interviewer persona via different system prompts in `prompts/mock-interview/`. A patch is applied to `@ai-sdk/openai-compatible` — see `patches/`.

## Conventions

- Path alias: `@/*` maps to project root
- UI language is Chinese throughout the app
- Server components by default; `"use client"` only for interactive components
- Prisma client output is generated to `lib/generated/prisma/` (gitignored)
- Database file lives at `prisma/dev.db`
- AI config CRUD lives in `app/ai-config-actions.ts`, separate from `app/actions.ts`
- Client components use `configId: string` to reference AI configs, never the full config object
