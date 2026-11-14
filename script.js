// ==================== STATE & STORAGE ====================

const JIKAN_API = "https://api.jikan.moe/v4";
const ANILIST_API = "https://graphql.anilist.co";

let currentUser = null;
let heroSlides = [];
let currentHeroSlide = 0;
let heroAutoSlideInterval = null;
let trendingItems = [];
let trendingByFormat = { all: null, TV: null, Movie: null };
let activeTrendingFilter = 'all';
let trailerLanguage = localStorage.getItem('frontier_trailer_lang') || 'en';
let watchlist = [];
try {
    watchlist = JSON.parse(localStorage.getItem('frontier_watchlist_pro') || '[]');
    if (!Array.isArray(watchlist)) watchlist = [];
} catch {
    watchlist = [];
}

let watchHistory = [];
try {
    watchHistory = JSON.parse(localStorage.getItem('frontier_watch_history') || '[]');
    if (!Array.isArray(watchHistory)) watchHistory = [];
} catch {
    watchHistory = [];
}

const animeCache = new Map();
const animeDetailsCache = new Map();
const anilistIdMap = new Map();
const seasonChainCache = new Map();
let jikanCooldownUntil = 0;
let currentAnimeId = null;
let currentAnimeTitle = "";

let aiChatHistory = [];
let isAiLoading = false;
let lastFailedAIMessage = "";

// ==================== SAFE ESCAPING & FALLBACK GRAPHICS ====================

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeAttrArg(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/[\r\n]+/g, ' ')
        .trim();
}

function getFallbackPosterSvg(label = 'AnimeFrontier') {
    const safeLabel = String(label || 'Anime').slice(0, 22).replace(/[<>&"']/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#18181b"/><stop offset="100%" stop-color="#27272a"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/><circle cx="200" cy="260" r="36" fill="#ff4b2b" fill-opacity="0.2" stroke="#ff4b2b" stroke-width="2"/><polygon points="192,245 192,275 218,260" fill="#ff4b2b"/><text x="200" y="335" text-anchor="middle" fill="#a1a1aa" font-family="sans-serif" font-size="16" font-weight="600">${safeLabel}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function formatDisplayTitle(title) {
    if (!title) return 'Episode';
    const cleaned = String(title)
        .replace(/undefined/gi, '')
        .replace(/\s*-\s*$/g, '')
        .replace(/^\s*-\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned || cleaned === '-') return 'Episode';
    return cleaned;
}

function cleanEpisodeTitle(title) {
    return formatDisplayTitle(title);
}

function getSafeTitle(title) {
    return escapeAttrArg(formatDisplayTitle(title));
}

function getEnglishTitle(anime) {
    if (!anime) return 'Anime';
    const englishMap = {
        'Kimetsu no Yaiba': 'Demon Slayer',
        'Boku no Hero Academia': 'My Hero Academia',
        'Shingeki no Kyojin': 'Attack on Titan',
        'Naruto': 'Naruto',
        'Jujutsu Kaisen': 'Jujutsu Kaisen',
        'Solo Leveling': 'Solo Leveling',
        'Dragon Ball Z': 'Dragon Ball Z',
        'One Piece': 'One Piece',
        'Death Note': 'Death Note',
        'Fullmetal Alchemist: Brotherhood': 'Fullmetal Alchemist: Brotherhood',
        'Hunter x Hunter': 'Hunter x Hunter',
        'Tokyo Ghoul': 'Tokyo Ghoul'
    };

    const title = anime.title || '';
    for (const [jp, en] of Object.entries(englishMap)) {
        if (title === jp || title.includes(jp)) return en;
    }
    if (anime.title_english && anime.title_english.trim()) {
        return anime.title_english.trim();
    }
    return title || 'Anime';
}

function showToast(message, isSuccess = true) {
    document.querySelectorAll('.toast').forEach((el) => el.remove());
    const toast = document.createElement('div');
    toast.className = `toast ${isSuccess ? 'bg-emerald-600' : 'bg-red-600'}`;
    toast.innerHTML = `
        <div class="flex items-center gap-2">
            <i class="fas ${isSuccess ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
            <span>${escapeHtml(message)}</span>
        </div>
    `;
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.2s ease';
        setTimeout(() => toast.remove(), 220);
    }, 2400);
}

// ==================== THEME & NAVIGATION ====================

function initThemeToggle() {
    const themeToggle = document.getElementById('themeToggle');
    const themeIcon = document.getElementById('themeIcon');
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDarkInitially = savedTheme ? savedTheme === 'dark' : prefersDark || document.documentElement.classList.contains('dark');

    document.documentElement.classList.toggle('dark', isDarkInitially);
    if (themeIcon) {
        themeIcon.className = isDarkInitially ? 'fas fa-sun text-sm' : 'fas fa-moon text-sm';
    }

    if (themeToggle) {
        themeToggle.onclick = () => {
            const isDark = document.documentElement.classList.toggle('dark');
            if (themeIcon) {
                themeIcon.className = isDark ? 'fas fa-sun text-sm' : 'fas fa-moon text-sm';
            }
            localStorage.setItem('theme', isDark ? 'dark' : 'light');
        };
    }
}

function scrollToWatchlist(event) {
    if (event) event.preventDefault();
    const section = document.getElementById('watchlistSection');
    if (!section) return;
    if (section.classList.contains('hidden')) {
        section.classList.remove('hidden');
        renderWatchlist();
    }
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function initSectionNavLinks() {
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
        const href = link.getAttribute('href');
        if (!href || href === '#' || href === '#watchlistSection') return;
        link.addEventListener('click', (e) => {
            const target = document.querySelector(href);
            if (!target) return;
            e.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });
}

// ==================== USER ACCOUNT, SETTINGS & WATCH HISTORY ====================

function updateProfileUI() {
    const profileSection = document.getElementById('profileSection');
    const authBtn = document.getElementById('authBtn');
    const profileIcon = document.getElementById('profileIcon');
    const profileName = document.getElementById('profileName');
    const profileEmail = document.getElementById('profileEmail');

    if (currentUser) {
        if (profileSection) profileSection.classList.remove('hidden');
        if (authBtn) authBtn.classList.add('hidden');
        if (profileIcon) profileIcon.textContent = (currentUser.name || 'U').charAt(0).toUpperCase();
        if (profileName) profileName.textContent = currentUser.name || 'Member';
        if (profileEmail) profileEmail.textContent = currentUser.email || 'Signed in locally';
    } else {
        if (profileSection) profileSection.classList.add('hidden');
        if (authBtn) authBtn.classList.remove('hidden');
        closeProfileMenu();
    }
}

function toggleProfileMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('profileMenu');
    if (menu) menu.classList.toggle('hidden');
}

function closeProfileMenu() {
    const menu = document.getElementById('profileMenu');
    if (menu) menu.classList.add('hidden');
}

function loginUser(userData, remember = true, silent = false) {
    currentUser = {
        name: userData.name,
        email: userData.email || '',
        loginTime: userData.loginTime || new Date().toISOString()
    };

    const serialized = JSON.stringify(currentUser);
    if (remember) {
        localStorage.setItem('frontier_user', serialized);
        sessionStorage.removeItem('frontier_user_session');
    } else {
        sessionStorage.setItem('frontier_user_session', serialized);
        localStorage.removeItem('frontier_user');
    }

    updateProfileUI();
    closeLogin();
    if (!silent) {
        showToast(`Welcome, ${currentUser.name}!`, true);
    }
}

function logout() {
    currentUser = null;
    localStorage.removeItem('frontier_user');
    sessionStorage.removeItem('frontier_user_session');
    updateProfileUI();
    showToast('Signed out', true);
}

function openLogin() {
    const modal = document.getElementById('loginModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    setTimeout(() => document.getElementById('loginName')?.focus(), 50);
}

function closeLogin() {
    const modal = document.getElementById('loginModal');
    if (!modal) return;
    modal.classList.add('hidden');
    syncBodyScrollLock();
}

function openProfileSettings() {
    closeProfileMenu();
    const modal = document.getElementById('profileSettingsModal');
    if (!modal) return;
    document.getElementById('settingsName').value = currentUser?.name || '';
    document.getElementById('settingsEmail').value = currentUser?.email || '';
    document.getElementById('settingsLanguage').value = trailerLanguage || 'en';
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
}

function closeProfileSettings() {
    document.getElementById('profileSettingsModal')?.classList.add('hidden');
    syncBodyScrollLock();
}

function recordWatchHistory(entry) {
    if (!entry || !entry.title) return;
    const item = {
        id: entry.id || null,
        title: entry.title,
        img: entry.img || '',
        action: entry.action || 'Viewed',
        time: new Date().toISOString()
    };
    watchHistory = [item, ...watchHistory.filter((h) => !(h.id === item.id && h.action === item.action))].slice(0, 30);
    localStorage.setItem('frontier_watch_history', JSON.stringify(watchHistory));
}

function viewWatchHistory() {
    closeProfileMenu();
    const modal = document.getElementById('watchHistoryModal');
    const listEl = document.getElementById('watchHistoryList');
    if (!modal || !listEl) return;

    if (watchHistory.length === 0) {
        listEl.innerHTML = `
            <div class="py-12 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
                <i class="fas fa-history text-3xl text-zinc-400 mb-3"></i>
                <p class="text-sm font-semibold text-zinc-700 dark:text-zinc-300">No watch history yet</p>
                <p class="text-xs text-zinc-500 mt-1">Trailers, episodes, and titles you open will appear here.</p>
            </div>
        `;
    } else {
        listEl.innerHTML = watchHistory.map((item) => {
            const safeImg = item.img || getFallbackPosterSvg(item.title);
            const dateStr = new Date(item.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            return `
                <div class="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
                    <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer"
                         onerror="this.src='${getFallbackPosterSvg(item.title)}'"
                         class="w-11 h-14 object-cover rounded-lg shrink-0 bg-zinc-800">
                    <div class="flex-1 min-w-0">
                        <p class="text-sm font-semibold text-zinc-900 dark:text-white truncate">${escapeHtml(item.title)}</p>
                        <p class="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">${escapeHtml(item.action)} · ${escapeHtml(dateStr)}</p>
                    </div>
                    ${item.id ? `
                        <button onclick="closeWatchHistory(); openInfoPage(${Number(item.id)}, '${escapeAttrArg(item.title)}')"
                                class="px-3 py-1.5 rounded-lg bg-brand/10 text-brand hover:bg-brand hover:text-white text-xs font-semibold shrink-0 transition-colors">
                            Open
                        </button>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
}

function closeWatchHistory() {
    document.getElementById('watchHistoryModal')?.classList.add('hidden');
    syncBodyScrollLock();
}

function clearWatchHistory() {
    watchHistory = [];
    localStorage.removeItem('frontier_watch_history');
    viewWatchHistory();
    showToast('Watch history cleared', true);
}

function initializeUserSystem() {
    const savedUser = localStorage.getItem('frontier_user') || sessionStorage.getItem('frontier_user_session');
    if (savedUser) {
        try {
            const parsed = JSON.parse(savedUser);
            if (parsed?.name) {
                loginUser(parsed, Boolean(localStorage.getItem('frontier_user')), true);
            }
        } catch {
            localStorage.removeItem('frontier_user');
            sessionStorage.removeItem('frontier_user_session');
        }
    } else {
        updateProfileUI();
    }

    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.onsubmit = (e) => {
            e.preventDefault();
            const name = document.getElementById('loginName').value.trim();
            const email = document.getElementById('loginEmail').value.trim();
            const password = document.getElementById('loginPassword').value;
            const remember = document.getElementById('rememberMe')?.checked ?? true;

            if (!name || !password) {
                showToast('Please enter your name and passcode.', false);
                return;
            }
            loginUser({ name, email, loginTime: new Date().toISOString() }, remember);
            loginForm.reset();
        };
    }

    const settingsForm = document.getElementById('profileSettingsForm');
    if (settingsForm) {
        settingsForm.onsubmit = (e) => {
            e.preventDefault();
            const name = document.getElementById('settingsName').value.trim();
            const email = document.getElementById('settingsEmail').value.trim();
            const lang = document.getElementById('settingsLanguage').value;
            if (!name) {
                showToast('Display name cannot be empty.', false);
                return;
            }
            trailerLanguage = lang;
            localStorage.setItem('frontier_trailer_lang', lang);
            loginUser({ name, email, loginTime: currentUser?.loginTime }, Boolean(localStorage.getItem('frontier_user')), true);
            closeProfileSettings();
            showToast('Profile preferences saved', true);
        };
    }
}

// ==================== UNIFIED ANIME API LAYER (JIKAN + ANILIST FALLBACK) ====================

const ANILIST_RELATION_NODE_FIELDS = `
    id
    idMal
    type
    format
    title { romaji english native }
    episodes
    status
    seasonYear
    startDate { year month day }
    nextAiringEpisode { episode }
`;

const ANILIST_MEDIA_FIELDS = `
    id
    idMal
    title { romaji english native }
    coverImage { extraLarge large }
    bannerImage
    averageScore
    meanScore
    popularity
    favourites
    episodes
    duration
    status
    format
    genres
    description(asHtml: false)
    seasonYear
    startDate { year }
    nextAiringEpisode { episode airingAt }
    trailer { id site }
    rankings { rank type allTime }
`;

const ANILIST_DETAIL_FIELDS = `
    ${ANILIST_MEDIA_FIELDS}
    characters(sort: [ROLE, FAVOURITES_DESC], perPage: 18) {
        edges {
            role
            voiceActors(language: JAPANESE, sort: FAVOURITES_DESC) {
                id
                name { full native }
                image { large medium }
            }
            node {
                id
                name { full native alternative }
                image { large medium }
                description(asHtml: false)
                gender
                age
                favourites
            }
        }
    }
    streamingEpisodes {
        title
        thumbnail
        url
        site
    }
    externalLinks {
        site
        url
        type
    }
    relations {
        edges {
            relationType
            node {
                ${ANILIST_RELATION_NODE_FIELDS}
            }
        }
    }
`;

function cleanDescriptionText(raw) {
    if (!raw) return '';
    return raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#039;/g, "'")
        .trim();
}

function cleanCharacterDescription(raw) {
    if (!raw) return '';
    return cleanDescriptionText(raw)
        .replace(/~!([\s\S]*?)!~/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_~`]{1,3}([^*_~`]+)[*_~`]{1,3}/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function mapAniListMedia(media, isDetail = false) {
    if (!media) return null;
    const malId = media.idMal || media.id;
    const formatMap = {
        TV: 'TV',
        TV_SHORT: 'TV',
        MOVIE: 'Movie',
        SPECIAL: 'Special',
        OVA: 'OVA',
        ONA: 'ONA',
        MUSIC: 'Music'
    };

    const score = media.averageScore
        ? media.averageScore / 10
        : (media.meanScore ? media.meanScore / 10 : null);

    const ratedRank = media.rankings?.find((r) => r.allTime && r.type === 'RATED')?.rank || null;
    const popRank = media.rankings?.find((r) => r.allTime && r.type === 'POPULAR')?.rank || null;

    const characters = (media.characters?.edges || []).map((edge) => {
        const rawRole = edge.role || 'MAIN';
        const formattedRole = rawRole.charAt(0).toUpperCase() + rawRole.slice(1).toLowerCase();
        return {
            role: formattedRole,
            character: {
                anilist_id: edge.node?.id || null,
                name: edge.node?.name?.full || 'Character',
                name_kanji: edge.node?.name?.native || '',
                nicknames: edge.node?.name?.alternative || [],
                about: cleanCharacterDescription(edge.node?.description || ''),
                gender: edge.node?.gender || '',
                age: edge.node?.age || '',
                favorites: edge.node?.favourites || 0,
                images: {
                    jpg: {
                        image_url: edge.node?.image?.large || edge.node?.image?.medium || ''
                    }
                }
            },
            voice_actors: (edge.voiceActors || []).map((va) => ({
                language: 'Japanese',
                person: {
                    id: va.id,
                    name: va.name?.full || '',
                    images: {
                        jpg: {
                            image_url: va.image?.large || va.image?.medium || ''
                        }
                    }
                }
            }))
        };
    });

    const streamingEps = (media.streamingEpisodes || []).map((ep, idx) => {
        const match = ep.title?.match(/Episode\s*(\d+)\s*[-:]?\s*(.*)/i);
        const epNum = match ? parseInt(match[1], 10) : idx + 1;
        const epTitle = match && match[2] ? match[2].trim() : (ep.title || `Episode ${epNum}`);
        return {
            mal_id: epNum,
            episode: epNum,
            title: epTitle,
            images: {
                jpg: {
                    image_url: ep.thumbnail || media.coverImage?.extraLarge || media.coverImage?.large || ''
                }
            }
        };
    }).sort((a, b) => a.episode - b.episode);

    const nextEp = Number(media.nextAiringEpisode?.episode || 0);
    const airedEpisodes = nextEp > 1 ? nextEp - 1 : null;

    const mapped = {
        mal_id: malId,
        anilist_id: media.id,
        title: media.title?.romaji || media.title?.english || media.title?.native || 'Anime',
        title_english: media.title?.english || media.title?.romaji || '',
        title_japanese: media.title?.native || '',
        images: {
            jpg: {
                large_image_url: media.coverImage?.extraLarge || media.coverImage?.large || '',
                image_url: media.coverImage?.large || media.coverImage?.extraLarge || ''
            }
        },
        banner_image: media.bannerImage || media.coverImage?.extraLarge || media.coverImage?.large || '',
        score,
        type: formatMap[media.format] || media.format || 'TV',
        raw_format: media.format || 'TV',
        episodes: media.episodes || null,
        aired_episodes: airedEpisodes,
        duration: media.duration ? `${media.duration} min/ep` : 'N/A',
        status: media.status ? media.status.replace(/_/g, ' ') : 'Unknown',
        raw_status: media.status || '',
        genres: (media.genres || []).map((name) => ({ name })),
        synopsis: cleanDescriptionText(media.description),
        rank: ratedRank,
        popularity: popRank,
        members: media.popularity || 0,
        year: media.seasonYear || media.startDate?.year || null,
        start_date: media.startDate || null,
        trailer: (media.trailer?.site === 'youtube' && media.trailer?.id)
            ? {
                youtube_id: media.trailer.id,
                title: `${media.title?.english || media.title?.romaji || 'Anime'} Official Trailer`
            }
            : null,
        _characters: characters,
        _episodes: streamingEps,
        _streaming_links: (media.externalLinks || []).filter((link) => link && link.url && link.type === 'STREAMING'),
        _relations: media.relations?.edges || [],
        _full: Boolean(isDetail || media.characters)
    };

    if (media.idMal) {
        anilistIdMap.set(Number(media.idMal), Number(media.id));
    }
    anilistIdMap.set(Number(media.id), Number(media.id));
    return mapped;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function fetchJikanJson(path, timeoutMs = 3500) {
    if (Date.now() < jikanCooldownUntil) {
        throw new Error('Jikan cooldown active');
    }
    try {
        const res = await fetchWithTimeout(`${JIKAN_API}${path}`, {}, timeoutMs);
        if (!res.ok) {
            if (res.status >= 500 || res.status === 429) {
                jikanCooldownUntil = Date.now() + 60000;
            }
            throw new Error(`Jikan HTTP ${res.status}`);
        }
        return await res.json();
    } catch (err) {
        if (err.name === 'AbortError' || err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError')) {
            jikanCooldownUntil = Date.now() + 120000;
        }
        throw err;
    }
}

async function fetchAniList(query, variables = {}) {
    const res = await fetchWithTimeout(ANILIST_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ query, variables })
    }, 8000);
    if (!res.ok) {
        throw new Error(`AniList HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json.errors && !json.data) {
        throw new Error(json.errors[0]?.message || 'AniList GraphQL error');
    }
    return json.data;
}

async function fetchAnimeList(kind, limit = 12) {
    const jikanPaths = {
        hero: `/top/anime?limit=${limit}&filter=bypopularity`,
        trending: `/top/anime?limit=${limit}`,
        trending_tv: `/top/anime?limit=${limit}&type=tv`,
        trending_movies: `/top/anime?limit=${limit}&type=movie`,
        series: `/top/anime?limit=${limit}&type=tv`,
        movies: `/anime?type=movie&order_by=score&sort=desc&limit=${limit}`
    };

    try {
        const data = await fetchJikanJson(jikanPaths[kind]);
        if (data?.data?.length > 0) {
            data.data.forEach((item) => {
                if (item?.mal_id) animeDetailsCache.set(Number(item.mal_id), item);
            });
            return data.data;
        }
    } catch (e) {
        console.warn(`Jikan ${kind} failed, falling back to AniList:`, e.message);
    }

    const sortByKind = {
        hero: 'POPULARITY_DESC',
        trending: 'TRENDING_DESC',
        trending_tv: 'TRENDING_DESC',
        trending_movies: 'TRENDING_DESC',
        series: 'POPULARITY_DESC',
        movies: 'SCORE_DESC'
    };
    const formatFilter = (kind === 'series' || kind === 'trending_tv')
        ? ', format_in: [TV, TV_SHORT]'
        : ((kind === 'movies' || kind === 'trending_movies') ? ', format_in: [MOVIE]' : '');

    const query = `
        query($perPage: Int, $sort: [MediaSort]) {
            Page(page: 1, perPage: $perPage) {
                media(type: ANIME, sort: $sort, isAdult: false${formatFilter}) {
                    ${ANILIST_MEDIA_FIELDS}
                }
            }
        }
    `;
    const data = await fetchAniList(query, { perPage: limit, sort: [sortByKind[kind]] });
    const list = (data?.Page?.media || []).map((m) => mapAniListMedia(m, false)).filter(Boolean);
    list.forEach((item) => {
        const key = Number(item.mal_id);
        if (!animeDetailsCache.get(key)?._full) {
            animeDetailsCache.set(key, item);
        }
    });
    return list;
}

async function searchAnimeApi(queryText, limit = 18) {
    try {
        const data = await fetchJikanJson(`/anime?q=${encodeURIComponent(queryText)}&limit=${limit}`);
        if (data?.data) {
            return data.data;
        }
    } catch (e) {
        console.warn('Jikan search failed, falling back to AniList:', e.message);
    }

    const query = `
        query($search: String, $perPage: Int) {
            Page(page: 1, perPage: $perPage) {
                media(search: $search, type: ANIME, sort: POPULARITY_DESC, isAdult: false) {
                    ${ANILIST_MEDIA_FIELDS}
                }
            }
        }
    `;
    const data = await fetchAniList(query, { search: queryText, perPage: limit });
    const list = (data?.Page?.media || []).map((m) => mapAniListMedia(m, false)).filter(Boolean);
    list.forEach((item) => {
        const key = Number(item.mal_id);
        if (!animeDetailsCache.get(key)?._full) {
            animeDetailsCache.set(key, item);
        }
    });
    return list;
}

async function fetchAniListMediaDetails(numId) {
    const alId = anilistIdMap.get(numId);
    const queryByMal = `
        query($idMal: Int) {
            Media(idMal: $idMal, type: ANIME) {
                ${ANILIST_DETAIL_FIELDS}
            }
        }
    `;
    const queryById = `
        query($id: Int) {
            Media(id: $id, type: ANIME) {
                ${ANILIST_DETAIL_FIELDS}
            }
        }
    `;

    let media = null;
    if (alId) {
        try {
            const d = await fetchAniList(queryById, { id: alId });
            media = d?.Media || null;
        } catch { /* ignore */ }
    }
    if (!media) {
        try {
            const d = await fetchAniList(queryByMal, { idMal: numId });
            media = d?.Media || null;
        } catch { /* ignore */ }
    }
    if (!media) {
        try {
            const d = await fetchAniList(queryById, { id: numId });
            media = d?.Media || null;
        } catch { /* ignore */ }
    }

    if (!media) return null;
    const mapped = mapAniListMedia(media, true);
    animeDetailsCache.set(numId, mapped);
    animeDetailsCache.set(Number(mapped.mal_id), mapped);
    return mapped;
}

async function fetchAniListSeasonChain(animeId, animeInfo = null) {
    const numId = Number(animeId);
    if (seasonChainCache.has(numId)) {
        return seasonChainCache.get(numId);
    }
    const typeLower = (animeInfo?.type || '').toLowerCase();
    if (typeLower === 'movie') {
        return null;
    }

    const CHAIN_FIELDS = `
        ${ANILIST_RELATION_NODE_FIELDS}
        relations {
            edges {
                relationType
                node {
                    ${ANILIST_RELATION_NODE_FIELDS}
                }
            }
        }
    `;

    try {
        let root = null;
        if (animeInfo?.anilist_id && Array.isArray(animeInfo?._relations)) {
            root = {
                id: animeInfo.anilist_id,
                idMal: animeInfo.mal_id,
                type: 'ANIME',
                format: animeInfo.raw_format || (typeLower === 'ona' ? 'ONA' : 'TV'),
                title: {
                    english: animeInfo.title_english || animeInfo.title,
                    romaji: animeInfo.title,
                    native: animeInfo.title_japanese
                },
                episodes: animeInfo.episodes || null,
                status: animeInfo.raw_status || '',
                seasonYear: animeInfo.year || null,
                startDate: animeInfo.start_date || { year: animeInfo.year || null },
                nextAiringEpisode: animeInfo.aired_episodes ? { episode: animeInfo.aired_episodes + 1 } : null,
                relations: { edges: animeInfo._relations }
            };
        } else {
            const alId = animeInfo?.anilist_id || anilistIdMap.get(numId);
            if (alId) {
                const d = await fetchAniList(`query($id: Int) { Media(id: $id, type: ANIME) { ${CHAIN_FIELDS} } }`, { id: alId });
                root = d?.Media || null;
            }
            if (!root) {
                const d = await fetchAniList(`query($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${CHAIN_FIELDS} } }`, { idMal: numId });
                root = d?.Media || null;
            }
            if (!root) {
                const d = await fetchAniList(`query($id: Int) { Media(id: $id, type: ANIME) { ${CHAIN_FIELDS} } }`, { id: numId });
                root = d?.Media || null;
            }
        }

        if (!root) return null;
        if (root.format === 'MOVIE') return null;

        const allowedFormats = root.format === 'ONA'
            ? new Set(['ONA', 'TV', 'TV_SHORT'])
            : (['TV', 'TV_SHORT'].includes(root.format) ? new Set(['TV', 'TV_SHORT']) : new Set([root.format]));

        const byId = new Map([[root.id, root]]);
        const visited = new Set([root.id]);
        let frontier = [root];

        for (let depth = 0; depth < 10 && frontier.length > 0 && byId.size < 20; depth++) {
            const nextIds = new Set();
            for (const mediaNode of frontier) {
                for (const edge of (mediaNode.relations?.edges || [])) {
                    const relType = edge?.relationType;
                    const target = edge?.node;
                    if (!target || target.type !== 'ANIME') continue;
                    if (relType !== 'PREQUEL' && relType !== 'SEQUEL') continue;
                    if (!allowedFormats.has(target.format)) continue;
                    if (!visited.has(target.id)) {
                        visited.add(target.id);
                        nextIds.add(target.id);
                    }
                }
            }
            if (nextIds.size === 0) break;
            const d = await fetchAniList(
                `query($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) { ${CHAIN_FIELDS} } } }`,
                { ids: [...nextIds] }
            );
            frontier = d?.Page?.media || [];
            frontier.forEach((m) => {
                if (m?.id) byId.set(m.id, m);
            });
        }

        const chain = [...byId.values()].sort((a, b) => {
            const aNotReleased = a.status === 'NOT_YET_RELEASED' ? 1 : 0;
            const bNotReleased = b.status === 'NOT_YET_RELEASED' ? 1 : 0;
            if (aNotReleased !== bNotReleased) return aNotReleased - bNotReleased;
            const da = (a.startDate?.year || a.seasonYear || 9999) * 10000
                + (a.startDate?.month || 12) * 100
                + (a.startDate?.day || 31);
            const db = (b.startDate?.year || b.seasonYear || 9999) * 10000
                + (b.startDate?.month || 12) * 100
                + (b.startDate?.day || 31);
            return da - db || a.id - b.id;
        });

        seasonChainCache.set(numId, chain);
        chain.forEach((m) => {
            if (m.idMal) {
                anilistIdMap.set(Number(m.idMal), Number(m.id));
                seasonChainCache.set(Number(m.idMal), chain);
            }
            anilistIdMap.set(Number(m.id), Number(m.id));
            seasonChainCache.set(Number(m.id), chain);
        });
        return chain;
    } catch (e) {
        console.warn(`Season chain lookup failed for ${numId}:`, e.message);
        return null;
    }
}

async function fetchAnimeDetails(animeId) {
    const numId = Number(animeId);
    const cached = animeDetailsCache.get(numId);
    if (cached && cached._full) {
        return cached;
    }

    const aniDetails = await fetchAniListMediaDetails(numId).catch(() => null);
    if (aniDetails) {
        return aniDetails;
    }

    try {
        const res = await fetchJikanJson(`/anime/${numId}`);
        if (res?.data) {
            const existing = animeDetailsCache.get(numId) || {};
            const merged = { ...existing, ...res.data };
            animeDetailsCache.set(numId, merged);
            return merged;
        }
    } catch (e) {
        console.warn(`Jikan anime/${numId} failed:`, e.message);
    }

    const allFallbacks = [...getFallbackTrending(), ...getFallbackSeries(), ...getSampleMovies()];
    const localMatch = allFallbacks.find((a) => Number(a.mal_id) === numId);
    if (localMatch) {
        return {
            genres: [],
            synopsis: 'Synopsis temporarily unavailable.',
            status: 'Completed',
            rank: null,
            popularity: null,
            members: 1000000,
            ...localMatch
        };
    }

    throw new Error('Anime details unavailable');
}

async function fetchAnimeCharacters(animeId) {
    const numId = Number(animeId);
    const cached = animeDetailsCache.get(numId);
    if (cached?._characters?.length > 0) {
        return cached._characters;
    }

    try {
        const res = await fetchJikanJson(`/anime/${numId}/characters`);
        if (res?.data?.length > 0) {
            if (cached) cached._characters = res.data;
            return res.data;
        }
    } catch (e) {
        console.warn(`Jikan characters/${numId} failed, using AniList:`, e.message);
    }

    try {
        const aniDetails = await fetchAniListMediaDetails(numId);
        if (aniDetails?._characters?.length > 0) {
            return aniDetails._characters;
        }
    } catch (e) {
        console.warn(`AniList characters/${numId} failed:`, e.message);
    }

    return [];
}

async function fetchAnimeEpisodes(animeId) {
    const numId = Number(animeId);
    const cached = animeDetailsCache.get(numId);
    if (cached?._episodes?.length > 0) {
        return cached._episodes;
    }

    try {
        const res = await fetchJikanJson(`/anime/${numId}/episodes`);
        if (res?.data?.length > 0) {
            if (cached) cached._episodes = res.data;
            return res.data;
        }
    } catch (e) {
        console.warn(`Jikan episodes/${numId} failed, using AniList:`, e.message);
    }

    try {
        const aniDetails = await fetchAniListMediaDetails(numId);
        if (aniDetails?._episodes?.length > 0) {
            return aniDetails._episodes;
        }
    } catch { /* ignore */ }

    return [];
}

// ==================== TRAILER FUNCTIONS ====================

async function searchOfficialAnimeTrailer(title, animeId = null) {
    const animeQueries = [
        `${title} anime official trailer`,
        `${title} anime trailer`,
        `${title} PV`
    ];

    if (animeId) {
        try {
            const animeInfo = await fetchAnimeDetails(animeId);
            if (animeInfo?.trailer?.youtube_id) {
                return {
                    videoId: animeInfo.trailer.youtube_id,
                    title: animeInfo.trailer.title || `${title} Official Trailer`,
                    isOfficial: true
                };
            }
            if (animeInfo?.title_japanese) {
                animeQueries.unshift(`${animeInfo.title_japanese} 予告編`);
            }
        } catch {
            // proceed to YouTube search fallback
        }
    }

    for (const query of animeQueries) {
        try {
            const res = await fetchWithTimeout(
                `/api/trailer?q=${encodeURIComponent(query)}`,
                {},
                5500
            );
            if (res.status === 503) {
                break;
            }
            if (!res.ok) continue;
            const data = await res.json();
            if (data?.videoId) {
                return {
                    videoId: data.videoId,
                    title: data.title || `${title} Official Trailer`,
                    isOfficial: true
                };
            }
        } catch {
            continue;
        }
    }

    return null;
}

async function playTrailer(title, animeId = null) {
    const cached = animeId ? animeDetailsCache.get(Number(animeId)) : null;
    recordWatchHistory({
        id: animeId,
        title,
        img: cached?.images?.jpg?.large_image_url || '',
        action: 'Watched Trailer'
    });

    const modal = document.getElementById('trailerModal');
    const container = document.getElementById('ytPlayerContainer');
    if (!modal || !container) return;

    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');

    container.innerHTML = `
        <div class="w-full h-full flex flex-col items-center justify-center text-white bg-black p-6 text-center">
            <div class="inline-block animate-spin rounded-full h-12 w-12 border-2 border-brand border-t-transparent mb-4"></div>
            <h3 class="font-display text-xl font-bold">Loading Trailer</h3>
            <p class="text-zinc-400 text-sm mt-1">${escapeHtml(title)}</p>
        </div>
    `;

    try {
        const trailerData = await searchOfficialAnimeTrailer(title, animeId);
        if (!trailerData) {
            throw new Error('No trailer found');
        }

        container.innerHTML = `
            <iframe class="w-full h-full"
                    src="https://www.youtube.com/embed/${encodeURIComponent(trailerData.videoId)}?autoplay=1&rel=0&modestbranding=1"
                    frameborder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowfullscreen
                    title="${escapeHtml(trailerData.title)}">
            </iframe>
        `;
    } catch {
        container.innerHTML = `
            <div class="w-full h-full flex flex-col items-center justify-center text-white p-6 bg-zinc-950 text-center">
                <i class="fas fa-film text-4xl text-brand mb-4"></i>
                <h3 class="font-display text-xl font-bold mb-2">Trailer Unavailable</h3>
                <p class="text-zinc-400 text-sm mb-6 max-w-md">We couldn't embed the trailer directly for this title.</p>
                <div class="flex flex-wrap gap-3 justify-center">
                    <button onclick="closeTrailer()" class="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 rounded-xl text-sm font-semibold">
                        Close
                    </button>
                    <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(title)}+anime+trailer"
                       target="_blank" rel="noopener noreferrer"
                       class="px-5 py-2.5 bg-brand hover:bg-[#e53e20] rounded-xl text-sm font-semibold inline-flex items-center gap-2">
                        <i class="fab fa-youtube"></i> Search YouTube
                    </a>
                </div>
            </div>
        `;
    }
}

function closeTrailer() {
    const modal = document.getElementById('trailerModal');
    const container = document.getElementById('ytPlayerContainer');
    if (container) container.innerHTML = "";
    if (modal) modal.classList.add('hidden');
    syncBodyScrollLock();
}

// ==================== HERO SHOWCASE ====================

async function loadHeroBanners() {
    try {
        const slides = await fetchAnimeList('hero', 5);
        if (slides && slides.length > 0) {
            heroSlides = slides;
        } else {
            heroSlides = getFallbackTrending().slice(0, 5);
        }
    } catch {
        heroSlides = getFallbackTrending().slice(0, 5);
    }
    renderHeroSlides();
    startHeroAutoSlide();
}

function renderHeroSlides() {
    const slidesContainer = document.getElementById('heroSlides');
    const dotsContainer = document.getElementById('heroDots');
    if (!slidesContainer || !dotsContainer) return;

    slidesContainer.innerHTML = heroSlides.map((anime, index) => {
        const title = getEnglishTitle(anime);
        const genres = (anime.genres || []).slice(0, 3).map((g) => g.name || g).join(' · ');
        const score = anime.score ? Number(anime.score).toFixed(1) : 'N/A';
        const posterImg = anime.images?.jpg?.large_image_url || getFallbackPosterSvg(title);
        const heroImg = anime.banner_image || posterImg;
        const malId = anime.mal_id || (index + 1);
        const synopsis = anime.synopsis
            ? anime.synopsis.substring(0, 155) + (anime.synopsis.length > 155 ? '...' : '')
            : 'Explore episode guides, official trailers, and streaming options on AnimeFrontier.';

        return `
            <div class="slide ${index === 0 ? 'active' : ''}" data-index="${index}">
                <img src="${escapeHtml(heroImg)}"
                     alt="${escapeHtml(title)}"
                     referrerpolicy="no-referrer"
                     onerror="this.src='${escapeHtml(posterImg)}'"
                     class="w-full h-full object-cover object-center">
                <div class="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/65 to-zinc-950/20"></div>
                <div class="absolute inset-0 p-5 sm:p-8 md:p-12 pb-12 sm:pb-12 flex items-end">
                    <div class="max-w-2xl space-y-3 sm:space-y-4">
                        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-zinc-300">
                            <span class="text-brand font-semibold uppercase tracking-wider">${index === 0 ? 'Featured #1' : `Spotlight #${index + 1}`}</span>
                            <span aria-hidden="true">·</span>
                            <span class="text-amber-400 tabular-nums font-semibold">★ ${escapeHtml(score)}</span>
                            ${genres ? `<span aria-hidden="true">·</span><span class="text-zinc-300">${escapeHtml(genres)}</span>` : ''}
                        </div>
                        <h1 class="font-display text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                            ${escapeHtml(title)}
                        </h1>
                        <p class="text-zinc-300 text-xs sm:text-sm md:text-base line-clamp-2 max-w-xl leading-relaxed">
                            ${escapeHtml(synopsis)}
                        </p>
                        <div class="flex flex-wrap items-center gap-2.5 pt-1">
                            <button onclick="openAnimeSelector(${Number(malId)}, '${escapeAttrArg(title)}', '${escapeAttrArg(posterImg)}')"
                                    class="h-10 sm:h-11 px-5 sm:px-6 rounded-xl bg-brand hover:bg-[#e53e20] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap transition-colors">
                                <i class="fas fa-film text-xs"></i> Watch Options
                            </button>
                            <button onclick="playTrailer('${escapeAttrArg(title)}', ${Number(malId)})"
                                    class="h-10 sm:h-11 px-4 sm:px-5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 font-semibold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap transition-colors">
                                <i class="fas fa-play text-xs"></i> Trailer
                            </button>
                            <button onclick="openInfoPage(${Number(malId)}, '${escapeAttrArg(title)}')"
                                    class="h-10 sm:h-11 px-4 rounded-xl bg-transparent hover:bg-white/10 text-zinc-200 border border-white/20 font-semibold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap transition-colors">
                                <i class="fas fa-info-circle text-xs"></i> Details
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    dotsContainer.innerHTML = heroSlides.map((_, index) => `
        <button onclick="goToHeroSlide(${index})" aria-label="Go to slide ${index + 1}"
                class="hero-slide-dot h-2 w-2 rounded-full bg-white/40 hover:bg-white/80 ${index === 0 ? 'active-dot' : ''}"></button>
    `).join('');
}

function changeHeroSlide(direction) {
    const slides = document.querySelectorAll('.slide');
    const dots = document.querySelectorAll('.hero-slide-dot');
    if (slides.length === 0) return;

    slides[currentHeroSlide].classList.remove('active');
    dots[currentHeroSlide]?.classList.remove('active-dot');

    currentHeroSlide = (currentHeroSlide + direction + slides.length) % slides.length;

    slides[currentHeroSlide].classList.add('active');
    dots[currentHeroSlide]?.classList.add('active-dot');
    resetHeroAutoSlide();
}

function goToHeroSlide(index) {
    const slides = document.querySelectorAll('.slide');
    const dots = document.querySelectorAll('.hero-slide-dot');
    if (slides.length === 0 || index === currentHeroSlide) return;

    slides[currentHeroSlide].classList.remove('active');
    dots[currentHeroSlide]?.classList.remove('active-dot');
    currentHeroSlide = index;
    slides[currentHeroSlide].classList.add('active');
    dots[currentHeroSlide]?.classList.add('active-dot');
    resetHeroAutoSlide();
}

function startHeroAutoSlide() {
    if (heroAutoSlideInterval) clearInterval(heroAutoSlideInterval);
    heroAutoSlideInterval = setInterval(() => changeHeroSlide(1), 5500);
}

function resetHeroAutoSlide() {
    clearInterval(heroAutoSlideInterval);
    startHeroAutoSlide();
}

// ==================== ANIME DETAILS OVERLAY ====================

async function openAnimeDetails(animeId, title) {
    currentAnimeId = animeId;
    currentAnimeTitle = title;
    closeSelector();
    setTimeout(() => openInfoPage(animeId, title), 160);
}

function getStreamingLinksForAnime(animeInfo, displayTitle, animeId) {
    const q = encodeURIComponent(displayTitle);
    const metaBySite = {
        'crunchyroll': { name: 'Crunchyroll', icon: 'fas fa-play', color: 'text-orange-500' },
        'netflix': { name: 'Netflix', icon: 'fas fa-film', color: 'text-red-500' },
        'hulu': { name: 'Hulu', icon: 'fas fa-leaf', color: 'text-emerald-500' },
        'amazon prime video': { name: 'Prime Video', icon: 'fas fa-video', color: 'text-sky-500' },
        'prime video': { name: 'Prime Video', icon: 'fas fa-video', color: 'text-sky-500' },
        'hidive': { name: 'HIDIVE', icon: 'fas fa-tv', color: 'text-cyan-400' },
        'bilibili tv': { name: 'Bilibili TV', icon: 'fas fa-play-circle', color: 'text-sky-400' },
        'youtube': { name: 'YouTube', icon: 'fab fa-youtube', color: 'text-red-500' },
        'disney plus': { name: 'Disney+', icon: 'fas fa-star', color: 'text-blue-400' }
    };

    const links = [];
    const seen = new Set();

    (animeInfo._streaming_links || []).forEach((item) => {
        const key = String(item.site || '').toLowerCase();
        const meta = metaBySite[key] || { name: item.site || 'Watch Online', icon: 'fas fa-external-link-alt', color: 'text-brand' };
        const dedupeKey = meta.name.toLowerCase();
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        links.push({
            name: meta.name,
            url: item.url,
            icon: meta.icon,
            color: meta.color,
            badge: 'Official stream'
        });
    });

    const defaults = [
        { name: 'Crunchyroll', url: `https://www.crunchyroll.com/search?q=${q}`, icon: 'fas fa-play', color: 'text-orange-500', badge: 'Search on Crunchyroll' },
        { name: 'Netflix', url: `https://www.netflix.com/search?q=${q}`, icon: 'fas fa-film', color: 'text-red-500', badge: 'Search on Netflix' },
        { name: 'Hulu', url: `https://www.hulu.com/search?q=${q}`, icon: 'fas fa-leaf', color: 'text-emerald-500', badge: 'Search on Hulu' },
        { name: 'Prime Video', url: `https://www.amazon.com/s?k=${q}&i=instant-video`, icon: 'fas fa-video', color: 'text-sky-500', badge: 'Search on Prime Video' },
        { name: 'HIDIVE', url: `https://www.hidive.com/search?q=${q}`, icon: 'fas fa-tv', color: 'text-cyan-400', badge: 'Search on HIDIVE' },
        { name: 'MyAnimeList', url: `https://myanimelist.net/anime/${Number(animeId)}`, icon: 'fas fa-list', color: 'text-blue-500', badge: 'Database & reviews' }
    ];

    defaults.forEach((item) => {
        const key = item.name.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            links.push(item);
        }
    });

    return links;
}

function formatSeasonStatusText(rawStatus, isOngoing = false) {
    const s = String(rawStatus || '').toUpperCase();
    if (s === 'RELEASING' || isOngoing) return 'Ongoing';
    if (s === 'NOT_YET_RELEASED' || s === 'NOT YET RELEASED') return 'Upcoming';
    if (s === 'CANCELLED') return 'Cancelled';
    if (s === 'HIATUS') return 'Hiatus';
    return 'Finished';
}

function buildDetailSeasons(animeInfo, episodeList, seasonChain = null) {
    const isMovie = (animeInfo.type || '').toLowerCase() === 'movie';
    const displayTitle = getEnglishTitle(animeInfo);

    if (isMovie) {
        const movieEpCount = Number(animeInfo.episodes || 1) || 1;
        return [{
            number: 1,
            label: 'Feature Film',
            title: displayTitle,
            episodeCount: movieEpCount,
            episodeDisplay: String(movieEpCount),
            episodeUnit: movieEpCount === 1 ? 'Movie' : 'Parts',
            metaText: animeInfo.year ? `${animeInfo.year} · Feature Film` : 'Full-length anime movie',
            isCurrent: true,
            isOngoing: false,
            status: animeInfo.raw_status || animeInfo.status || 'FINISHED',
            malId: animeInfo.mal_id
        }];
    }

    if (Array.isArray(seasonChain) && seasonChain.length > 0) {
        return seasonChain.map((entry, idx) => {
            const rawStatus = entry.status || 'FINISHED';
            const declaredEps = Number(entry.episodes || 0);
            const nextEp = Number(entry.nextAiringEpisode?.episode || 0);
            const airedEps = nextEp > 1 ? nextEp - 1 : 0;
            const isCurrent = (
                (animeInfo.anilist_id && Number(entry.id) === Number(animeInfo.anilist_id))
                || (animeInfo.mal_id && Number(entry.idMal) === Number(animeInfo.mal_id))
            );
            const listedEps = isCurrent && Array.isArray(episodeList) ? episodeList.length : 0;

            let episodeCount = 0;
            let episodeDisplay = 'TBA';
            let episodeUnit = 'Episodes';
            let isOngoing = rawStatus === 'RELEASING';

            if (declaredEps > 0) {
                episodeCount = declaredEps;
                episodeDisplay = String(declaredEps);
                episodeUnit = declaredEps === 1 ? 'Episode' : 'Episodes';
            } else if (airedEps > 0) {
                episodeCount = airedEps;
                episodeDisplay = `${airedEps}+`;
                episodeUnit = 'Aired';
                isOngoing = true;
            } else if (rawStatus === 'NOT_YET_RELEASED') {
                episodeCount = 0;
                episodeDisplay = 'TBA';
                episodeUnit = 'Upcoming';
            } else if (listedEps > 0) {
                episodeCount = listedEps;
                episodeDisplay = String(listedEps);
                episodeUnit = listedEps === 1 ? 'Episode' : 'Episodes';
            } else {
                episodeCount = 0;
                episodeDisplay = 'TBA';
                episodeUnit = 'Episodes';
            }

            const seasonTitle = entry.title?.english || entry.title?.romaji || `Season ${idx + 1}`;
            const year = entry.seasonYear || entry.startDate?.year || null;
            const statusLabel = formatSeasonStatusText(rawStatus, isOngoing);
            const partialAirNote = (declaredEps > 0 && isOngoing && airedEps > 0 && airedEps < declaredEps)
                ? `${airedEps}/${declaredEps} aired`
                : null;
            const metaText = [year ? String(year) : null, statusLabel, partialAirNote].filter(Boolean).join(' · ');

            return {
                number: idx + 1,
                label: seasonChain.length === 1 ? 'Season 1' : `Season ${idx + 1}`,
                title: seasonTitle,
                episodeCount,
                episodeDisplay,
                episodeUnit,
                metaText,
                isCurrent,
                isOngoing,
                status: rawStatus,
                malId: entry.idMal || entry.id
            };
        });
    }

    const declaredTotal = Number(animeInfo.episodes || 0);
    const airedTotal = Number(animeInfo.aired_episodes || 0);
    const listedTotal = Array.isArray(episodeList) ? episodeList.length : 0;
    const rawStatus = animeInfo.raw_status || animeInfo.status || '';
    const isOngoing = String(rawStatus).toUpperCase() === 'RELEASING' || String(rawStatus).toLowerCase().includes('airing');

    let episodeCount = 0;
    let episodeDisplay = 'TBA';
    let episodeUnit = 'Episodes';

    if (declaredTotal > 0) {
        episodeCount = declaredTotal;
        episodeDisplay = String(declaredTotal);
        episodeUnit = declaredTotal === 1 ? 'Episode' : 'Episodes';
    } else if (airedTotal > 0) {
        episodeCount = airedTotal;
        episodeDisplay = `${airedTotal}+`;
        episodeUnit = 'Aired';
    } else if (listedTotal > 0) {
        episodeCount = listedTotal;
        episodeDisplay = String(listedTotal);
        episodeUnit = listedTotal === 1 ? 'Episode' : 'Episodes';
    }

    const metaText = [
        animeInfo.year ? String(animeInfo.year) : null,
        formatSeasonStatusText(rawStatus, isOngoing)
    ].filter(Boolean).join(' · ');

    return [{
        number: 1,
        label: 'Season 1',
        title: displayTitle,
        episodeCount,
        episodeDisplay,
        episodeUnit,
        metaText,
        isCurrent: true,
        isOngoing,
        status: rawStatus,
        malId: animeInfo.mal_id
    }];
}

async function openInfoPage(animeId, title) {
    const overlay = document.getElementById('infoPageOverlay');
    const overlayTitle = document.getElementById('infoOverlayTitle');
    const content = document.getElementById('infoPageContent');
    if (!overlay || !content) return;

    window.history.pushState({ page: 'info', animeId, from: 'frontier' }, '', `#info-${animeId}`);
    if (overlayTitle) overlayTitle.textContent = title || 'Anime Details';

    overlay.classList.remove('hidden');
    overlay.scrollTop = 0;
    document.body.classList.add('modal-open');
    content.innerHTML = `
        <div class="py-24 text-center">
            <div class="inline-block animate-spin rounded-full h-10 w-10 border-2 border-brand border-t-transparent mb-3"></div>
            <p class="text-zinc-500 dark:text-zinc-400 text-sm font-medium">Loading anime details...</p>
        </div>
    `;

    try {
        const animeInfo = await fetchAnimeDetails(animeId);
        const needsEpisodeFallback = !animeInfo.episodes && !animeInfo.aired_episodes && !(animeInfo._episodes?.length > 0);
        const [characters, episodeList, seasonChain] = await Promise.all([
            fetchAnimeCharacters(animeId).catch(() => []),
            needsEpisodeFallback ? fetchAnimeEpisodes(animeId).catch(() => []) : Promise.resolve(animeInfo._episodes || []),
            fetchAniListSeasonChain(animeId, animeInfo).catch(() => null)
        ]);
        currentInfoCharacters = characters || [];

        const displayTitle = getEnglishTitle(animeInfo) || title || 'Anime';
        if (overlayTitle) overlayTitle.textContent = displayTitle;
        const posterImg = animeInfo.images?.jpg?.large_image_url || getFallbackPosterSvg(displayTitle);
        const membersText = animeInfo.members
            ? (animeInfo.members >= 1000000 ? `${(animeInfo.members / 1000000).toFixed(1)}M` : `${Math.round(animeInfo.members / 1000)}K`)
            : 'N/A';
        const genreLine = (animeInfo.genres || []).map((g) => g.name).join(' · ');
        const isInWatchlist = watchlist.some((w) => Number(w.id) === Number(animeId));

        const streamingLinks = getStreamingLinksForAnime(animeInfo, displayTitle, animeId);
        const seasons = buildDetailSeasons(animeInfo, episodeList, seasonChain);
        const isMovie = (animeInfo.type || '').toLowerCase() === 'movie';
        const releasedSeasons = seasons.filter((s) => s.status !== 'NOT_YET_RELEASED');
        const seasonCount = isMovie ? 1 : (releasedSeasons.length || seasons.length);
        const totalKnownEpisodes = seasons.reduce((sum, s) => sum + (s.episodeCount || 0), 0);
        const hasOngoingSeason = seasons.some((s) => s.isOngoing || s.status === 'RELEASING');
        const totalEpisodesLabel = totalKnownEpisodes > 0
            ? `${totalKnownEpisodes}${hasOngoingSeason ? '+' : ''}`
            : 'TBA';
        const totalEpisodesSuffix = totalKnownEpisodes === 1 ? 'Episode' : 'Episodes';

        recordWatchHistory({ id: animeId, title: displayTitle, img: posterImg, action: 'Viewed Details' });

        content.innerHTML = `
            <div class="space-y-12">
                <div class="grid md:grid-cols-12 gap-8 md:gap-10 items-start">
                    <div class="md:col-span-4 lg:col-span-3">
                        <img src="${escapeHtml(posterImg)}"
                             alt="${escapeHtml(displayTitle)}"
                             referrerpolicy="no-referrer"
                             onerror="this.src='${getFallbackPosterSvg(displayTitle)}'"
                             class="w-full max-w-[260px] mx-auto md:max-w-none aspect-[2/3] object-cover rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-lg bg-zinc-900">
                    </div>

                    <div class="md:col-span-8 lg:col-span-9 space-y-5">
                        <div>
                            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-zinc-500 dark:text-zinc-400 mb-2">
                                <span class="text-brand font-semibold">${escapeHtml(animeInfo.type || 'TV')}</span>
                                <span aria-hidden="true">·</span>
                                <span class="tabular-nums">${isMovie ? '1 Movie' : `${seasonCount} ${seasonCount === 1 ? 'Season' : 'Seasons'}`}</span>
                                <span aria-hidden="true">·</span>
                                <span class="tabular-nums">${totalEpisodesLabel === 'TBA' ? 'Episodes TBA' : `${escapeHtml(totalEpisodesLabel)} ${totalEpisodesSuffix}`}</span>
                                <span aria-hidden="true">·</span>
                                <span>${escapeHtml(animeInfo.status || 'Unknown')}</span>
                                ${animeInfo.year ? `<span aria-hidden="true">·</span><span class="tabular-nums">${escapeHtml(String(animeInfo.year))}</span>` : ''}
                            </div>
                            <h1 class="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-zinc-900 dark:text-white leading-tight">
                                ${escapeHtml(displayTitle)}
                            </h1>
                            ${genreLine ? `<p class="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-2">${escapeHtml(genreLine)}</p>` : ''}
                        </div>

                        <p class="text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line max-w-3xl">
                            ${escapeHtml(animeInfo.synopsis || 'No synopsis available.')}
                        </p>

                        <div class="flex flex-wrap gap-3 pt-2">
                            <button onclick="playTrailer('${escapeAttrArg(displayTitle)}', ${Number(animeId)})"
                                    class="h-11 px-6 rounded-xl bg-brand hover:bg-[#e53e20] text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors">
                                <i class="fas fa-play text-xs"></i> Watch Trailer
                            </button>
                            <a href="#detailStreamingSection"
                               onclick="event.preventDefault(); document.getElementById('detailStreamingSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });"
                               class="h-11 px-5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-white hover:border-brand font-semibold text-sm inline-flex items-center gap-2 transition-colors">
                                <i class="fas fa-tv text-xs text-brand"></i> Stream Websites
                            </a>
                            <button id="infoWatchlistToggle" onclick="handleInfoWatchlistToggle(${Number(animeId)}, '${escapeAttrArg(displayTitle)}', '${escapeAttrArg(posterImg)}')"
                                    class="h-11 px-5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-white hover:border-brand font-semibold text-sm inline-flex items-center gap-2 transition-colors">
                                <i class="fas ${isInWatchlist ? 'fa-check text-emerald-500' : 'fa-bookmark'} text-xs"></i>
                                <span>${isInWatchlist ? 'In Watchlist' : 'Add to Watchlist'}</span>
                            </button>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                            <div class="p-3.5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800">
                                <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 uppercase">Score</p>
                                <p class="font-mono tabular-nums text-xl font-bold text-amber-500 mt-0.5">${animeInfo.score ? Number(animeInfo.score).toFixed(1) : 'N/A'}</p>
                            </div>
                            <div class="p-3.5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800">
                                <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 uppercase">Seasons</p>
                                <p class="font-mono tabular-nums text-xl font-bold text-zinc-900 dark:text-white mt-0.5">${isMovie ? 'Movie' : seasonCount}</p>
                            </div>
                            <div class="p-3.5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800">
                                <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 uppercase">Total Episodes</p>
                                <p class="font-mono tabular-nums text-xl font-bold text-zinc-900 dark:text-white mt-0.5">${escapeHtml(totalEpisodesLabel)}</p>
                            </div>
                            <div class="p-3.5 rounded-xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800">
                                <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 uppercase">Rank · Members</p>
                                <p class="font-mono tabular-nums text-lg font-bold text-zinc-900 dark:text-white mt-0.5 truncate">${animeInfo.rank ? `#${animeInfo.rank}` : 'N/A'} · ${escapeHtml(membersText)}</p>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- STREAMING ANIME WEBSITES -->
                <div id="detailStreamingSection">
                    <div class="flex flex-wrap items-baseline justify-between gap-3 mb-4">
                        <h2 class="font-display text-2xl font-bold text-zinc-900 dark:text-white">Where to Stream</h2>
                        <span class="text-xs font-mono text-zinc-500 dark:text-zinc-400">Official anime streaming websites</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        ${streamingLinks.map((site) => `
                            <a href="${escapeHtml(site.url)}"
                               target="_blank" rel="noopener noreferrer"
                               class="group p-4 rounded-2xl bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 hover:border-brand flex items-center justify-between gap-3 transition-colors">
                                <div class="flex items-center gap-3 min-w-0">
                                    <span class="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                                        <i class="${escapeHtml(site.icon)} ${escapeHtml(site.color)} text-sm"></i>
                                    </span>
                                    <div class="min-w-0">
                                        <p class="font-semibold text-sm text-zinc-900 dark:text-white group-hover:text-brand truncate transition-colors">${escapeHtml(site.name)}</p>
                                        <p class="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">${escapeHtml(site.badge)}</p>
                                    </div>
                                </div>
                                <i class="fas fa-external-link-alt text-xs text-zinc-400 group-hover:text-brand shrink-0 transition-colors"></i>
                            </a>
                        `).join('')}
                    </div>
                </div>

                <!-- SEASONS & EPISODES COUNT SUMMARY (NO INDIVIDUAL EPISODE TILES) -->
                <div>
                    <div class="flex flex-wrap items-baseline justify-between gap-3 mb-4">
                        <h2 class="font-display text-2xl font-bold text-zinc-900 dark:text-white">Seasons &amp; Episodes</h2>
                        <span class="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                            ${isMovie ? 'Feature Film' : `${seasonCount} ${seasonCount === 1 ? 'Season' : 'Seasons'}`} · ${totalEpisodesLabel === 'TBA' ? 'Episodes TBA' : `${escapeHtml(totalEpisodesLabel)} ${totalEpisodesSuffix}`}${animeInfo.duration && animeInfo.duration !== 'N/A' ? ` · ${escapeHtml(animeInfo.duration)}` : ''}
                        </span>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        ${seasons.map((season) => {
                            const canSwitch = !season.isCurrent && season.malId;
                            const tag = canSwitch ? 'button' : 'div';
                            const attrs = canSwitch
                                ? `type="button" onclick="openInfoPage(${Number(season.malId)}, '${escapeAttrArg(season.title)}')" class="text-left bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 hover:border-brand rounded-2xl p-5 flex items-center justify-between gap-4 transition-colors"`
                                : `class="bg-white dark:bg-cardBg border ${season.isCurrent && seasons.length > 1 ? 'border-brand/60' : 'border-zinc-200 dark:border-zinc-800'} rounded-2xl p-5 flex items-center justify-between gap-4"`;
                            return `
                                <${tag} ${attrs}>
                                    <div class="min-w-0">
                                        <div class="flex items-center gap-2">
                                            <span class="text-[11px] font-mono uppercase tracking-wider text-brand font-semibold">${escapeHtml(season.label)}</span>
                                            ${season.isCurrent && seasons.length > 1 ? `<span class="text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">· Viewing</span>` : ''}
                                        </div>
                                        <p class="font-display font-bold text-base text-zinc-900 dark:text-white truncate mt-0.5">${escapeHtml(season.title)}</p>
                                        <p class="text-xs font-mono text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums truncate">${escapeHtml(season.metaText)}</p>
                                    </div>
                                    <div class="px-3.5 py-2 rounded-xl bg-brand/10 border border-brand/20 text-right shrink-0">
                                        <span class="font-mono tabular-nums text-base font-bold text-brand block leading-none">${escapeHtml(season.episodeDisplay)}</span>
                                        <span class="text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">${escapeHtml(season.episodeUnit)}</span>
                                    </div>
                                </${tag}>
                            `;
                        }).join('')}
                    </div>
                </div>

                <div>
                    <div class="flex items-baseline justify-between gap-4 mb-4">
                        <h2 class="font-display text-2xl font-bold text-zinc-900 dark:text-white">Characters &amp; Voice Cast</h2>
                        ${characters.length > 0 ? `<span class="text-xs font-mono text-zinc-500 dark:text-zinc-400">Tap a character for full bio</span>` : ''}
                    </div>
                    ${characters.length > 0 ? `
                        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            ${characters.slice(0, 12).map((char, idx) => {
                                const charName = char.character?.name || 'Character';
                                const charImg = char.character?.images?.jpg?.image_url || getFallbackPosterSvg(charName);
                                const jpVa = (char.voice_actors || []).find((v) => v.language === 'Japanese') || char.voice_actors?.[0];
                                const vaName = jpVa?.person?.name || '';
                                return `
                                    <button type="button" onclick="openCharacterDetail(${idx})"
                                            class="group text-left bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 hover:border-brand rounded-2xl overflow-hidden transition-colors">
                                        <div class="aspect-[3/4] bg-zinc-900 overflow-hidden">
                                            <img src="${escapeHtml(charImg)}"
                                                 alt="${escapeHtml(charName)}"
                                                 referrerpolicy="no-referrer"
                                                 onerror="this.src='${getFallbackPosterSvg(charName)}'"
                                                 class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                                        </div>
                                        <div class="p-3 space-y-0.5">
                                            <h4 class="font-semibold text-xs text-zinc-900 dark:text-white group-hover:text-brand truncate transition-colors">${escapeHtml(charName)}</h4>
                                            <p class="text-[11px] font-mono text-brand truncate">${escapeHtml(char.role || 'Cast')}</p>
                                            ${vaName ? `<p class="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">VA: ${escapeHtml(vaName)}</p>` : ''}
                                        </div>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                    ` : '<p class="text-sm text-zinc-500 dark:text-zinc-400">Character details are not listed for this title.</p>'}
                </div>
            </div>
        `;
    } catch {
        content.innerHTML = `
            <div class="text-center py-20 bg-white dark:bg-cardBg rounded-2xl border border-zinc-200 dark:border-zinc-800">
                <i class="fas fa-exclamation-triangle text-3xl text-brand mb-3"></i>
                <p class="text-zinc-900 dark:text-white font-semibold mb-1">Failed to load anime details</p>
                <p class="text-zinc-500 dark:text-zinc-400 text-sm mb-5">Please check your connection and try again.</p>
                <button onclick="openInfoPage(${Number(animeId)}, '${escapeAttrArg(title)}')"
                        class="px-5 py-2.5 bg-brand text-white rounded-xl text-sm font-semibold">
                    Try Again
                </button>
            </div>
        `;
    }
}

let currentInfoCharacters = [];

async function openCharacterDetail(index) {
    const entry = currentInfoCharacters[index];
    const modal = document.getElementById('characterDetailModal');
    const content = document.getElementById('characterDetailContent');
    if (!entry || !modal || !content) return;

    const charObj = entry.character || {};
    const charName = charObj.name || 'Character';
    const charImg = charObj.images?.jpg?.image_url || getFallbackPosterSvg(charName);
    const jpVa = (entry.voice_actors || []).find((v) => v.language === 'Japanese') || entry.voice_actors?.[0];

    const renderCharacterModal = (details) => {
        const metaStats = [
            details.age ? { label: 'Age', value: details.age } : null,
            details.gender ? { label: 'Gender', value: details.gender } : null,
            details.favorites ? { label: 'Favorites', value: Number(details.favorites).toLocaleString() } : null
        ].filter(Boolean);

        content.innerHTML = `
            <div class="space-y-6 pr-2">
                <div class="flex flex-col sm:flex-row gap-5 items-start">
                    <img src="${escapeHtml(charImg)}"
                         alt="${escapeHtml(charName)}"
                         referrerpolicy="no-referrer"
                         onerror="this.src='${getFallbackPosterSvg(charName)}'"
                         class="w-28 sm:w-32 aspect-[3/4] object-cover rounded-2xl border border-zinc-200 dark:border-zinc-800 shrink-0 bg-zinc-900">
                    <div class="flex-1 min-w-0 pr-8">
                        <p class="text-xs font-mono text-brand uppercase tracking-wider mb-1">${escapeHtml(entry.role || 'Character')}</p>
                        <h3 class="font-display text-2xl sm:text-3xl font-extrabold text-zinc-900 dark:text-white leading-tight break-words">${escapeHtml(charName)}</h3>
                        ${details.name_kanji ? `<p class="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">${escapeHtml(details.name_kanji)}</p>` : ''}
                        ${metaStats.length > 0 ? `
                            <div class="flex flex-wrap gap-2 mt-4">
                                ${metaStats.map((stat) => `
                                    <div class="px-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                                        <span class="text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400 block">${escapeHtml(stat.label)}</span>
                                        <span class="text-xs font-semibold text-zinc-900 dark:text-white font-mono tabular-nums">${escapeHtml(String(stat.value))}</span>
                                    </div>
                                `).join('')}
                            </div>
                        ` : ''}
                    </div>
                </div>

                <div>
                    <h4 class="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2">Character Bio</h4>
                    <p class="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        ${escapeHtml(details.about || 'Loading character biography...')}
                    </p>
                </div>

                ${jpVa?.person?.name ? `
                    <div class="pt-4 border-t border-zinc-200 dark:border-zinc-800">
                        <h4 class="text-xs font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">Japanese Voice Actor</h4>
                        <div class="flex items-center gap-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
                            ${jpVa.person.images?.jpg?.image_url ? `
                                <img src="${escapeHtml(jpVa.person.images.jpg.image_url)}"
                                     alt="${escapeHtml(jpVa.person.name)}"
                                     referrerpolicy="no-referrer"
                                     class="w-12 h-12 rounded-xl object-cover bg-zinc-800 shrink-0">
                            ` : ''}
                            <div class="min-w-0">
                                <p class="font-semibold text-sm text-zinc-900 dark:text-white truncate">${escapeHtml(jpVa.person.name)}</p>
                                <p class="text-xs text-zinc-500 dark:text-zinc-400">${escapeHtml(jpVa.language || 'Japanese')}</p>
                            </div>
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    };

    renderCharacterModal({
        name_kanji: charObj.name_kanji || '',
        age: charObj.age || '',
        gender: charObj.gender || '',
        favorites: charObj.favorites || 0,
        about: charObj.about || ''
    });

    modal.classList.remove('hidden');
    syncBodyScrollLock();

    if (!charObj.about) {
        try {
            let enriched = null;
            if (charObj.mal_id) {
                try {
                    const jikanChar = await fetchJikanJson(`/characters/${Number(charObj.mal_id)}/full`);
                    if (jikanChar?.data) {
                        enriched = {
                            name_kanji: jikanChar.data.name_kanji || charObj.name_kanji || '',
                            favorites: jikanChar.data.favorites || 0,
                            about: cleanCharacterDescription(jikanChar.data.about || '')
                        };
                    }
                } catch { /* fallback to AniList */ }
            }
            if (!enriched?.about) {
                const query = charObj.anilist_id
                    ? `query($id: Int) { Character(id: $id) { name { native } description(asHtml: false) gender age favourites } }`
                    : `query($search: String) { Character(search: $search) { name { native } description(asHtml: false) gender age favourites } }`;
                const variables = charObj.anilist_id ? { id: Number(charObj.anilist_id) } : { search: charName };
                const d = await fetchAniList(query, variables);
                if (d?.Character) {
                    enriched = {
                        name_kanji: d.Character.name?.native || charObj.name_kanji || '',
                        age: d.Character.age || '',
                        gender: d.Character.gender || '',
                        favorites: d.Character.favourites || 0,
                        about: cleanCharacterDescription(d.Character.description || '')
                    };
                }
            }
            if (enriched) {
                Object.assign(charObj, enriched);
                if (!modal.classList.contains('hidden')) {
                    renderCharacterModal({
                        ...enriched,
                        about: enriched.about || 'No character biography available.'
                    });
                }
            } else if (!modal.classList.contains('hidden')) {
                renderCharacterModal({
                    name_kanji: charObj.name_kanji || '',
                    about: 'No character biography available.'
                });
            }
        } catch {
            if (!modal.classList.contains('hidden')) {
                renderCharacterModal({
                    name_kanji: charObj.name_kanji || '',
                    about: 'No character biography available.'
                });
            }
        }
    }
}

function closeCharacterDetail() {
    document.getElementById('characterDetailModal')?.classList.add('hidden');
    syncBodyScrollLock();
}

function handleInfoWatchlistToggle(id, title, img) {
    const added = toggleWatchlist({ id, title, img, type: 'anime' });
    const btn = document.getElementById('infoWatchlistToggle');
    if (btn) {
        btn.innerHTML = `
            <i class="fas ${added ? 'fa-check text-emerald-500' : 'fa-bookmark'} text-xs"></i>
            <span>${added ? 'In Watchlist' : 'Add to Watchlist'}</span>
        `;
    }
}

function closeInfoPage() {
    const overlay = document.getElementById('infoPageOverlay');
    if (overlay) overlay.classList.add('hidden');
    if (window.location.hash.includes('info-') || window.location.hash.includes('episodes-')) {
        window.history.replaceState({ page: 'frontier_main' }, '', window.location.pathname);
    }
    syncBodyScrollLock();
}

// ==================== SELECTOR MODAL FUNCTIONS ====================

function openAnimeSelector(animeId, title, image) {
    const modal = document.getElementById('selectorModal');
    const modalContent = document.getElementById('modalContent');
    if (!modal || !modalContent) return;

    const safeImg = image || getFallbackPosterSvg(title);
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('seasonLinks').innerHTML = `
        <div class="flex items-center gap-4 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
            <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer"
                 onerror="this.src='${getFallbackPosterSvg(title)}'"
                 class="w-16 h-24 object-cover rounded-xl shrink-0 bg-zinc-800">
            <div class="flex-1 min-w-0">
                <p class="text-xs font-mono text-zinc-500 dark:text-zinc-400">Loading series info...</p>
            </div>
        </div>
    `;

    fetchAnimeDetails(animeId)
        .then((anime) => {
            const genres = (anime.genres || []).slice(0, 3).map((g) => g.name).join(' · ');
            const displayTitle = getEnglishTitle(anime) || title;
            const metaParts = [
                anime.type || 'TV',
                anime.episodes ? `${anime.episodes} episodes` : null,
                anime.score ? `★ ${Number(anime.score).toFixed(1)}` : null
            ].filter(Boolean).join(' · ');

            document.getElementById('seasonLinks').innerHTML = `
                <div class="flex items-start gap-4 p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
                    <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(displayTitle)}" referrerpolicy="no-referrer"
                         onerror="this.src='${getFallbackPosterSvg(displayTitle)}'"
                         class="w-16 h-24 object-cover rounded-xl shrink-0 bg-zinc-800">
                    <div class="flex-1 min-w-0 space-y-2">
                        <p class="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">${escapeHtml(metaParts)}</p>
                        ${genres ? `<p class="text-xs text-zinc-600 dark:text-zinc-300">${escapeHtml(genres)}</p>` : ''}
                        <button onclick="openAnimeDetails(${Number(animeId)}, '${escapeAttrArg(displayTitle)}')"
                                class="w-full py-2 px-3 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 hover:bg-brand hover:text-white text-zinc-900 dark:text-white text-xs font-semibold flex items-center justify-between transition-colors">
                            <span>View Full Details</span>
                            <i class="fas fa-chevron-right text-[10px]"></i>
                        </button>
                    </div>
                </div>
            `;
        })
        .catch(() => {
            document.getElementById('seasonLinks').innerHTML = `
                <div class="flex items-center gap-4 p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800">
                    <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(title)}" referrerpolicy="no-referrer"
                         onerror="this.src='${getFallbackPosterSvg(title)}'"
                         class="w-16 h-24 object-cover rounded-xl shrink-0 bg-zinc-800">
                    <div class="flex-1 min-w-0">
                        <button onclick="openAnimeDetails(${Number(animeId)}, '${escapeAttrArg(title)}')"
                                class="w-full py-2.5 px-3 rounded-lg bg-brand text-white text-xs font-semibold">
                            Open Full Details
                        </button>
                    </div>
                </div>
            `;
        });

    setupButtons(title, safeImg, `https://myanimelist.net/anime/${animeId}`, animeId);

    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    setTimeout(() => {
        modalContent.classList.remove('scale-95', 'opacity-0');
    }, 15);
}

function setupButtons(title, img, malUrl, animeId = null) {
    const q = encodeURIComponent(title);
    const isInWatchlist = watchlist.some((item) => Number(item.id) === Number(animeId));

    document.getElementById('modalTrailerBtn').onclick = () => {
        closeSelector();
        setTimeout(() => playTrailer(title, animeId), 180);
    };

    const watchlistBtn = document.getElementById('modalWatchlistBtn');
    const renderWatchlistLabel = (added) => {
        watchlistBtn.innerHTML = `<i class="fas ${added ? 'fa-check text-emerald-500' : 'fa-bookmark'}"></i> ${added ? 'Saved' : 'Watchlist'}`;
    };
    renderWatchlistLabel(isInWatchlist);

    watchlistBtn.onclick = () => {
        const wasAdded = toggleWatchlist({
            title,
            img,
            id: animeId || Date.now(),
            type: 'anime'
        });
        renderWatchlistLabel(wasAdded);
    };

    document.getElementById('modalInfoBtn').onclick = () => {
        closeSelector();
        setTimeout(() => openInfoPage(animeId, title), 180);
    };

    document.getElementById('btnCR').onclick = () => window.open(`https://www.crunchyroll.com/search?q=${q}`, '_blank', 'noopener');
    document.getElementById('btnNF').onclick = () => window.open(`https://www.netflix.com/search?q=${q}`, '_blank', 'noopener');
    document.getElementById('btnPV').onclick = () => window.open(`https://www.amazon.com/s?k=${q}&i=instant-video`, '_blank', 'noopener');
    document.getElementById('btnHU').onclick = () => window.open(`https://www.hulu.com/search?q=${q}`, '_blank', 'noopener');
    document.getElementById('btnMAL').onclick = () => window.open(malUrl, '_blank', 'noopener');
}

function closeSelector() {
    const modal = document.getElementById('selectorModal');
    const modalContent = document.getElementById('modalContent');
    if (!modal || modal.classList.contains('hidden')) return;
    if (modalContent) modalContent.classList.add('scale-95', 'opacity-0');
    setTimeout(() => {
        modal.classList.add('hidden');
        syncBodyScrollLock();
    }, 180);
}

// ==================== INTEGRATED SEARCH OVERLAY ====================

let searchTimer = null;

function openSearch() {
    const overlay = document.getElementById('searchOverlay');
    const input = document.getElementById('animeSearch');
    if (!overlay) return;
    overlay.classList.remove('hidden');
    document.body.classList.add('modal-open');
    setTimeout(() => input?.focus(), 60);
}

function closeSearch() {
    const overlay = document.getElementById('searchOverlay');
    if (!overlay) return;
    overlay.classList.add('hidden');
    syncBodyScrollLock();
}

function clearSearchInput() {
    const input = document.getElementById('animeSearch');
    const clearBtn = document.getElementById('clearSearchBtn');
    const grid = document.getElementById('suggestionsGrid');
    const status = document.getElementById('searchStatusText');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.classList.add('hidden');
    if (grid) grid.innerHTML = '';
    if (status) status.textContent = 'Type at least 2 characters';
}

function initSearch() {
    const searchIconBtn = document.getElementById('searchIconBtn');
    const searchInput = document.getElementById('animeSearch');
    const clearBtn = document.getElementById('clearSearchBtn');
    const suggestionsGrid = document.getElementById('suggestionsGrid');
    const statusText = document.getElementById('searchStatusText');

    if (searchIconBtn) {
        searchIconBtn.addEventListener('click', openSearch);
    }

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.trim();
            clearTimeout(searchTimer);

            if (clearBtn) clearBtn.classList.toggle('hidden', query.length === 0);

            if (query.length < 2) {
                if (suggestionsGrid) suggestionsGrid.innerHTML = '';
                if (statusText) statusText.textContent = 'Type at least 2 characters';
                return;
            }

            if (statusText) statusText.textContent = 'Searching catalog...';
            if (suggestionsGrid) {
                suggestionsGrid.innerHTML = '<div class="col-span-full py-16 text-center text-sm text-zinc-500">Searching anime...</div>';
            }

            searchTimer = setTimeout(async () => {
                try {
                    const results = await searchAnimeApi(query, 18);
                    if (results && results.length > 0) {
                        if (statusText) statusText.textContent = `${results.length} results`;
                        suggestionsGrid.innerHTML = results.map((anime) => createAnimeCard(anime, 'search')).join('');
                    } else {
                        if (statusText) statusText.textContent = '0 results';
                        suggestionsGrid.innerHTML = '<div class="col-span-full py-16 text-center text-sm text-zinc-500">No anime matched your query.</div>';
                    }
                } catch {
                    if (statusText) statusText.textContent = 'Search error';
                    suggestionsGrid.innerHTML = '<div class="col-span-full py-16 text-center text-sm text-red-500">Search temporarily unavailable.</div>';
                }
            }, 400);
        });
    }
}

// ==================== DATA LOADING & FILTERING ====================

async function filterTrending(format, btnEl) {
    activeTrendingFilter = format;
    document.querySelectorAll('.trending-filter-btn').forEach((btn) => {
        btn.classList.remove('bg-white', 'dark:bg-zinc-800', 'text-zinc-900', 'dark:text-white', 'shadow-sm');
        btn.classList.add('text-zinc-600', 'dark:text-zinc-400');
    });
    if (btnEl) {
        btnEl.classList.add('bg-white', 'dark:bg-zinc-800', 'text-zinc-900', 'dark:text-white', 'shadow-sm');
        btnEl.classList.remove('text-zinc-600', 'dark:text-zinc-400');
    }

    if (trendingByFormat[format]?.length > 0) {
        renderTrendingGrid();
        return;
    }

    const grid = document.getElementById('trendingGrid');
    if (grid) {
        const label = format === 'Movie' ? 'trending movies' : (format === 'TV' ? 'trending TV series' : 'trending anime');
        grid.innerHTML = `<div class="col-span-full py-14 text-center text-sm text-zinc-500">Loading ${label}...</div>`;
    }

    try {
        if (format === 'Movie') {
            const items = await fetchAnimeList('trending_movies', 12);
            trendingByFormat.Movie = (items && items.length > 0) ? items : getSampleMovies();
        } else if (format === 'TV') {
            const items = await fetchAnimeList('trending_tv', 12);
            const fallbackTv = trendingItems.filter((item) => (item.type || 'TV').toLowerCase() === 'tv');
            trendingByFormat.TV = (items && items.length > 0)
                ? items
                : (fallbackTv.length > 0 ? fallbackTv : getFallbackSeries().slice(0, 12));
        } else {
            const items = await fetchAnimeList('trending', 12);
            trendingItems = (items && items.length > 0) ? items : getFallbackTrending();
            trendingByFormat.all = trendingItems;
        }
    } catch {
        if (format === 'Movie') {
            trendingByFormat.Movie = getSampleMovies();
        } else if (format === 'TV') {
            const fallbackTv = trendingItems.filter((item) => (item.type || 'TV').toLowerCase() === 'tv');
            trendingByFormat.TV = fallbackTv.length > 0 ? fallbackTv : getFallbackSeries().slice(0, 12);
        } else {
            trendingItems = getFallbackTrending();
            trendingByFormat.all = trendingItems;
        }
    }

    if (activeTrendingFilter === format) {
        renderTrendingGrid();
    }
}

function renderTrendingGrid() {
    const grid = document.getElementById('trendingGrid');
    if (!grid) return;

    const list = trendingByFormat[activeTrendingFilter]
        || (activeTrendingFilter === 'all'
            ? trendingItems
            : trendingItems.filter((item) => (item.type || 'TV').toLowerCase() === activeTrendingFilter.toLowerCase()));

    if (!list || list.length === 0) {
        grid.innerHTML = '<div class="col-span-full py-12 text-center text-sm text-zinc-500">No titles match this format filter right now.</div>';
        return;
    }

    grid.innerHTML = list.map((anime) => createAnimeCard(anime, 'trending')).join('');
}

async function loadTrending() {
    const grid = document.getElementById('trendingGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="col-span-full py-14 text-center text-sm text-zinc-500">Loading trending anime...</div>';

    try {
        const items = await fetchAnimeList('trending', 12);
        trendingItems = (items && items.length > 0) ? items : getFallbackTrending();
    } catch {
        trendingItems = getFallbackTrending();
    }
    trendingByFormat.all = trendingItems;
    if (activeTrendingFilter === 'all') {
        renderTrendingGrid();
    }
}

async function loadPopularSeries() {
    const grid = document.getElementById('seriesGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="col-span-full py-14 text-center text-sm text-zinc-500">Loading series...</div>';

    try {
        const items = await fetchAnimeList('series', 18);
        const list = (items && items.length > 0) ? items : getFallbackSeries();
        grid.innerHTML = list.map((anime) => createAnimeCard(anime, 'series')).join('');
    } catch {
        grid.innerHTML = getFallbackSeries().map((anime) => createAnimeCard(anime, 'series')).join('');
    }
}

async function loadMovies() {
    const grid = document.getElementById('movieGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="col-span-full py-14 text-center text-sm text-zinc-500">Loading movies...</div>';

    try {
        const items = await fetchAnimeList('movies', 6);
        const list = (items && items.length > 0) ? items : getSampleMovies();
        grid.innerHTML = list.map((anime) => createMovieCard(anime)).join('');
    } catch {
        grid.innerHTML = getSampleMovies().map((anime) => createMovieCard(anime)).join('');
    }
}

// ==================== ANIME CARD TEMPLATES ====================

function createAnimeCard(anime) {
    const title = getEnglishTitle(anime);
    const scoreNum = anime.score ? Number(anime.score) : null;
    const scoreText = scoreNum ? scoreNum.toFixed(1) : 'N/A';
    const ratingClass = scoreNum >= 8.5 ? 'excellent' : (scoreNum >= 7.5 ? 'good' : 'average');
    const imageUrl = anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || getFallbackPosterSvg(title);
    const format = anime.type || 'TV';
    const episodesText = anime.episodes
        ? `${anime.episodes} ep`
        : (anime.aired_episodes ? `${anime.aired_episodes}+ ep` : (anime.raw_status === 'RELEASING' ? 'Ongoing' : ''));
    const metaText = [format, episodesText].filter(Boolean).join(' · ');

    return `
        <div class="anime-card group cursor-pointer"
             onclick="closeSearch(); openAnimeSelector(${Number(anime.mal_id)}, '${escapeAttrArg(title)}', '${escapeAttrArg(imageUrl)}')">
            <div class="poster-box">
                <img src="${escapeHtml(imageUrl)}"
                     alt="${escapeHtml(title)}"
                     loading="lazy"
                     referrerpolicy="no-referrer"
                     onerror="this.src='${getFallbackPosterSvg(title)}'">
                ${scoreNum ? `
                    <div class="rating-badge ${ratingClass}">
                        <span class="rating-score">★ ${scoreText}</span>
                    </div>
                ` : ''}
            </div>
            <div class="mt-2.5 px-0.5">
                <h3 class="font-semibold text-sm text-zinc-900 dark:text-zinc-100 group-hover:text-brand truncate transition-colors">
                    ${escapeHtml(title)}
                </h3>
                <p class="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5 truncate">${escapeHtml(metaText)}</p>
            </div>
        </div>
    `;
}

function createMovieCard(anime) {
    const title = getEnglishTitle(anime);
    const scoreText = anime.score ? Number(anime.score).toFixed(1) : null;
    const year = anime.year || anime.aired?.prop?.from?.year || '';
    const imageUrl = anime.banner_image || anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || getFallbackPosterSvg(title);
    const metaLine = ['Movie', year ? String(year) : null, scoreText ? `★ ${scoreText}` : null].filter(Boolean).join(' · ');

    return `
        <div class="group cursor-pointer rounded-2xl overflow-hidden bg-white dark:bg-cardBg border border-zinc-200 dark:border-zinc-800 hover:border-brand/60 transition-colors"
             onclick="openAnimeSelector(${Number(anime.mal_id)}, '${escapeAttrArg(title)}', '${escapeAttrArg(imageUrl)}')">
            <div class="relative aspect-video bg-zinc-900 overflow-hidden">
                <img src="${escapeHtml(imageUrl)}"
                     alt="${escapeHtml(title)}"
                     loading="lazy"
                     referrerpolicy="no-referrer"
                     onerror="this.src='${getFallbackPosterSvg(title)}'"
                     class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"></div>
                <div class="absolute inset-x-0 bottom-0 p-4 sm:p-5">
                    <p class="text-[11px] font-mono text-amber-400 tabular-nums mb-1">${escapeHtml(metaLine)}</p>
                    <h3 class="font-display text-lg sm:text-xl font-bold text-white group-hover:text-brand transition-colors line-clamp-1">
                        ${escapeHtml(title)}
                    </h3>
                </div>
            </div>
        </div>
    `;
}

// ==================== WATCHLIST ====================

function toggleWatchlist(item) {
    const itemId = Number(item.id);
    const index = watchlist.findIndex((w) => Number(w.id) === itemId);

    if (index === -1) {
        watchlist.unshift({
            ...item,
            id: itemId,
            addedAt: new Date().toISOString()
        });
        showToast('Added to Watchlist', true);
    } else {
        watchlist.splice(index, 1);
        showToast('Removed from Watchlist', true);
    }

    localStorage.setItem('frontier_watchlist_pro', JSON.stringify(watchlist));
    renderWatchlist();
    return index === -1;
}

function renderWatchlist() {
    const grid = document.getElementById('watchlistGrid');
    const section = document.getElementById('watchlistSection');
    const countEl = document.getElementById('watchlistCount');
    if (!grid || !section) return;

    if (countEl) countEl.textContent = `${watchlist.length} ${watchlist.length === 1 ? 'title' : 'titles'}`;

    if (watchlist.length === 0) {
        section.classList.add('hidden');
        grid.innerHTML = '';
        return;
    }

    section.classList.remove('hidden');
    grid.innerHTML = watchlist.map((item) => {
        const safeImg = item.img || getFallbackPosterSvg(item.title);
        return `
            <div class="anime-card group">
                <div class="poster-box cursor-pointer" onclick="openAnimeSelector(${Number(item.id)}, '${escapeAttrArg(item.title)}', '${escapeAttrArg(safeImg)}')">
                    <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer"
                         onerror="this.src='${getFallbackPosterSvg(item.title)}'">
                    <button class="watchlist-badge added" title="Remove from Watchlist" aria-label="Remove from Watchlist"
                            onclick="event.stopPropagation(); toggleWatchlist({ id: ${Number(item.id)}, title: '${escapeAttrArg(item.title)}', img: '${escapeAttrArg(safeImg)}' })">
                        <i class="fas fa-check"></i>
                    </button>
                </div>
                <div class="mt-2.5 px-0.5">
                    <h3 class="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">${escapeHtml(item.title)}</h3>
                    <div class="flex gap-2 mt-2">
                        <button onclick="openAnimeSelector(${Number(item.id)}, '${escapeAttrArg(item.title)}', '${escapeAttrArg(safeImg)}')"
                                class="flex-1 bg-brand hover:bg-[#e53e20] text-white py-1.5 rounded-lg text-xs font-semibold transition-colors">
                            Watch
                        </button>
                        <button onclick="openInfoPage(${Number(item.id)}, '${escapeAttrArg(item.title)}')"
                                class="flex-1 bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white py-1.5 rounded-lg text-xs font-semibold transition-colors">
                            Details
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ==================== FRONTIER'S AI CHATBOT ====================

function formatAIChatText(text) {
    const escaped = escapeHtml(text || '');
    return escaped
        .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-zinc-950 dark:text-white">$1</strong>')
        .replace(/\n/g, '<br>');
}

function appendAIChatMessage(role, text, options = {}) {
    const box = document.getElementById('chatMessages');
    if (!box) return null;

    const bubble = document.createElement('div');
    if (role === 'user') {
        bubble.className = 'p-3 bg-brand text-white rounded-2xl rounded-br-sm ml-auto max-w-[85%] break-words text-sm leading-relaxed';
        bubble.textContent = text;
    } else {
        const isError = Boolean(options.isError);
        const isLoading = Boolean(options.isLoading);
        bubble.className = `p-3.5 rounded-2xl rounded-bl-sm mr-auto max-w-[90%] break-words text-sm leading-relaxed ${
            isError
                ? 'bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300'
                : 'bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200'
        }${isLoading ? ' animate-pulse' : ''}`;

        if (isLoading) {
            bubble.textContent = text;
        } else {
            bubble.innerHTML = formatAIChatText(text);
        }
    }

    box.appendChild(bubble);
    box.scrollTop = box.scrollHeight;
    return bubble;
}

function ensureAIWelcomeMessage() {
    const box = document.getElementById('chatMessages');
    if (box && box.children.length === 0) {
        appendAIChatMessage('model', "Hey! I'm **Frontier's AI** powered by Gemini. Ask me for anime recommendations, watch orders, studio facts, or spoiler-free summaries!");
    }
}

function toggleAIChat() {
    const win = document.getElementById('aiChatWindow');
    const fab = document.getElementById('aiFabBtn');
    const container = document.getElementById('aiFabContainer');
    const hint = document.getElementById('aiFabHint');
    if (!win) return;
    const isOpening = !win.classList.contains('open');
    win.classList.toggle('open');
    if (fab) {
        fab.classList.toggle('is-open', isOpening);
        fab.setAttribute('aria-expanded', String(isOpening));
    }
    if (container) {
        container.classList.toggle('is-open', isOpening);
    }
    if (isOpening && hint) {
        hint.classList.remove('is-peeking');
    }
    if (isOpening) {
        ensureAIWelcomeMessage();
        setTimeout(() => document.getElementById('aiInput')?.focus(), 120);
    }
}

function clearAIChat() {
    aiChatHistory = [];
    lastFailedAIMessage = "";
    const box = document.getElementById('chatMessages');
    const prompts = document.getElementById('aiQuickPrompts');
    if (box) {
        box.innerHTML = '';
        ensureAIWelcomeMessage();
    }
    if (prompts) prompts.classList.remove('hidden');
}

function sendQuickAIPrompt(promptText) {
    const input = document.getElementById('aiInput');
    if (input) input.value = promptText;
    askAI();
}

async function askAI(retryPrompt = null) {
    if (isAiLoading) return;
    const input = document.getElementById('aiInput');
    const q = (retryPrompt ?? input?.value ?? '').trim();
    if (!q) return;
    if (!retryPrompt && input) input.value = '';

    const box = document.getElementById('chatMessages');
    const prompts = document.getElementById('aiQuickPrompts');
    if (prompts) prompts.classList.add('hidden');

    ensureAIWelcomeMessage();
    if (!retryPrompt) {
        appendAIChatMessage('user', q);
    }

    const loader = appendAIChatMessage('model', 'Thinking...', { isLoading: true });
    isAiLoading = true;

    try {
        const res = await fetch('/api/ai/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: q,
                history: aiChatHistory
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.error || `Request failed (${res.status})`);
        }

        const reply = data.reply || "I couldn't generate a response. Please try again!";
        if (loader) {
            loader.classList.remove('animate-pulse');
            loader.innerHTML = formatAIChatText(reply);
        }
        lastFailedAIMessage = "";
        aiChatHistory.push({ role: 'user', text: q }, { role: 'model', text: reply });
    } catch (err) {
        lastFailedAIMessage = q;
        if (loader) {
            loader.className = 'p-3.5 rounded-2xl rounded-bl-sm mr-auto max-w-[90%] break-words text-sm leading-relaxed bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300';
            loader.innerHTML = `
                <p>${escapeHtml(err?.message || 'Unable to reach Frontier AI. Please try again.')}</p>
                <button onclick="this.parentElement.remove(); askAI(lastFailedAIMessage);"
                        class="mt-2 px-3 py-1 rounded-lg bg-brand text-white text-xs font-semibold">
                    Retry
                </button>
            `;
        }
    } finally {
        isAiLoading = false;
        if (box) box.scrollTop = box.scrollHeight;
    }
}

// ==================== SUPPORT FORM ====================

function initContactForm() {
    const form = document.getElementById('tgContactForm');
    if (!form) return;
    form.onsubmit = async (e) => {
        e.preventDefault();
        const name = document.getElementById('formName')?.value.trim();
        const email = document.getElementById('formEmail')?.value.trim();
        const msg = document.getElementById('formMessage')?.value.trim();
        const submitBtn = document.getElementById('formSubmitBtn');
        if (!name || !email || !msg) {
            showToast('Please fill out all fields.', false);
            return;
        }

        const originalHtml = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<span>Sending...</span><i class="fas fa-spinner fa-spin text-xs"></i>';
        }

        try {
            const res = await fetch('/api/support', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, message: msg })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || 'Could not send message to Telegram.');
            }
            const inquiries = JSON.parse(localStorage.getItem('frontier_inquiries') || '[]');
            inquiries.unshift({ name, email, msg, submittedAt: new Date().toISOString() });
            localStorage.setItem('frontier_inquiries', JSON.stringify(inquiries.slice(0, 20)));
            form.reset();
            showToast('Message sent to Telegram support!', true);
        } catch (err) {
            showToast(err?.message || 'Failed to send support message.', false);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalHtml;
            }
        }
    };
}

// ==================== OVERLAY SCROLL & BACK HANDLING ====================

function syncBodyScrollLock() {
    const ids = ['selectorModal', 'trailerModal', 'loginModal', 'profileSettingsModal', 'watchHistoryModal', 'characterDetailModal', 'searchOverlay', 'infoPageOverlay'];
    const anyOpen = ids.some((id) => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
    });
    document.body.classList.toggle('modal-open', anyOpen);
}

function handleEscapeAndOutsideClicks() {
    document.addEventListener('click', (e) => {
        const profileSection = document.getElementById('profileSection');
        if (profileSection && !profileSection.contains(e.target)) {
            closeProfileMenu();
        }
    });

    ['selectorModal', 'trailerModal', 'loginModal', 'profileSettingsModal', 'watchHistoryModal', 'characterDetailModal'].forEach((id) => {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.addEventListener('click', (e) => {
            if (e.target !== modal) return;
            if (id === 'selectorModal') closeSelector();
            else if (id === 'trailerModal') closeTrailer();
            else if (id === 'loginModal') closeLogin();
            else if (id === 'profileSettingsModal') closeProfileSettings();
            else if (id === 'watchHistoryModal') closeWatchHistory();
            else if (id === 'characterDetailModal') closeCharacterDetail();
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const splash = document.getElementById('introSplash');
        if (splash && !splash.classList.contains('hidden')) return dismissIntroSplash();
        if (!document.getElementById('characterDetailModal')?.classList.contains('hidden')) return closeCharacterDetail();
        if (!document.getElementById('trailerModal')?.classList.contains('hidden')) return closeTrailer();
        if (!document.getElementById('selectorModal')?.classList.contains('hidden')) return closeSelector();
        if (!document.getElementById('profileSettingsModal')?.classList.contains('hidden')) return closeProfileSettings();
        if (!document.getElementById('watchHistoryModal')?.classList.contains('hidden')) return closeWatchHistory();
        if (!document.getElementById('loginModal')?.classList.contains('hidden')) return closeLogin();
        if (!document.getElementById('searchOverlay')?.classList.contains('hidden')) return closeSearch();
        if (!document.getElementById('infoPageOverlay')?.classList.contains('hidden')) return closeInfoPage();
    });

    window.addEventListener('popstate', () => {
        if (!document.getElementById('trailerModal')?.classList.contains('hidden')) closeTrailer();
        if (!document.getElementById('selectorModal')?.classList.contains('hidden')) closeSelector();
        if (!document.getElementById('searchOverlay')?.classList.contains('hidden')) closeSearch();
        const hash = window.location.hash;
        if (!hash.includes('info-')) {
            document.getElementById('infoPageOverlay')?.classList.add('hidden');
            syncBodyScrollLock();
        }
    });
}

// ==================== HELPERS & FALLBACK CATALOG DATA ====================

function getEpisodeImage(episode, mainImage) {
    const imgUrl = episode?.images?.jpg?.image_url;
    if (!imgUrl || imgUrl.includes('default.jpg') || imgUrl.includes('questionmark')) {
        return mainImage;
    }
    return imgUrl;
}

function getFallbackTrending() {
    return [
        {
            mal_id: 52991,
            title: "Sousou no Frieren",
            title_english: "Frieren: Beyond Journey's End",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1015/138006.jpg" } },
            score: 9.3,
            type: "TV",
            episodes: 28,
            genres: [{ name: "Adventure" }, { name: "Drama" }, { name: "Fantasy" }],
            synopsis: "After a decade-long quest to defeat the Demon King, elven mage Frieren begins a new journey to understand humanity."
        },
        {
            mal_id: 51009,
            title: "Jujutsu Kaisen 2nd Season",
            title_english: "Jujutsu Kaisen Season 2",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1792/138022.jpg" } },
            score: 8.7,
            type: "TV",
            episodes: 23,
            genres: [{ name: "Action" }, { name: "Supernatural" }],
            synopsis: "Past secrets of Gojo Satoru and Geto Suguru unfold before the Shibuya Incident shakes the jujutsu world."
        },
        {
            mal_id: 5114,
            title: "Fullmetal Alchemist: Brotherhood",
            title_english: "Fullmetal Alchemist: Brotherhood",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1208/94745.jpg" } },
            score: 9.1,
            type: "TV",
            episodes: 64,
            genres: [{ name: "Action" }, { name: "Adventure" }, { name: "Drama" }],
            synopsis: "Two brothers search for the Philosopher's Stone to restore their bodies after a forbidden alchemy experiment."
        },
        {
            mal_id: 1,
            title: "Cowboy Bebop",
            title_english: "Cowboy Bebop",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/4/19644.jpg" } },
            score: 8.8,
            type: "TV",
            episodes: 26,
            genres: [{ name: "Action" }, { name: "Sci-Fi" }],
            synopsis: "A ragtag crew of bounty hunters chases criminals across the solar system aboard the spaceship Bebop."
        },
        {
            mal_id: 1535,
            title: "Death Note",
            title_english: "Death Note",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/9/9453.jpg" } },
            score: 8.6,
            type: "TV",
            episodes: 37,
            genres: [{ name: "Mystery" }, { name: "Psychological" }, { name: "Thriller" }],
            synopsis: "A brilliant high school student discovers a supernatural notebook capable of ending any life whose name is written inside."
        },
        {
            mal_id: 1575,
            title: "Code Geass: Hangyaku no Lelouch",
            title_english: "Code Geass: Lelouch of the Rebellion",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/5/50331.jpg" } },
            score: 8.7,
            type: "TV",
            episodes: 25,
            genres: [{ name: "Action" }, { name: "Mecha" }, { name: "Drama" }],
            synopsis: "An exiled prince gains the power of absolute obedience and leads a masked rebellion against a global empire."
        }
    ];
}

function getFallbackSeries() {
    return [
        {
            mal_id: 21,
            title: "One Piece",
            title_english: "One Piece",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/6/73245.jpg" } },
            score: 8.7,
            type: "TV",
            episodes: null,
            aired_episodes: 1180,
            raw_status: "RELEASING"
        },
        {
            mal_id: 16498,
            title: "Shingeki no Kyojin",
            title_english: "Attack on Titan",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/10/47347.jpg" } },
            score: 8.5,
            type: "TV",
            episodes: 25
        },
        {
            mal_id: 11061,
            title: "Hunter x Hunter",
            title_english: "Hunter x Hunter",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/11/33657.jpg" } },
            score: 9.1,
            type: "TV",
            episodes: 148
        },
        {
            mal_id: 31964,
            title: "Boku no Hero Academia",
            title_english: "My Hero Academia",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/10/78745.jpg" } },
            score: 8.0,
            type: "TV",
            episodes: 13
        },
        {
            mal_id: 20,
            title: "Naruto",
            title_english: "Naruto",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/13/17405.jpg" } },
            score: 8.0,
            type: "TV",
            episodes: 220
        },
        {
            mal_id: 13601,
            title: "Psycho-Pass",
            title_english: "Psycho-Pass",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/5/43399.jpg" } },
            score: 8.4,
            type: "TV",
            episodes: 22
        }
    ];
}

function getSampleMovies() {
    return [
        {
            mal_id: 32281,
            title: "Kimi no Na wa.",
            title_english: "Your Name",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/5/87048.jpg" } },
            score: 8.9,
            year: 2016,
            type: "Movie"
        },
        {
            mal_id: 28851,
            title: "Koe no Katachi",
            title_english: "A Silent Voice",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1122/96435.jpg" } },
            score: 8.9,
            year: 2016,
            type: "Movie"
        },
        {
            mal_id: 19815,
            title: "No Game No Life: Zero",
            title_english: "No Game No Life Zero",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1084/92371.jpg" } },
            score: 8.5,
            year: 2017,
            type: "Movie"
        },
        {
            mal_id: 48561,
            title: "Gekijouban Jujutsu Kaisen 0",
            title_english: "Jujutsu Kaisen 0",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1813/119718.jpg" } },
            score: 8.7,
            year: 2021,
            type: "Movie"
        },
        {
            mal_id: 33050,
            title: "Fate/stay night Movie: Heaven's Feel - III. Spring Song",
            title_english: "Fate/stay night: Heaven's Feel III",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/1142/105957.jpg" } },
            score: 8.7,
            year: 2020,
            type: "Movie"
        },
        {
            mal_id: 199,
            title: "Sen to Chihiro no Kamikakushi",
            title_english: "Spirited Away",
            images: { jpg: { large_image_url: "https://cdn.myanimelist.net/images/anime/6/79597.jpg" } },
            score: 8.8,
            year: 2001,
            type: "Movie"
        }
    ];
}

// ==================== INTRO SPLASH & INITIALIZATION ====================

let introDismissTimer = null;
let aiHintPeekTimer = null;

function peekAIChatHint() {
    const hint = document.getElementById('aiFabHint');
    const win = document.getElementById('aiChatWindow');
    if (!hint || win?.classList.contains('open')) return;
    hint.classList.add('is-peeking');
    clearTimeout(aiHintPeekTimer);
    aiHintPeekTimer = setTimeout(() => {
        hint.classList.remove('is-peeking');
    }, 3600);
}

function dismissIntroSplash(immediate = false) {
    const splash = document.getElementById('introSplash');
    if (!splash || splash.classList.contains('hidden')) return;
    clearTimeout(introDismissTimer);
    if (immediate) {
        splash.classList.add('hidden');
        peekAIChatHint();
        return;
    }
    if (splash.classList.contains('is-leaving')) return;
    splash.classList.add('is-leaving');
    setTimeout(() => {
        splash.classList.add('hidden');
        peekAIChatHint();
    }, 520);
}

function initIntroSplash() {
    const splash = document.getElementById('introSplash');
    if (!splash) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReduced) {
        dismissIntroSplash(true);
        return;
    }
    introDismissTimer = setTimeout(() => dismissIntroSplash(false), 1850);
}

function forceScrollTopOnStart() {
    const hash = window.location.hash || '';
    if (hash && !hash.startsWith('#info-') && !hash.startsWith('#episodes-')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

window.addEventListener('DOMContentLoaded', async () => {
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }
    forceScrollTopOnStart();
    initIntroSplash();
    initThemeToggle();
    initializeUserSystem();
    initSearch();
    initContactForm();
    initSectionNavLinks();
    handleEscapeAndOutsideClicks();
    renderWatchlist();

    const aiInput = document.getElementById('aiInput');
    if (aiInput) {
        aiInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                askAI();
            }
        });
    }

    await Promise.allSettled([
        loadHeroBanners(),
        loadTrending(),
        loadPopularSeries(),
        loadMovies()
    ]);
    forceScrollTopOnStart();
});
