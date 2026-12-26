<div align="center">
  <img src="src/assets/images/animefrontier_logo_1794666684740.jpg" alt="AnimeFrontier Logo" width="110" style="border-radius: 22px;" />
  <h1>ANIMEFRONTIER</h1>
  <p><strong>Elite Anime Discovery Portal — Live Catalog, Franchise Season Guides, Trailers, Official Stream Links &amp; Frontier's AI Assistant</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Vite-6.3-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Express-5.3-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-CDN-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Gemini_AI-Powered-FF4B2B?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Gemini AI" />
    <img src="https://img.shields.io/badge/Netlify-Functions_Ready-00C7B7?style=for-the-badge&logo=netlify&logoColor=white" alt="Netlify Ready" />
  </p>
</div>

---

## Overview

**AnimeFrontier** is a sleek, responsive anime discovery web application built with Vite, Express, and Netlify Serverless Functions. It combines live anime metadata from **AniList GraphQL** and **Jikan (MyAnimeList)** with server-side **Gemini AI chat**, **YouTube trailer lookup**, and **Telegram support forwarding** — all without exposing API keys in client-side code.

---

## Features

- **Cinematic Intro & Responsive Dark/Light Theme**
  - Smooth obsidian/crimson opening splash animation (`prefers-reduced-motion` aware) and persistent Light/Dark theme toggle.
- **Live Discovery Sections**
  - **Spotlight Hero Carousel**: Auto-rotating featured anime showcase with synopsis, scores, trailer launch, and quick details.
  - **Trending Now**: Filter live trending catalog by **All**, **TV Series**, or **Movies**.
  - **Popular Series & Featured Movies**: High-contrast poster grids and widescreen cinema cards with smart fallbacks.
  - **Instant Search Overlay**: Fast keyboard-friendly search across titles, genres, and movies.
- **Accurate Details Page (Seasons, Characters & Streaming)**
  - **Real Franchise Season Chains**: Resolves prequel/sequel TV seasons in chronological order via AniList relations with accurate episode counts, ongoing airing progress (`+ Aired`), and clickable season switching.
  - **Characters & Voice Cast**: Browse main/supporting characters and Japanese voice actors with an interactive character bio modal.
  - **Where to Stream**: Direct links to official streaming platforms (Crunchyroll, Netflix, Hulu, Prime Video, HIDIVE, Disney+, etc.) plus MyAnimeList.
- **Official Trailer Modal**
  - Plays embedded trailers from AniList/Jikan metadata first, with a secure server-side `/api/trailer` YouTube search fallback.
- **Watchlist ("My Picks") & Watch History**
  - Save favorite anime locally, view recent trailers/details opened, and manage local profile preferences.
- **Frontier's AI Assistant**
  - Built-in animated chat widget backed by Gemini via `/api/ai/chat` for recommendations, watch orders, and spoiler-free summaries (English & Hinglish friendly).
- **Telegram Support Integration**
  - Contact/support form sends user inquiries directly to your Telegram bot through `/api/support`.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (`ES Modules`), Tailwind CSS, Font Awesome |
| **Anime Data APIs** | AniList GraphQL API, Jikan REST API (v4) |
| **Dev & Node Server** | Vite `6`, Express `5`, Node.js (`server.ts`) |
| **Serverless Deploy** | Netlify Functions (`netlify/functions/*.ts`) + `netlify.toml` redirects |
| **AI & Integrations** | Google GenAI SDK (`@google/genai`), YouTube Data API v3, Telegram Bot API |

---

## Project Structure

```text
.
├── index.html                  # Main SPA entry, modals, details overlay & AI chat widget
├── script.js                   # Catalog fetching, season chain resolver, UI & state logic
├── style.css                   # Custom animations, intro splash, cards & chat FAB styles
├── server.ts                   # Express server + Vite middleware + /api/* routes (local/Node)
├── vite.config.js              # Vite build config + static asset copying to dist/
├── netlify.toml                # Netlify build config & /api/* -> /.netlify/functions/* redirects
├── netlify/
│   └── functions/
│       ├── ai-chat.ts          # Serverless Gemini AI chat handler
│       ├── support.ts          # Serverless Telegram Bot support forwarder
│       └── trailer.ts          # Serverless YouTube Data API v3 trailer proxy
├── src/
│   └── assets/images/          # Custom AnimeFrontier brand emblem
├── .env.example                # Environment variable template
└── package.json                # Dependencies & scripts
```

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js 20+** (Node 22+ recommended for native TypeScript stripping in `node server.ts`)
- **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```bash
cp .env.example .env
```

| Variable | Required For | How to Get |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Frontier's AI Chatbot (`/api/ai/chat`) | [Google AI Studio](https://aistudio.google.com/) |
| `YOUTUBE_API_KEY` | YouTube fallback trailer search (`/api/trailer`) | [Google Cloud Console](https://console.cloud.google.com/) (YouTube Data API v3) |
| `TELEGRAM_BOT_TOKEN` | Support form delivery (`/api/support`) | Create a bot via `@BotFather` on Telegram |
| `TELEGRAM_CHAT_ID` | Target chat/group for support messages | Get your ID via `@userinfobot` (start your bot first) |

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Production Build
```bash
npm run build
npm start
```

---

## Deploying to Netlify

This repository is pre-configured for Netlify via `netlify.toml` and `netlify/functions/`.

1. Push this repository to **GitHub**.
2. In **Netlify**, click **Add new site → Import an existing project** and select your repo.
3. Build settings are auto-detected from `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
4. Go to **Site configuration → Environment variables** and add:
   - `GEMINI_API_KEY`
   - `YOUTUBE_API_KEY`
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
5. Trigger a deploy — all `/api/*` endpoints automatically route to Netlify Functions:
   - `POST /api/ai/chat` → `/.netlify/functions/ai-chat`
   - `POST /api/support` → `/.netlify/functions/support`
   - `GET /api/trailer` → `/.netlify/functions/trailer`

---

## Security Notes

- All third-party secrets (`GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) stay strictly server-side inside `server.ts` and `netlify/functions/`.
- Never commit `.env` files to GitHub (`.gitignore` excludes `.env*`, `node_modules/`, `dist/`, and `.netlify/`).
- Watchlist, watch history, and local profile preferences are stored in the visitor's browser `localStorage`.

---

<div align="center">
  Made with passion for anime fans · <strong>AnimeFrontier</strong>
</div>
