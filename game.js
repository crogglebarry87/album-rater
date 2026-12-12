const STORAGE_KEY = 'side-a-records-v1';
const ARTIST_STORAGE_KEY = 'side-a-artists-v1';
const SHELF_ROWS_KEY = 'side-a-shelf-rows-v1';
const THEME_KEY = 'side-a-theme-v1';
const ARTIST_RATING_KEY = 'side-a-artist-rating-mode-v1';
const ACCENT_COLOR_KEY = 'side-a-accent-color-v1';
const COVER_ACCENT_KEY = 'side-a-cover-accent-v1';
const DYNAMIC_COVER_ACCENT_KEY = 'side-a-dynamic-cover-accent-v1';
const RECENT_ACCENT_COLORS_KEY = 'side-a-recent-accent-colors-v1';
const DEFAULT_ACCENT_COLOR = '#4ca1d7';
const BORDER_THICKNESS_KEY = 'side-a-border-thickness-v1';
const FONT_SIZE_KEY = 'side-a-font-size-v1';
const REDUCE_MOTION_KEY = 'side-a-reduce-motion-v1';
const COMPACT_SHELF_KEY = 'side-a-compact-shelf-v1';
const SHOW_SHARED_USERNAME_KEY = 'side-a-show-username-in-shares-v1';
const SHOW_RECENT_USERNAME_KEY = 'side-a-show-username-in-recent-v1';
const SHOW_RECENT_TRACK_RATINGS_KEY = 'side-a-show-track-ratings-in-recent-v1';
const SHOW_RECENT_RELEASES_KEY = 'side-a-show-releases-in-recent-v1';
const CATALOG_PROVIDER_KEY = 'side-a-catalog-provider-v1';
const PLAYBACK_PROVIDER_KEY = 'side-a-playback-provider-v1';
let accentColor = loadAccentColor();
let savedAccentColor = accentColor;
let dynamicAccentReturnColor = accentColor;
let coverAccent = loadCoverAccent();
let coverAccentPickerActive = false;
let dynamicCoverAccent = loadBooleanSetting(DYNAMIC_COVER_ACCENT_KEY, true);
const coverAccentColorCache = new Map();
let coverAccentHoverToken = 0;
let recentAccentColors = loadRecentAccentColors();
let recentAccentSaveTimer = 0;
let borderThickness = loadBorderThickness();
let fontSizePercent = loadFontSizePercent();
let reduceMotion = loadBooleanSetting(REDUCE_MOTION_KEY, false);
let compactShelf = loadBooleanSetting(COMPACT_SHELF_KEY, false);
let showUsernameInSharedRatings = loadBooleanSetting(SHOW_SHARED_USERNAME_KEY, true);
let showUsernameInRecentlyRated = loadBooleanSetting(SHOW_RECENT_USERNAME_KEY, false);
let showTrackRatingsInRecentlyRated = loadBooleanSetting(SHOW_RECENT_TRACK_RATINGS_KEY, true);
let showRatedReleasesInRecentlyRated = loadBooleanSetting(SHOW_RECENT_RELEASES_KEY, true);
function loadArtistRatingMode() {
  try { return localStorage.getItem(ARTIST_RATING_KEY) === 'releases' ? 'releases' : 'songs'; }
  catch { return 'songs'; }
}
function loadAccentColor() {
  try {
    const saved = localStorage.getItem(ACCENT_COLOR_KEY);
    return /^#[\da-f]{6}$/i.test(saved || '') ? saved.toLowerCase() : DEFAULT_ACCENT_COLOR;
  } catch { return DEFAULT_ACCENT_COLOR; }
}
function loadCoverAccent() {
  try {
    const saved = JSON.parse(localStorage.getItem(COVER_ACCENT_KEY) || 'null');
    return saved && typeof saved.url === 'string' && /^#[\da-f]{6}$/i.test(saved.color || '')
      ? {url: saved.url, color: saved.color.toLowerCase(), label: String(saved.label || 'Selected cover')}
      : null;
  } catch { return null; }
}
function loadRecentAccentColors() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_ACCENT_COLORS_KEY) || '[]');
    return Array.isArray(saved) ? [...new Set(saved.filter(value => /^#[\da-f]{6}$/i.test(value)).map(value => value.toLowerCase()))].slice(0, 6) : [];
  } catch { return []; }
}
function loadBorderThickness() {
  try {
    const saved = Number.parseInt(localStorage.getItem(BORDER_THICKNESS_KEY), 10);
    return Number.isInteger(saved) ? Math.min(4, Math.max(0, saved)) : 1;
  } catch { return 1; }
}
function loadFontSizePercent() {
  try {
    const saved = Number.parseInt(localStorage.getItem(FONT_SIZE_KEY), 10);
    return Number.isInteger(saved) ? Math.min(125, Math.max(80, Math.round(saved / 5) * 5)) : 100;
  } catch { return 100; }
}
function loadBooleanSetting(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved == null ? fallback : saved === 'true';
  } catch { return fallback; }
}

function syncOpenDialogScrollLock() {
  document.documentElement.classList.toggle('has-open-dialog', Boolean(document.querySelector('dialog[open]')));
}

const dialogScrollLockObserver = new MutationObserver(syncOpenDialogScrollLock);
dialogScrollLockObserver.observe(document.body, {subtree: true, attributes: true, attributeFilter: ['open']});
syncOpenDialogScrollLock();
const DELETE_ACCOUNT_CONFIRMATION = 'i want to delete my account';
const COLLECTION_TABLE = 'side_a_collections';
const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
const API = 'https://itunes.apple.com';
const CATALOG_PROVIDERS = ['itunes', 'spotify', 'apple'];
let playbackProvider = loadPlaybackProvider();
const catalogTokenCache = new Map();
const catalogTokenRequests = new Map();
const communityRatingCache = new Map();
const communityRatingRequests = new Map();
const SHELF_ROW_TYPES = {
  all: {title: 'Releases', empty: 'Your saved records will appear here.'},
  songs: {title: 'Songs', empty: 'No songs match this row yet.'},
  artists: {title: 'Artists', empty: 'Save artists from search to see them here.'},
  custom: {title: 'Custom mix', empty: 'Choose items to show in this row.'}
};

function normalizeShelfRows(parsed) {
  if (!Array.isArray(parsed)) return [{id: 'all-music', type: 'all', title: 'Releases', sortBy: 'recent', filters: {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []}}, {id: 'saved-artists', type: 'artists', title: 'Artists', sortBy: 'recent', filters: {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []}}];
  const removedCategoryRows = parsed.some(row => row && ['albums', 'eps', 'singles'].includes(row.type));
  const rows = parsed.filter(row => row && SHELF_ROW_TYPES[row.type] && typeof row.id === 'string').map(row => ({
    ...row,
    title: row.type === 'all' && (typeof row.title !== 'string' || !row.title.trim() || row.title.trim().toLocaleLowerCase() === 'all music') ? 'Releases' : typeof row.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 60) : SHELF_ROW_TYPES[row.type].title,
    sortBy: (row.type === 'artists' ? ['recent', 'title', 'rating', 'custom'] : ['recent', 'title', 'artist', 'rating', 'custom']).includes(row.sortBy) ? row.sortBy : 'recent',
    customOrder: Array.isArray(row.customOrder) ? row.customOrder.map(String) : [],
    filters: {
      artistKeys: Array.isArray(row.filters?.artistKeys) ? row.filters.artistKeys.map(String) : [],
      releaseIds: Array.isArray(row.filters?.releaseIds) ? row.filters.releaseIds.map(String) : [],
      releaseTypes: Array.isArray(row.filters?.releaseTypes) ? row.filters.releaseTypes.filter(type => ['album', 'ep', 'single'].includes(type)) : [],
      trackIds: Array.isArray(row.filters?.trackIds) ? row.filters.trackIds.map(String) : [],
      itemRefs: Array.isArray(row.filters?.itemRefs) ? row.filters.itemRefs.map(String) : []
    }
  }));
  if (removedCategoryRows && !rows.some(row => row.type === 'all')) rows.unshift({id: 'all-music', type: 'all', title: 'Releases', sortBy: 'recent', filters: {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []}});
  return rows;
}

function loadShelfRows() {
  try {
    const stored = localStorage.getItem(SHELF_ROWS_KEY);
    if (stored === null) return normalizeShelfRows(null);
    return normalizeShelfRows(JSON.parse(stored));
  } catch { return normalizeShelfRows(null); }
}

let records = loadRecords();
let savedArtists = loadSavedArtists();
let activePage = 'shelf';
let statsSelection = '';
let statsComparisons = [];
let statsChartType = 'bar';
const STATS_MAX_COMPARISONS = 5;
let songMatchup = null;
let activeFilter = 'all';
let shelfRows = loadShelfRows();
let activeShelfFilterRowId = null;
let shelfPointerDrag = null;
let suppressShelfClick = false;
let artistRatingMode = loadArtistRatingMode();
let currentRecordId = null;
let currentPreviewRecord = null;
let currentSharedRelease = false;
let currentSharedBy = '';
let currentEditionId = null;
let editionLookupRequestId = 0;
let reorderMode = false;
let trackPointerDrag = null;
let currentArtist = null;
let artistReturnPage = 'discover';
let searchMatches = [];
let searchArtistMatches = [];
let searchSongMatches = [];
let popularAlbums = [];
let popularArtists = [];
let recentlyRatedItems = [];
let recentlyRatedLoopWidth = 0;
let recentlyRatedFrame = 0;
let recentlyRatedFrameTime = 0;
let recentlyRatedScrollAdjusting = false;
let recentlyRatedManualScroll = false;
let recentlyRatedDrag = null;
let recentlyRatedIgnoreClick = false;
let recentlyRatedRequestId = 0;
let recentlyRatedLoaded = false;
let recentlyRatedStatus = '';
let popularRequestId = 0;
let popularLoaded = false;
let discoverHasSearched = false;
let searchSort = 'popular';
let searchTimer = null;
let searchRequestId = 0;
let suggestionRequestId = 0;
let liveSuggestions = [];
let activeSuggestionIndex = -1;
let artistRequestId = 0;
let supabaseClient = null;
let currentUser = null;
let guestModeSelected = false;
let sharedReleaseStarted = false;
const PENDING_CONFIRMATION_KEY = 'side-a-unverified-signup-email-v1';
const UNVERIFIED_LOGIN_KEY = 'side-a-unverified-login-email-v1';
let currentProfileUsername = '';
let accountShelfRequestId = 0;
let passwordRecoveryMode = false;
let activeStorageKey = STORAGE_KEY;
let activeArtistStorageKey = ARTIST_STORAGE_KEY;
let cloudSaveQueue = Promise.resolve();
let cloudShelfRowsSupported = true;
let authMode = 'signin';

const $ = (selector, root = document) => root.querySelector(selector);
function updateEntryScreen(signedIn = Boolean(currentUser)) {
  const showWelcome = !signedIn && !guestModeSelected;
  $('#entry-loading').hidden = true;
  $('#welcome-screen').hidden = !showWelcome;
  $('#app-shell').hidden = showWelcome;
  if (!showWelcome && !sharedReleaseStarted) {
    sharedReleaseStarted = true;
    void openSharedReleaseFromUrl();
  }
}

async function showBuildCommit() {
  const link = $('#build-commit');
  if (!link) return;
  try {
    const response = await fetch('build-info.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('Build metadata unavailable');
    const commit = String((await response.json()).commit || '');
    if (!/^[\da-f]{7,40}$/i.test(commit)) throw new Error('Invalid build metadata');
    link.textContent = commit.slice(0, 7);
    link.href = `https://github.com/crogglebarry87/album-rater/commit/${commit}`;
    link.title = `View commit ${commit}`;
  } catch {
    let commit = '8384454';
    try {
      const response = await fetch('https://api.github.com/repos/crogglebarry87/album-rater/commits/main', {cache: 'no-store'});
      if (!response.ok) throw new Error('Latest commit unavailable');
      const latestCommit = String((await response.json()).sha || '');
      if (/^[\da-f]{7,40}$/i.test(latestCommit)) commit = latestCommit;
    } catch {}
    link.textContent = commit.slice(0, 7);
    link.href = `https://github.com/crogglebarry87/album-rater/commit/${commit}`;
    link.title = `View commit ${commit}`;
  }
}
void showBuildCommit();
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const artwork = (url, size = 600) => url ? url.replace(/\d+x\d+bb\./, `${size}x${size}bb.`) : '';

function normalizeCatalogProvider(provider) {
  return CATALOG_PROVIDERS.includes(provider) ? provider : 'itunes';
}

function normalizePlaybackProvider(provider) {
  return provider === 'apple' ? 'apple' : 'spotify';
}

function loadPlaybackProvider() {
  try { return normalizePlaybackProvider(localStorage.getItem(PLAYBACK_PROVIDER_KEY) || localStorage.getItem(CATALOG_PROVIDER_KEY)); }
  catch { return 'spotify'; }
}

function catalogEntityId(provider, id) {
  return provider === 'itunes' ? String(id) : `${provider}:${id}`;
}

function catalogEntityParts(value, providerHint = 'itunes') {
  const match = /^(spotify|apple):(.+)$/.exec(String(value ?? ''));
  return match ? {provider: match[1], id: match[2]} : {provider: normalizeCatalogProvider(providerHint), id: String(value ?? '')};
}

function trackPlaybackLink(record, track) {
  const sourceProvider = record.catalogProvider || catalogEntityParts(record.id).provider;
  const trackParts = catalogEntityParts(track.id, sourceProvider);
  const albumParts = catalogEntityParts(record.id, sourceProvider);
  const service = playbackProvider === 'apple' ? 'Apple Music' : 'Spotify';
  const query = [track.name, track.artist || record.artist, record.title]
    .filter(Boolean)
    .join(' ');
  const appleSearchUrl = `itmss://music.apple.com/us/search?term=${encodeURIComponent(query)}`;
  const url = playbackProvider === 'spotify'
    ? trackParts.provider === 'spotify'
      ? `spotify:track:${encodeURIComponent(trackParts.id)}`
      : `spotify:search:${encodeURIComponent(query).replace(/%20/g, '+')}`
    : trackParts.provider === 'spotify' || albumParts.provider === 'spotify'
      ? appleSearchUrl
      : `itmss://music.apple.com/us/album/${encodeURIComponent(albumParts.id)}?i=${encodeURIComponent(trackParts.id)}`;
  return {service, url};
}

function artistPlaybackLink(artist) {
  const sourceProvider = artist.catalogProvider || catalogEntityParts(artist.artistId).provider;
  const artistParts = catalogEntityParts(artist.artistId, sourceProvider);
  const service = playbackProvider === 'apple' ? 'Apple Music' : 'Spotify';
  const query = artist.artistName || '';
  const appleSearchUrl = `itmss://music.apple.com/us/search?term=${encodeURIComponent(query)}`;
  const url = playbackProvider === 'spotify'
    ? artistParts.provider === 'spotify'
      ? `spotify:artist:${encodeURIComponent(artistParts.id)}`
      : `spotify:search:${encodeURIComponent(query).replace(/%20/g, '+')}`
    : artistParts.provider === 'spotify'
      ? appleSearchUrl
      : `itmss://music.apple.com/us/artist/${encodeURIComponent(artistParts.id)}`;
  return {service, url};
}

async function getCatalogToken(provider) {
  const cached = catalogTokenCache.get(provider);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
  if (!supabaseClient || !currentUser) throw new Error(`Sign in to use the ${provider === 'apple' ? 'Apple Music' : 'Spotify'} catalog.`);
  if (catalogTokenRequests.has(provider)) return catalogTokenRequests.get(provider);
  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const {data, error} = await supabaseClient.functions.invoke('catalog-token', {body: {provider}, signal: controller.signal});
      if (error) {
        let message = error.message || `Could not connect to ${provider === 'apple' ? 'Apple Music' : 'Spotify'}.`;
        try {
          const details = await error.context?.clone?.().json();
          if (details?.error) message = details.error;
        } catch {}
        throw new Error(message);
      }
      if (!data?.token) throw new Error(data?.error || `The ${provider === 'apple' ? 'Apple Music' : 'Spotify'} catalog is not configured yet.`);
      catalogTokenCache.set(provider, {token: data.token, expiresAt: Date.now() + Number(data.expiresIn || 3000) * 1000});
      return data.token;
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`${provider === 'apple' ? 'Apple Music' : 'Spotify'} sign-in request timed out. Check your connection and try again.`);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  })();
  catalogTokenRequests.set(provider, request);
  try { return await request; }
  finally { if (catalogTokenRequests.get(provider) === request) catalogTokenRequests.delete(provider); }
}

async function requestMusicCatalog(provider, url) {
  const token = await getCatalogToken(provider);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {headers: {Authorization: `Bearer ${token}`}, signal: controller.signal});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || data.errors?.[0]?.detail || `${provider === 'apple' ? 'Apple Music' : 'Spotify'} catalog request failed (${response.status}).`);
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`${provider === 'apple' ? 'Apple Music' : 'Spotify'} search timed out. Check the catalog credentials and connection, then try again.`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function appleArtwork(url, size = 600) {
  return String(url || '').replace(/\{w\}/g, String(size)).replace(/\{h\}/g, String(size)).replace(/\{f\}/g, 'jpg');
}

function normalizeSpotifyAlbum(album) {
  const artist = album.artists?.[0];
  return {
    collectionId: catalogEntityId('spotify', album.id), catalogProvider: 'spotify',
    collectionName: album.name, artistName: album.artists?.map(item => item.name).join(', ') || '',
    artistId: artist?.id ? catalogEntityId('spotify', artist.id) : null,
    artworkUrl100: album.images?.[0]?.url || '', releaseDate: album.release_date || '',
    trackCount: album.total_tracks || 0, collectionType: album.album_type
  };
}

function normalizeAppleAlbum(item) {
  const attributes = item.attributes || {};
  return {
    collectionId: catalogEntityId('apple', item.id), catalogProvider: 'apple',
    collectionName: attributes.name || '', artistName: attributes.artistName || '',
    artistId: attributes.artistId ? catalogEntityId('apple', attributes.artistId) : null,
    artworkUrl100: appleArtwork(attributes.artwork?.url), releaseDate: attributes.releaseDate || '',
    trackCount: attributes.trackCount || 0, collectionType: 'album'
  };
}

function requestCatalog(url, callbackInPath = false) {
  return new Promise((resolve, reject) => {
    const callback = `sideACallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    let settled = false;
    const cleanup = () => {
      clearTimeout(timeout);
      script.remove();
      delete window[callback];
    };
    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      handler(value);
    };
    const timeout = setTimeout(() => finish(reject, new Error('The catalog took too long to respond.')), 15000);
    window[callback] = data => finish(resolve, data);
    script.onerror = () => finish(reject, new Error('The catalog could not be reached.'));
    script.src = callbackInPath
      ? url.replace(/\/json$/, `/callback=${encodeURIComponent(callback)}/json`)
      : `${url}${url.includes('?') ? '&' : '?'}callback=${encodeURIComponent(callback)}`;
    document.head.appendChild(script);
  });
}

function loadRecords(key = STORAGE_KEY) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.map(record => ({
      ...record,
      tracks: (record.tracks || []).map(track => ({...track, originalNumber: track.originalNumber ?? track.number}))
    })) : [];
  } catch { return []; }
}

function loadSavedArtists(key = ARTIST_STORAGE_KEY) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function saveCloudRecords(userId, albums = records, artists = savedArtists) {
  if (!supabaseClient || !userId) return Promise.resolve();
  const snapshot = JSON.parse(JSON.stringify(albums));
  const artistSnapshot = JSON.parse(JSON.stringify(artists));
  const shelfRowsSnapshot = JSON.parse(JSON.stringify(shelfRows));
  cloudSaveQueue = cloudSaveQueue.catch(() => {}).then(async () => {
    if (!currentUser || currentUser.id !== userId) return;
    setAccountSyncStatus('Saving your shelf…');
    const controller = new AbortController();
    let timeout;
    const payload = {user_id: userId, albums: snapshot, artists: artistSnapshot, updated_at: new Date().toISOString()};
    if (cloudShelfRowsSupported) payload.shelf_rows = shelfRowsSnapshot;
    const makeRequest = () => Promise.resolve(supabaseClient.from(COLLECTION_TABLE)
      .upsert(payload, {onConflict: 'user_id'}).abortSignal(controller.signal));
    let request = makeRequest();
    const timedOut = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(Object.assign(new Error('The request timed out.'), {name: 'TimeoutError'}));
      }, 15000);
    });
    let result;
    try {
      result = await Promise.race([request, timedOut]);
      if (result.error && cloudShelfRowsSupported && isMissingShelfRowsColumn(result.error)) {
        cloudShelfRowsSupported = false;
        delete payload.shelf_rows;
        result = await Promise.race([makeRequest(), timedOut]);
      }
    } finally {
      clearTimeout(timeout);
    }
    const {error} = result;
    if (error) throw error;
    if (currentUser?.id === userId) {
      setAccountSyncStatus(cloudShelfRowsSupported
        ? 'Your shelf is synced to your account.'
        : 'Your records are synced. Run the updated Supabase setup SQL to sync shelf rows.');
      $('#retry-cloud-shelf').hidden = true;
    }
  }).catch(error => {
    if (currentUser?.id === userId) {
      setAccountSyncStatus(`Sync failed: ${error.message}`);
      $('#retry-cloud-shelf').hidden = false;
    }
  });
  return cloudSaveQueue;
}

function saveRecords() {
  syncAllSongRatings();
  try { localStorage.setItem(activeStorageKey, JSON.stringify(records)); } catch {}
  renderLibrary();
  if (currentUser) saveCloudRecords(currentUser.id, records);
  if (currentRecordId) renderDetail(currentRecordId);
}

function saveArtistList() {
  try { localStorage.setItem(activeArtistStorageKey, JSON.stringify(savedArtists)); } catch {}
  renderLibrary();
  if (activePage === 'discover' && !discoverHasSearched && popularLoaded) renderPopularDiscover();
  if (currentUser) saveCloudRecords(currentUser.id, records, savedArtists);
}

function authMessage(message, kind = '') {
  const node = $('#auth-message');
  node.textContent = message;
  node.className = `auth-message ${kind}`;
}

function accountMessage(selector, message, kind = '') {
  const node = $(selector);
  node.textContent = message;
  node.className = `auth-message ${kind}`;
}

function updateRatingStorageNotice(status = $('#account-sync-status')?.textContent || '') {
  const notice = $('#rating-storage-notice');
  if (!notice) return;
  const unverifiedLogin = (() => { try { return Boolean(localStorage.getItem(UNVERIFIED_LOGIN_KEY)); } catch { return false; } })();
  const emailUnconfirmed = currentUser && !(currentUser.email_confirmed_at || currentUser.confirmed_at);
  const unverifiedPrefix = unverifiedLogin || emailUnconfirmed ? 'SIGNED IN (UNVERIFIED) · ' : '';
  if (!currentUser) {
    notice.textContent = unverifiedLogin
      ? 'SIGNED IN (UNVERIFIED) · RATINGS ARE SAVED ON THIS DEVICE'
      : 'YOUR RATINGS ARE SAVED ON THIS DEVICE · NOT IN CLOUD';
  } else if (/^(Cloud shelf unavailable|Sync failed|Could not sign out|Account deleted)/i.test(status)) {
    notice.textContent = `${unverifiedPrefix}CLOUD SYNC FAILED · LATEST RATINGS SAVED LOCALLY`;
  } else if (/^Saving/i.test(status)) {
    notice.textContent = `${unverifiedPrefix}SAVING YOUR RATINGS TO THE CLOUD`;
  } else if (/^Your (shelf is|records are) synced/i.test(status)) {
    notice.textContent = `${unverifiedPrefix}YOUR RATINGS ARE SAVED TO THE CLOUD`;
  } else {
    notice.textContent = `${unverifiedPrefix}CHECKING CLOUD SYNC STATUS`;
  }
}

function setAccountSyncStatus(message) {
  $('#account-sync-status').textContent = message;
  updateRatingStorageNotice(message);
}

function isMissingShelfRowsColumn(error) {
  const message = `${error?.message || ''} ${error?.details || ''}`;
  return /shelf_rows/i.test(message) && /(column|schema cache|does not exist|could not find)/i.test(message);
}

function resetPasswordVisibility() {
  [
    ['auth-password', 'password-toggle', 'password'],
    ['current-password', 'current-password-toggle', 'current password'],
    ['new-password', 'new-password-toggle', 'new password'],
    ['confirm-new-password', 'confirm-new-password-toggle', 'confirmed password'],
    ['recovery-new-password', 'recovery-new-password-toggle', 'new password'],
    ['recovery-confirm-password', 'recovery-confirm-password-toggle', 'confirmed password']
  ].forEach(([inputId, toggleId, label]) => {
    $(`#${inputId}`).type = 'password';
    $(`#${toggleId}`).setAttribute('aria-label', `Show ${label}`);
    $(`#${toggleId}`).setAttribute('aria-pressed', 'false');
  });
}

function bindPasswordToggle(inputId, toggleId, label) {
  $(`#${toggleId}`).addEventListener('click', () => {
    const password = $(`#${inputId}`);
    const toggle = $(`#${toggleId}`);
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${label}`);
    toggle.setAttribute('aria-pressed', String(show));
  });
}

function updateAuthUI() {
  const configured = Boolean(supabaseClient);
  const signedIn = Boolean(currentUser);
  const pendingConfirmationEmail = (() => { try { return localStorage.getItem(PENDING_CONFIRMATION_KEY) || ''; } catch { return ''; } })();
  const unverifiedLoginEmail = (() => { try { return localStorage.getItem(UNVERIFIED_LOGIN_KEY) || ''; } catch { return ''; } })();
  const unverifiedLogin = Boolean(unverifiedLoginEmail) && !signedIn;
  const emailUnconfirmed = signedIn && !(currentUser.email_confirmed_at || currentUser.confirmed_at);
  const confirmationAvailable = Boolean(pendingConfirmationEmail || (emailUnconfirmed && currentUser.email));
  $('#show-username-in-recent').disabled = !signedIn;
  $('#show-track-ratings-in-recent').disabled = !signedIn;
  $('#show-releases-in-recent').disabled = !signedIn;
  $('#recent-privacy-signin-note').hidden = signedIn;
  $('#sign-in-button').hidden = signedIn || unverifiedLogin;
  $('#send-confirmation-button').hidden = !configured || !confirmationAvailable || (!signedIn && !unverifiedLogin);
  $('#topbar-note').innerHTML = unverifiedLogin || emailUnconfirmed
    ? '<span class="status-dot"></span> SIGNED IN · EMAIL UNVERIFIED'
    : !signedIn && pendingConfirmationEmail
      ? '<span class="status-dot"></span> GUEST · EMAIL UNCONFIRMED'
    : '<span class="status-dot"></span> YOUR PERSONAL LISTENING LOG';
  $('#auth-config-note').hidden = configured;
  $('#auth-form-panel').hidden = !configured || signedIn || passwordRecoveryMode;
  $('#auth-signed-in').hidden = !signedIn || passwordRecoveryMode;
  $('#settings-account-guest').hidden = (signedIn || unverifiedLogin) && !passwordRecoveryMode;
  $('#settings-account-unverified').hidden = !unverifiedLogin;
  $('#auth-recovery-panel').hidden = !passwordRecoveryMode;
  $('#auth-switch').hidden = !configured || signedIn || passwordRecoveryMode;
  $('#password-reset-button').hidden = authMode !== 'signin';
  $('#resend-confirmation-link-button').hidden = !configured || signedIn || passwordRecoveryMode || authMode !== 'signin';
  $('#signup-username-field').hidden = authMode !== 'signup' || signedIn || passwordRecoveryMode;
  $('#signup-username').required = authMode === 'signup' && !signedIn && !passwordRecoveryMode;
  $('#auth-email').type = authMode === 'signup' ? 'email' : 'text';
  $('#auth-email').autocomplete = authMode === 'signup' ? 'email' : 'username';
  $('#auth-identifier-label').childNodes[0].textContent = authMode === 'signup' ? 'Email' : 'Username or email';
  $('#auth-email').placeholder = authMode === 'signup' ? 'you@example.com' : 'Username or email';
  $('#playback-provider').value = normalizePlaybackProvider(playbackProvider);
  if (passwordRecoveryMode) {
    $('#auth-title').textContent = 'Reset your password';
    $('#auth-description').textContent = 'Choose a new password for your account.';
  } else if (signedIn) {
    $('#auth-title').textContent = 'Your account';
    $('#auth-description').textContent = 'Your records and saved artists are connected to this account.';
    $('#auth-email-display').textContent = currentUser.email || 'Signed in';
    $('#account-username').value = currentProfileUsername || String(currentUser.user_metadata?.username || '');
  } else if (configured) {
    $('#auth-title').textContent = authMode === 'signup' ? 'Create account' : 'Sign in';
    $('#auth-description').textContent = authMode === 'signup' ? 'Create an account to keep your shelf and ratings across devices.' : 'Sign in to keep your shelf and ratings with your account.';
    $('#auth-submit').textContent = authMode === 'signup' ? 'Create account' : 'Sign in';
    $('#auth-switch').textContent = authMode === 'signup' ? 'Already have an account? Sign in' : 'New to Side A? Create an account';
    $('#auth-password').autocomplete = authMode === 'signup' ? 'new-password' : 'current-password';
  }
  updateRatingStorageNotice();
}

async function loadOwnProfileUsername(user) {
  if (!supabaseClient || !user?.id) return;
  try {
    const {data, error} = await supabaseClient.from('side_a_profiles')
      .select('user_id, username, show_username_in_recently_rated, show_track_ratings_in_recently_rated, show_rated_releases_in_recently_rated').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (currentUser?.id !== user.id) return;
    currentProfileUsername = String(data?.username || '').toLowerCase();
    showUsernameInRecentlyRated = data?.show_username_in_recently_rated === true;
    showTrackRatingsInRecentlyRated = data?.show_track_ratings_in_recently_rated !== false;
    showRatedReleasesInRecentlyRated = data?.show_rated_releases_in_recently_rated !== false;
    try {
      localStorage.setItem(SHOW_RECENT_USERNAME_KEY, String(showUsernameInRecentlyRated));
      localStorage.setItem(SHOW_RECENT_TRACK_RATINGS_KEY, String(showTrackRatingsInRecentlyRated));
      localStorage.setItem(SHOW_RECENT_RELEASES_KEY, String(showRatedReleasesInRecentlyRated));
    } catch {}
    applyUsernamePrivacy(false);
    updateAuthUI();
    if (activePage === 'discover') void loadRecentlyRatedReleases(true);
  } catch {
    // Keep the auth metadata fallback if the profile table is unavailable.
  }
}

async function loadAccountShelf(user, forceReload = false) {
  if (!forceReload && currentUser?.id === user?.id) return;
  const requestId = ++accountShelfRequestId;
  const guestRecords = records;
  const guestArtistList = savedArtists;
  currentUser = user;
  currentProfileUsername = String(user.user_metadata?.username || '').toLowerCase();
  void loadOwnProfileUsername(user);
  playbackProvider = normalizePlaybackProvider(user.user_metadata?.playback_provider || user.user_metadata?.catalog_provider || loadPlaybackProvider());
  try { localStorage.setItem(PLAYBACK_PROVIDER_KEY, playbackProvider); } catch {}
  activeStorageKey = `${STORAGE_KEY}:${user.id}`;
  activeArtistStorageKey = `${ARTIST_STORAGE_KEY}:${user.id}`;
  const cachedRecords = loadRecords(activeStorageKey);
  const cachedArtists = loadSavedArtists(activeArtistStorageKey);
  updateAuthUI();
  setAccountSyncStatus('Loading your saved shelf…');
  $('#retry-cloud-shelf').hidden = true;

  const controller = new AbortController();
  let timeout;
  const timedOut = new Promise(resolve => {
    timeout = setTimeout(() => {
      controller.abort();
      resolve({data: null, error: Object.assign(new Error('The request timed out.'), {name: 'TimeoutError'})});
    }, 15000);
  });
  let result;
  try {
    const request = Promise.resolve(supabaseClient.from(COLLECTION_TABLE).select('albums, artists, shelf_rows').eq('user_id', user.id)
      .abortSignal(controller.signal).maybeSingle()).catch(requestError => ({data: null, error: requestError}));
    result = await Promise.race([request, timedOut]);
    if (result.error && isMissingShelfRowsColumn(result.error)) {
      cloudShelfRowsSupported = false;
      const legacyRequest = Promise.resolve(supabaseClient.from(COLLECTION_TABLE).select('albums, artists').eq('user_id', user.id)
        .abortSignal(controller.signal).maybeSingle()).catch(requestError => ({data: null, error: requestError}));
      result = await Promise.race([legacyRequest, timedOut]);
    }
  } catch (requestError) {
    result = {data: null, error: requestError};
  } finally {
    clearTimeout(timeout);
  }
  const {data, error} = result;
  if (requestId !== accountShelfRequestId || currentUser?.id !== user.id) return;
  if (error) {
    records = cachedRecords.length ? cachedRecords : guestRecords;
    savedArtists = cachedArtists.length ? cachedArtists : guestArtistList;
    if (syncAllSongRatings()) try { localStorage.setItem(activeStorageKey, JSON.stringify(records)); } catch {}
    const message = error.name === 'AbortError' || error.name === 'TimeoutError'
      ? 'The request timed out. Check your connection and try again.'
      : error.message;
    setAccountSyncStatus(`Cloud shelf unavailable: ${message}`);
    $('#retry-cloud-shelf').hidden = false;
    renderLibrary();
    return;
  }

  if (data && Array.isArray(data.albums)) {
    records = data.albums;
    savedArtists = Array.isArray(data.artists) ? data.artists : [];
    if (Array.isArray(data.shelf_rows)) shelfRows = normalizeShelfRows(data.shelf_rows);
    setAccountSyncStatus(cloudShelfRowsSupported
      ? 'Your shelf is synced to your account.'
      : 'Your records are synced. Run the updated Supabase setup SQL to sync shelf rows.');
  } else {
    records = cachedRecords.length ? cachedRecords : guestRecords;
    savedArtists = cachedArtists.length ? cachedArtists : guestArtistList;
  }
  const songRatingsReconciled = syncAllSongRatings();
  try { localStorage.setItem(activeStorageKey, JSON.stringify(records)); } catch {}
  try { localStorage.setItem(activeArtistStorageKey, JSON.stringify(savedArtists)); } catch {}
  try { localStorage.setItem(SHELF_ROWS_KEY, JSON.stringify(shelfRows)); } catch {}
  $('#retry-cloud-shelf').hidden = true;
  renderLibrary();
  if (!data || !Array.isArray(data.shelf_rows) || songRatingsReconciled) void saveCloudRecords(user.id, records, savedArtists);
  if (activePage === 'discover' && !discoverHasSearched) void loadPopularDiscover(true);
}

async function handleAuthSession(session) {
  const user = session?.user || null;
  recentlyRatedRequestId++;
  recentlyRatedItems = [];
  recentlyRatedLoaded = false;
  recentlyRatedStatus = '';
  if (!user) {
    const unverifiedLogin = (() => { try { return Boolean(localStorage.getItem(UNVERIFIED_LOGIN_KEY)); } catch { return false; } })();
    accountShelfRequestId += 1;
    currentUser = null;
    currentProfileUsername = '';
    playbackProvider = loadPlaybackProvider();
    guestModeSelected = unverifiedLogin;
    passwordRecoveryMode = false;
    activeStorageKey = STORAGE_KEY;
    activeArtistStorageKey = ARTIST_STORAGE_KEY;
    records = loadRecords(STORAGE_KEY);
    savedArtists = loadSavedArtists(ARTIST_STORAGE_KEY);
    if (syncAllSongRatings()) try { localStorage.setItem(STORAGE_KEY, JSON.stringify(records)); } catch {}
    updateAuthUI();
    renderLibrary();
    updateEntryScreen(false);
    if (activePage === 'discover' && !discoverHasSearched) void loadPopularDiscover(true);
    return;
  }
  guestModeSelected = false;
  updateEntryScreen(true);
  if (user.email_confirmed_at || user.confirmed_at) {
    try { localStorage.removeItem(PENDING_CONFIRMATION_KEY); } catch {}
    try { localStorage.removeItem(UNVERIFIED_LOGIN_KEY); } catch {}
  } else {
    const email = String(user.email || '').trim();
    if (email) {
      try {
        localStorage.setItem(PENDING_CONFIRMATION_KEY, email);
        localStorage.setItem(UNVERIFIED_LOGIN_KEY, email);
      } catch {}
    }
  }
  await loadAccountShelf(user);
}

function initializeAuth() {
  const config = window.SIDE_A_SUPABASE_CONFIG || {};
  const configured = typeof config.url === 'string' && config.url.startsWith('https://') &&
    typeof config.publishableKey === 'string' && config.publishableKey.length > 10;
  if (configured && window.supabase?.createClient) {
    supabaseClient = window.supabase.createClient(config.url, config.publishableKey);
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        guestModeSelected = false;
        try { localStorage.removeItem(UNVERIFIED_LOGIN_KEY); } catch {}
      }
      if (event === 'PASSWORD_RECOVERY') {
        passwordRecoveryMode = true;
        setTimeout(() => {
          updateAuthUI();
          if (!$('#auth-dialog').open) $('#auth-dialog').showModal();
          $('#recovery-new-password').focus();
        }, 0);
      }
      setTimeout(() => handleAuthSession(session), 0);
    });
    supabaseClient.auth.getSession().then(({data, error}) => {
      if (error) {
        authMessage(error.message, 'error');
        void handleAuthSession(null);
      }
      else handleAuthSession(data.session);
    }).catch(error => {
      authMessage(error.message || 'Could not check your sign-in status.', 'error');
      void handleAuthSession(null);
    });
  } else if (configured) {
    $('#auth-config-note').textContent = 'The sign-in library did not load. Check your internet connection and reload the page.';
  }
  updateAuthUI();
  if (!configured || !window.supabase?.createClient) updateEntryScreen(false);
}

async function submitAuth(event) {
  event.preventDefault();
  if (!supabaseClient) return;
  const identifier = $('#auth-email').value.trim();
  const password = $('#auth-password').value;
  const username = $('#signup-username').value.trim().toLowerCase();
  const signupPlaybackProvider = normalizePlaybackProvider(playbackProvider);
  const submit = $('#auth-submit');
  if (authMode === 'signup' && !USERNAME_PATTERN.test(username)) {
    authMessage('Use a username with 3–20 letters, numbers, or underscores.', 'error');
    $('#signup-username').focus();
    return;
  }
  submit.disabled = true;
  submit.textContent = authMode === 'signup' ? 'Creating…' : 'Signing in…';
  authMessage('');
  const enterUnverifiedLogin = email => {
    const normalizedEmail = String(email || '').trim();
    if (normalizedEmail) {
      try {
        localStorage.setItem(PENDING_CONFIRMATION_KEY, normalizedEmail);
        localStorage.setItem(UNVERIFIED_LOGIN_KEY, normalizedEmail);
      } catch {}
    }
    guestModeSelected = true;
    updateAuthUI();
    updateEntryScreen(false);
    $('#auth-dialog').close();
  };
  try {
    if (authMode === 'signup') {
      const {data, error} = await supabaseClient.functions.invoke('username-auth', {body: {action: 'create-account', email: identifier, password, username, playbackProvider: signupPlaybackProvider}});
      if (error) {
        if (error.context instanceof Response) {
          let details;
          try { details = await error.context.json(); } catch {}
          if (details?.error) throw new Error(details.error);
        }
        throw error;
      }
      if (data?.error) throw new Error(data.error);
      try { localStorage.setItem(PENDING_CONFIRMATION_KEY, identifier); } catch {}
      authMode = 'signin';
      $('#auth-email').value = identifier;
      updateAuthUI();
      authMessage('Your account is created but unconfirmed. Resend the confirmation email below, then confirm and sign in to sync your shelf. You can also keep using Side A as a guest.', 'success');
    } else {
      if (!identifier.includes('@')) {
        const {data, error} = await supabaseClient.functions.invoke('username-auth', {body: {action: 'sign-in', username: identifier, password}});
        let details = data;
        if (error) {
          if (error.context instanceof Response) {
            try { details = await error.context.clone().json(); } catch {}
          }
          if (details?.error !== 'email_not_confirmed') throw new Error(details?.error || error.message || 'Invalid username or password.');
        }
        if (details?.error === 'email_not_confirmed') {
          const unconfirmedEmail = String(details.email || '').trim();
          if (unconfirmedEmail) $('#auth-email').value = unconfirmedEmail;
          enterUnverifiedLogin(unconfirmedEmail);
          return;
        } else {
          if (!details?.session) throw new Error(details?.error || 'Invalid username or password.');
          const {error: sessionError} = await supabaseClient.auth.setSession(details.session);
          if (sessionError) throw sessionError;
        }
      } else {
        const {error} = await supabaseClient.auth.signInWithPassword({email: identifier, password});
        if (error) {
          if (/email_not_confirmed|email not confirmed/i.test(`${error.code || ''} ${error.message || ''}`)) {
            enterUnverifiedLogin(identifier);
            return;
          } else {
            throw error;
          }
        }
      }
      $('#auth-dialog').close();
    }
  } catch (error) {
    let message = error.message || 'Could not complete sign in. Please try again.';
    if (authMode === 'signup' && /username.*taken|side_a_profiles|duplicate key|database error saving new user/i.test(error.message || '')) {
      message = 'That username or email may already be in use. Try another, or sign in to the existing account.';
    }
    authMessage(message, 'error');
  } finally {
    submit.disabled = false;
    updateAuthUI();
  }
}

function confirmationEmailErrorMessage(error) {
  const details = [error?.code, error?.message, error?.status].join(' ');
  if (/rate.?limit|over_email_send_rate_limit|too_many_requests/i.test(details)) {
    return 'Side A email sending is rate-limited right now. Please try again later.';
  }
  return 'Side A could not send the confirmation email. Please try again later.';
}

async function resendConfirmationEmail(email, button) {
  if (!supabaseClient || !email) return;
  button.disabled = true;
  const oldText = button.textContent;
  button.textContent = 'Sending…';
  try {
    const {error} = await supabaseClient.auth.resend({type: 'signup', email, options: {emailRedirectTo: window.location.origin}});
    if (error) throw error;
    authMessage(`If ${email} has an unconfirmed account, Side A sent a confirmation email. Check your inbox and spam folder.`, 'success');
    if (!$('#auth-dialog').open) $('#auth-dialog').showModal();
  } catch (error) {
    authMessage(confirmationEmailErrorMessage(error), 'error');
    if (!$('#auth-dialog').open) $('#auth-dialog').showModal();
  } finally {
    button.disabled = false;
    button.textContent = oldText;
  }
}

async function sendPendingConfirmation() {
  let email = '';
  try { email = localStorage.getItem(PENDING_CONFIRMATION_KEY) || ''; } catch {}
  if (!email && currentUser && !(currentUser.email_confirmed_at || currentUser.confirmed_at)) email = currentUser.email || '';
  if (email) await resendConfirmationEmail(email, $('#send-confirmation-button'));
}

async function resendConfirmationFromSignIn() {
  const email = $('#auth-email').value.trim();
  if (!email.includes('@')) {
    authMessage('Enter your email address above to resend the confirmation email.', 'error');
    $('#auth-email').focus();
    return;
  }
  await resendConfirmationEmail(email, $('#resend-confirmation-link-button'));
}

async function saveUsername(event) {
  event.preventDefault();
  if (!supabaseClient || !currentUser) return;
  const username = $('#account-username').value.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    accountMessage('#username-message', 'Use 3–20 letters, numbers, or underscores.', 'error');
    $('#account-username').focus();
    return;
  }
  const button = $('#username-submit');
  button.disabled = true;
  button.textContent = 'Saving…';
  accountMessage('#username-message', '');
  try {
    const {data, error} = await supabaseClient.from('side_a_profiles')
      .update({username}).eq('user_id', currentUser.id).select('username').single();
    if (error) throw error;
    currentProfileUsername = String(data.username || username).toLowerCase();
    updateAuthUI();
    accountMessage('#username-message', 'Username saved.', 'success');
  } catch (error) {
    let message = error.message || 'Could not save your username.';
    if (/side_a_profiles|username.*taken|duplicate key/i.test(error.message || '')) {
      message = 'That username is already taken. Choose another one.';
    } else if (/database error updating user/i.test(error.message || '')) {
      message = 'Could not save the username. It may be taken, or the updated Supabase setup SQL may be missing.';
    }
    accountMessage('#username-message', message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Save username';
  }
}

async function savePlaybackProvider(event) {
  const provider = normalizePlaybackProvider(event.target.value);
  playbackProvider = provider;
  try { localStorage.setItem(PLAYBACK_PROVIDER_KEY, provider); } catch {}
  if (currentRecordId) renderDetail(currentRecordId);
  const status = $('#playback-provider-message');
  status.textContent = 'Saving music service preference…';
  status.className = 'auth-message';
  if (!currentUser || !supabaseClient) {
    status.textContent = 'Music service preference saved on this device.';
    status.className = 'auth-message success';
    return;
  }
  const {data, error} = await supabaseClient.auth.updateUser({data: {...(currentUser.user_metadata || {}), username: currentProfileUsername || currentUser.user_metadata?.username, playback_provider: provider}});
  if (error) {
    status.textContent = `Could not save preference: ${error.message}`;
    status.className = 'auth-message error';
    return;
  }
  currentUser = data.user || {...currentUser, user_metadata: {...(currentUser.user_metadata || {}), playback_provider: provider}};
  status.textContent = 'Music service preference saved to your account.';
  status.className = 'auth-message success';
}

async function sendPasswordReset() {
  if (!supabaseClient) return;
  const identifier = $('#auth-email').value.trim();
  if (!identifier) {
    $('#auth-email').reportValidity();
    return;
  }
  const button = $('#password-reset-button');
  button.disabled = true;
  button.textContent = 'Sending…';
  authMessage('');
  try {
    if (!identifier.includes('@')) {
      const {error} = await supabaseClient.functions.invoke('username-auth', {
        body: {action: 'password-reset', username: identifier, redirectTo: window.location.origin}
      });
      if (error) throw error;
    } else {
      const {error} = await supabaseClient.auth.resetPasswordForEmail(identifier, {redirectTo: window.location.origin});
      if (error) throw error;
    }
    authMessage('If an account exists for that email, Side A sent a password reset link.', 'success');
  } catch (error) {
    authMessage('Side A could not send a password reset email. Please try again.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Forgot password?';
  }
}

async function submitPasswordRecovery(event) {
  event.preventDefault();
  if (!supabaseClient || !passwordRecoveryMode) return;
  const newPassword = $('#recovery-new-password').value;
  const confirmPassword = $('#recovery-confirm-password').value;
  const button = $('#recovery-submit');
  if (newPassword !== confirmPassword) {
    accountMessage('#recovery-message', 'The new passwords do not match.', 'error');
    return;
  }
  button.disabled = true;
  button.textContent = 'Updating…';
  accountMessage('#recovery-message', '');
  try {
    const {error} = await supabaseClient.auth.updateUser({password: newPassword});
    if (error) throw error;
    passwordRecoveryMode = false;
    $('#recovery-form').reset();
    updateAuthUI();
    $('#auth-dialog').close();
  } catch (error) {
    accountMessage('#recovery-message', error.message || 'Could not update your password.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Set new password';
  }
}

async function changePassword(event) {
  event.preventDefault();
  if (!supabaseClient || !currentUser) return;
  const currentPassword = $('#current-password').value;
  const newPassword = $('#new-password').value;
  const confirmPassword = $('#confirm-new-password').value;
  const button = $('#password-change-submit');
  if (newPassword !== confirmPassword) {
    accountMessage('#password-change-message', 'The new passwords do not match.', 'error');
    return;
  }
  if (currentPassword === newPassword) {
    accountMessage('#password-change-message', 'Choose a password different from your current one.', 'error');
    return;
  }
  button.disabled = true;
  button.textContent = 'Updating…';
  accountMessage('#password-change-message', '');
  try {
    const {error} = await supabaseClient.auth.updateUser({password: newPassword, current_password: currentPassword});
    if (error) throw error;
    $('#password-change-form').reset();
    resetPasswordVisibility();
    accountMessage('#password-change-message', 'Password updated.', 'success');
  } catch (error) {
    accountMessage('#password-change-message', error.message || 'Could not update your password.', 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Update password';
  }
}

function openDeleteAccountConfirmation() {
  $('#delete-account-button').hidden = true;
  $('#delete-account-confirmation').hidden = false;
  $('#delete-account-confirmation-input').value = '';
  $('#delete-account-confirm').disabled = true;
  accountMessage('#delete-account-message', '');
  $('#delete-account-confirmation-input').focus();
}

function cancelDeleteAccountConfirmation() {
  $('#delete-account-confirmation').hidden = true;
  $('#delete-account-button').hidden = false;
  $('#delete-account-confirmation-input').value = '';
  $('#delete-account-confirm').disabled = true;
  accountMessage('#delete-account-message', '');
}

async function deleteAccount() {
  if (!supabaseClient || !currentUser) return;
  if ($('#delete-account-confirmation-input').value.trim() !== DELETE_ACCOUNT_CONFIRMATION) return;
  const button = $('#delete-account-confirm');
  button.disabled = true;
  button.textContent = 'Deleting account…';
  accountMessage('#delete-account-message', '');
  try {
    const {error} = await supabaseClient.functions.invoke('delete-account', {body: {}});
    if (error) {
      let details = null;
      if (error.context && typeof error.context.clone === 'function') {
        details = await error.context.clone().json().catch(() => null);
      }
      throw new Error(details?.error || error.message || 'Could not delete your account.');
    }
    try {
      localStorage.removeItem(activeStorageKey);
      localStorage.removeItem(activeArtistStorageKey);
    } catch {}
    const {error: signOutError} = await supabaseClient.auth.signOut({scope: 'local'});
    await handleAuthSession(null);
    if ($('#auth-dialog').open) $('#auth-dialog').close();
    setSettingsOpen(false, true);
    if (signOutError) setAccountSyncStatus('Account deleted. Reload this page to finish signing out.');
  } catch (error) {
    accountMessage('#delete-account-message', error.message || 'Could not delete your account.', 'error');
  } finally {
    button.disabled = $('#delete-account-confirmation-input').value.trim() !== DELETE_ACCOUNT_CONFIRMATION;
    button.textContent = 'Confirm deletion';
  }
}

function applyTheme(theme, persist = true) {
  const normalized = ['light', 'medium', 'dark', 'black'].includes(theme) ? theme : 'dark';
  const root = document.documentElement;
  root.dataset.theme = normalized;
  document.querySelectorAll('[data-theme-mode]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeMode === root.dataset.theme));
  });
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, normalized);
      localStorage.removeItem('side-a-high-contrast-v1');
    } catch { /* The page still changes theme if storage is unavailable. */ }
  }
  applyAccentColor(accentColor, false);
  $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--paper').trim();
}

function darkenAccentColor(hex, factor = 0.68) {
  const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  return `#${channels.map(channel => Math.round(channel * factor).toString(16).padStart(2, '0')).join('')}`;
}

function accentHexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  let saturation = 0;
  const lightness = (max + min) / 2;
  if (delta) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return {hue, saturation, lightness};
}

function accentHslToHex(hue, saturation, lightness) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = hue / 60;
  const secondary = chroma * (1 - Math.abs(section % 2 - 1));
  const [red, green, blue] = section < 1 ? [chroma, secondary, 0]
    : section < 2 ? [secondary, chroma, 0]
      : section < 3 ? [0, chroma, secondary]
        : section < 4 ? [0, secondary, chroma]
          : section < 5 ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const match = lightness - chroma / 2;
  return `#${[red, green, blue].map(value => Math.round((value + match) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function updateAccentWheel(hex = accentColor) {
  const {hue, saturation, lightness} = accentHexToHsl(hex);
  const angle = hue * Math.PI / 180;
  const marker = $('#accent-wheel-marker');
  marker.style.left = `${50 + Math.sin(angle) * saturation * 46}%`;
  marker.style.top = `${50 - Math.cos(angle) * saturation * 46}%`;
  $('#accent-wheel').setAttribute('aria-valuenow', String(Math.round(hue)));
  $('#accent-wheel').setAttribute('aria-valuetext', `${hex.toUpperCase()}, hue ${Math.round(hue)} degrees`);
  $('#accent-lightness').value = String(Math.round(lightness * 100));
  $('#accent-wheel').style.setProperty('--wheel-brightness', `${Math.max(.35, Math.min(1.2, lightness * 2))}`);
}

function applyAccentColor(value = accentColor, persist = true) {
  if (persist && dynamicCoverAccent) applyDynamicCoverAccent(false);
  if (persist && coverAccent) clearCoverAccent();
  accentColor = /^#[\da-f]{6}$/i.test(value || '') ? value.toLowerCase() : DEFAULT_ACCENT_COLOR;
  const root = document.documentElement;
  root.style.setProperty('--green', accentColor);
  root.style.setProperty('--green-dark', darkenAccentColor(accentColor));
  updateAccentWheel(accentColor);
  $('#accent-color-hex').value = accentColor.toUpperCase();
  $('#accent-color-preview').style.backgroundColor = accentColor;
  document.querySelectorAll('[data-accent-swatch]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.accentSwatch.toLowerCase() === accentColor));
  });
  document.querySelectorAll('[data-recent-accent-color]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.recentAccentColor === accentColor));
  });
  if (persist) {
    savedAccentColor = accentColor;
    if (dynamicCoverAccent) dynamicAccentReturnColor = accentColor;
    try { localStorage.setItem(ACCENT_COLOR_KEY, accentColor); } catch { /* The accent still applies for this page view. */ }
    rememberRecentAccentColor(accentColor);
  }
}

async function coverImageColor(image) {
  if (!image?.src) return null;
  if (coverAccentColorCache.has(image.src)) return coverAccentColorCache.get(image.src);
  try {
    if (!image.complete || !image.naturalWidth) await image.decode();
    if (!image.naturalWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(image, 0, 0, 32, 32);
    const pixels = context.getImageData(0, 0, 32, 32).data;
    let red = 0, green = 0, blue = 0, weightTotal = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const high = Math.max(r, g, b), low = Math.min(r, g, b);
      const saturation = high ? (high - low) / high : 0;
      const lightness = (high + low) / 510;
      if (lightness < .12 || lightness > .9) continue;
      const weight = .15 + saturation * 1.5;
      red += r * weight; green += g * weight; blue += b * weight; weightTotal += weight;
    }
    if (!weightTotal) return null;
    const color = `#${[red, green, blue].map(value => Math.round(value / weightTotal).toString(16).padStart(2, '0')).join('')}`;
    coverAccentColorCache.set(image.src, color);
    return color;
  } catch {
    return null;
  }
}

async function previewCoverAccent(image) {
  if (coverAccent || !dynamicCoverAccent) return;
  const token = ++coverAccentHoverToken;
  const color = await coverImageColor(image);
  if (color && token === coverAccentHoverToken && !coverAccent && dynamicCoverAccent) applyAccentColor(color, false);
}

function applyDynamicCoverAccent(enabled, persist = true) {
  const wasEnabled = dynamicCoverAccent;
  if (enabled && !wasEnabled) dynamicAccentReturnColor = accentColor;
  dynamicCoverAccent = Boolean(enabled);
  coverAccentHoverToken++;
  if (dynamicCoverAccent && coverAccent) clearCoverAccent();
  $('#dynamic-cover-accent').setAttribute('aria-pressed', String(dynamicCoverAccent));
  if (persist) {
    try { localStorage.setItem(DYNAMIC_COVER_ACCENT_KEY, String(dynamicCoverAccent)); } catch { /* Keep the setting for this page view. */ }
  }
  if (!dynamicCoverAccent) applyAccentColor(coverAccent?.color || dynamicAccentReturnColor || savedAccentColor, false);
}

function updateCoverAccentPickerSwatch() {
  const button = $('#cover-accent-picker');
  button.setAttribute('aria-pressed', String(coverAccentPickerActive));
  button.style.setProperty('--cover-accent-color', coverAccent?.color || 'conic-gradient(#df6c55,#e5bc54,#69a77b,#5caac4,#9778b8,#df6c55)');
  button.title = coverAccentPickerActive ? 'Now click cover art to choose its accent color' : 'Choose cover art for the accent';
  document.querySelectorAll('[data-use-cover-accent]').forEach(item => { item.hidden = !coverAccentPickerActive; });
}

function selectCoverAccent(image, button) {
  const url = image?.currentSrc || image?.src;
  if (!url) return;
  void coverImageColor(image).then(color => {
    if (!color) return;
    coverAccent = {url, color, label: image.alt.replace(/\s+cover$/i, '') || 'Selected cover'};
    applyDynamicCoverAccent(false);
    coverAccentPickerActive = false;
    updateCoverAccentPickerSwatch();
    try { localStorage.setItem(COVER_ACCENT_KEY, JSON.stringify(coverAccent)); } catch { /* Selection remains active for this page view. */ }
    document.querySelectorAll('[data-use-cover-accent]').forEach(item => {
      const selected = item.dataset.coverAccentUrl === url;
      item.hidden = true;
      item.setAttribute('aria-pressed', String(selected));
      item.textContent = selected ? 'Using cover' : 'Use cover';
    });
    $('#cover-accent-clear').disabled = false;
    applyAccentColor(color, false);
    savedAccentColor = color;
    dynamicAccentReturnColor = color;
    try { localStorage.setItem(ACCENT_COLOR_KEY, accentColor); } catch { /* Selection remains active for this page view. */ }
    rememberRecentAccentColor(accentColor);
  });
}

function clearCoverAccent() {
  coverAccent = null;
  coverAccentPickerActive = false;
  updateCoverAccentPickerSwatch();
  try { localStorage.removeItem(COVER_ACCENT_KEY); } catch { /* Selection remains cleared for this page view. */ }
  $('#cover-accent-clear').disabled = true;
  document.querySelectorAll('[data-use-cover-accent]').forEach(button => {
    button.hidden = !coverAccentPickerActive;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = 'Use cover';
  });
}

function renderRecentAccentColors() {
  const row = $('#recent-accent-row');
  const list = $('#recent-accent-swatches');
  list.replaceChildren();
  row.hidden = recentAccentColors.length === 0;
  recentAccentColors.forEach(color => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'recent-accent-swatch';
    swatch.style.setProperty('--swatch-color', color);
    swatch.dataset.recentAccentColor = color;
    swatch.setAttribute('aria-label', `Recent accent color ${color.toUpperCase()}`);
    swatch.setAttribute('aria-pressed', String(color === accentColor));
    swatch.title = color.toUpperCase();
    list.append(swatch);
  });
}

function rememberRecentAccentColor(color) {
  window.clearTimeout(recentAccentSaveTimer);
  recentAccentSaveTimer = window.setTimeout(() => {
    recentAccentColors = [color, ...recentAccentColors.filter(recent => recent !== color)].slice(0, 6);
    try { localStorage.setItem(RECENT_ACCENT_COLORS_KEY, JSON.stringify(recentAccentColors)); } catch { /* Recent colors remain available for this page view. */ }
    renderRecentAccentColors();
  }, 450);
}

function applyBorderThickness(value = borderThickness, persist = true) {
  const parsed = Number.parseInt(value, 10);
  borderThickness = Number.isInteger(parsed) ? Math.min(4, Math.max(0, parsed)) : 1;
  document.documentElement.style.setProperty('--ui-border-width', `${borderThickness}px`);
  $('#border-thickness').value = String(borderThickness);
  $('#border-thickness-value').textContent = `${borderThickness} px`;
  if (persist) {
    try { localStorage.setItem(BORDER_THICKNESS_KEY, String(borderThickness)); } catch { /* Keep the setting for this page view. */ }
  }
}

function applyFontSize(value = fontSizePercent, persist = true) {
  const parsed = Number.parseInt(value, 10);
  fontSizePercent = Number.isInteger(parsed) ? Math.min(125, Math.max(80, Math.round(parsed / 5) * 5)) : 100;
  document.documentElement.style.fontSize = `${16 * fontSizePercent / 100}px`;
  $('#font-size').value = String(fontSizePercent);
  $('#font-size-value').textContent = `${fontSizePercent}%`;
  if (persist) {
    try { localStorage.setItem(FONT_SIZE_KEY, String(fontSizePercent)); } catch { /* Keep the setting for this page view. */ }
  }
}

function applyReduceMotion(value = reduceMotion, persist = true) {
  reduceMotion = Boolean(value);
  document.documentElement.dataset.reduceMotion = String(reduceMotion);
  $('#reduce-motion').checked = reduceMotion;
  if (persist) {
    try { localStorage.setItem(REDUCE_MOTION_KEY, String(reduceMotion)); } catch { /* Keep the setting for this page view. */ }
  }
}

function applyCompactShelf(value = compactShelf, persist = true) {
  compactShelf = Boolean(value);
  document.documentElement.dataset.shelfDensity = compactShelf ? 'compact' : 'comfortable';
  $('#compact-shelf').checked = compactShelf;
  if (persist) {
    try { localStorage.setItem(COMPACT_SHELF_KEY, String(compactShelf)); } catch { /* Keep the setting for this page view. */ }
  }
}

function applyUsernamePrivacy(persist = true) {
  $('#show-username-in-shares').checked = showUsernameInSharedRatings;
  $('#show-username-in-recent').checked = showUsernameInRecentlyRated;
  $('#show-track-ratings-in-recent').checked = showTrackRatingsInRecentlyRated;
  $('#show-releases-in-recent').checked = showRatedReleasesInRecentlyRated;
  $('#show-username-in-recent').disabled = !currentUser;
  $('#show-track-ratings-in-recent').disabled = !currentUser;
  $('#show-releases-in-recent').disabled = !currentUser;
  $('#recent-privacy-signin-note').hidden = Boolean(currentUser);
  if (persist) {
    try {
      localStorage.setItem(SHOW_SHARED_USERNAME_KEY, String(showUsernameInSharedRatings));
      localStorage.setItem(SHOW_RECENT_USERNAME_KEY, String(showUsernameInRecentlyRated));
      localStorage.setItem(SHOW_RECENT_TRACK_RATINGS_KEY, String(showTrackRatingsInRecentlyRated));
      localStorage.setItem(SHOW_RECENT_RELEASES_KEY, String(showRatedReleasesInRecentlyRated));
    } catch { /* Keep privacy choices for this page view. */ }
  }
  renderRecentlyRated();
}

async function saveRecentPrivacySetting(field, value) {
  const settings = {
    show_username_in_recently_rated: {
      key: SHOW_RECENT_USERNAME_KEY,
      get: () => showUsernameInRecentlyRated,
      set: next => { showUsernameInRecentlyRated = next; }
    },
    show_track_ratings_in_recently_rated: {
      key: SHOW_RECENT_TRACK_RATINGS_KEY,
      get: () => showTrackRatingsInRecentlyRated,
      set: next => { showTrackRatingsInRecentlyRated = next; }
    },
    show_rated_releases_in_recently_rated: {
      key: SHOW_RECENT_RELEASES_KEY,
      get: () => showRatedReleasesInRecentlyRated,
      set: next => { showRatedReleasesInRecentlyRated = next; }
    }
  };
  const setting = settings[field];
  if (!setting) return;
  if (!currentUser || !supabaseClient) {
    applyUsernamePrivacy(false);
    accountMessage('#recent-username-privacy-message', 'Sign in to change privacy for a community shelf.');
    return;
  }
  const previous = setting.get();
  setting.set(Boolean(value));
  applyUsernamePrivacy();
  accountMessage('#recent-username-privacy-message', 'Saving privacy setting…');
  const userId = currentUser.id;
  try {
    const {error} = await supabaseClient.from('side_a_profiles')
      .update({[field]: Boolean(value)}).eq('user_id', userId);
    if (error) throw error;
    try { localStorage.setItem(setting.key, String(Boolean(value))); } catch {}
    accountMessage('#recent-username-privacy-message', 'Privacy setting saved.');
  } catch (error) {
    setting.set(previous);
    applyUsernamePrivacy();
    accountMessage('#recent-username-privacy-message', `Could not save this privacy setting: ${error.message}. Run the latest Supabase setup SQL if this setting is unavailable.`, 'error');
  }
}

function applyArtistRatingMode(mode, persist = true) {
  artistRatingMode = mode === 'releases' ? 'releases' : 'songs';
  document.querySelectorAll('[data-artist-rating-mode]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.artistRatingMode === artistRatingMode));
  });
  if (persist) {
    try { localStorage.setItem(ARTIST_RATING_KEY, artistRatingMode); } catch { /* Keep the selected mode for this page view. */ }
  }
  if (persist) renderLibrary();
}

function setSettingsOpen(open, returnFocus = false) {
  const panel = $('#settings-panel');
  const toggle = $('#settings-toggle');
  if (open && !panel.open) panel.showModal();
  else if (!open && panel.open) panel.close();
  toggle.setAttribute('aria-expanded', String(open));
  if (open) {
    setSettingsPage(document.querySelector('.settings-nav-item.active')?.dataset.settingsTab || 'appearance');
    document.querySelector('.settings-nav-item.active')?.focus();
  }
  else if (returnFocus) toggle.focus();
}

function setSettingsPage(page) {
  const selected = document.querySelector(`[data-settings-page="${page}"]`);
  if (!selected) return;
  document.querySelectorAll('[data-settings-page]').forEach(section => { section.hidden = section !== selected; });
  document.querySelectorAll('[data-settings-tab]').forEach(button => {
    const active = button.dataset.settingsTab === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}

let searchSelectSequence = 0;

function syncSearchSelect(select) {
  const wrapper = select?.closest('.search-select-wrap');
  if (!wrapper) return;
  const input = $('.search-select-input', wrapper);
  const menu = $('.search-select-menu', wrapper);
  const selectedOption = select.options[select.selectedIndex];
  input.disabled = select.disabled;
  input.setAttribute('aria-expanded', String(!menu.hidden));
  if (menu.hidden) input.value = selectedOption?.textContent.trim() || '';
  const signature = `${select.value}\u0002${menu.hidden ? '' : input.value.toLocaleLowerCase()}\u0002` + [...select.options].map(option => `${option.value}\u0000${option.textContent}\u0000${option.disabled}`).join('\u0001');
  if (wrapper.dataset.optionsSignature === signature) return;
  wrapper.dataset.optionsSignature = signature;
  const query = menu.hidden ? '' : input.value.trim().toLocaleLowerCase();
  const matches = [...select.options].filter(option => !query || option.textContent.toLocaleLowerCase().includes(query));
  menu.replaceChildren();
  if (!matches.length) {
    const empty = document.createElement('div');
    empty.className = 'search-select-empty';
    empty.textContent = 'No matching options';
    menu.append(empty);
    return;
  }
  matches.forEach(option => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'search-select-option';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(option.value === select.value));
    item.disabled = option.disabled;
    item.dataset.searchSelectValue = option.value;
    item.textContent = option.textContent.trim();
    menu.append(item);
  });
}

function setSearchSelectOpen(wrapper, open) {
  const input = $('.search-select-input', wrapper);
  const menu = $('.search-select-menu', wrapper);
  menu.hidden = !open;
  wrapper.classList.toggle('is-open', open);
  input.setAttribute('aria-expanded', String(open));
  syncSearchSelect($('select', wrapper));
}

function enhanceSearchSelect(select) {
  if (select.dataset.searchSelect === 'true') return;
  select.dataset.searchSelect = 'true';
  const wrapper = document.createElement('div');
  wrapper.className = 'search-select-wrap';
  if (select.classList.contains('search-sort-select')) wrapper.classList.add('is-compact');
  if (select.hasAttribute('data-shelf-row-sort')) wrapper.classList.add('is-row-sort');
  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'search-select-input';
  input.autocomplete = 'off';
  input.placeholder = 'Choose or search';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-haspopup', 'listbox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-label', select.getAttribute('aria-label') || 'Search options');
  const inputId = `search-select-input-${++searchSelectSequence}`;
  const menuId = `search-select-list-${searchSelectSequence}`;
  input.id = inputId;
  input.setAttribute('aria-controls', menuId);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'search-select-toggle';
  toggle.setAttribute('aria-label', 'Show options');
  toggle.tabIndex = -1;
  toggle.textContent = '⌄';
  const menu = document.createElement('div');
  menu.id = menuId;
  menu.className = 'search-select-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  select.parentNode.insertBefore(wrapper, select);
  wrapper.append(input, toggle, menu, select);
  select.classList.add('search-select-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  for (const label of select.labels || []) if (label.htmlFor === select.id) label.htmlFor = inputId;
  syncSearchSelect(select);
  select.addEventListener('change', () => syncSearchSelect(select));
  input.addEventListener('focus', () => {
    if (select.disabled) return;
    input.value = '';
    setSearchSelectOpen(wrapper, true);
  });
  input.addEventListener('input', () => {
    if (menu.hidden) setSearchSelectOpen(wrapper, true);
    syncSearchSelect(select);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchSelectOpen(wrapper, false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (menu.hidden) setSearchSelectOpen(wrapper, true);
      $('.search-select-option:not(:disabled)', menu)?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      $('.search-select-option:not(:disabled)', menu)?.click();
    }
  });
  toggle.addEventListener('pointerdown', event => event.preventDefault());
  toggle.addEventListener('click', () => {
    if (menu.hidden) { input.focus(); if (!input.value) setSearchSelectOpen(wrapper, true); }
    else { setSearchSelectOpen(wrapper, false); input.focus(); }
  });
  menu.addEventListener('click', event => {
    const optionButton = event.target.closest('[data-search-select-value]');
    if (!optionButton) return;
    select.value = optionButton.dataset.searchSelectValue;
    setSearchSelectOpen(wrapper, false);
    select.dispatchEvent(new Event('change', {bubbles: true}));
    input.focus();
  });
  menu.addEventListener('keydown', event => {
    const current = event.target.closest('[role="option"]');
    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchSelectOpen(wrapper, false);
      input.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = [...menu.querySelectorAll('.search-select-option:not(:disabled)')];
      const index = options.indexOf(current);
      options[Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    }
  });
  wrapper.addEventListener('focusout', () => setTimeout(() => {
    if (!wrapper.contains(document.activeElement)) setSearchSelectOpen(wrapper, false);
  }, 0));
}

function initializeSearchSelects(root = document) {
  root.querySelectorAll('select:not([data-search-select="true"]):not([data-native-select])').forEach(enhanceSearchSelect);
}

document.addEventListener('pointerdown', event => {
  document.querySelectorAll('.search-select-wrap.is-open').forEach(wrapper => {
    if (!wrapper.contains(event.target)) setSearchSelectOpen(wrapper, false);
  });
});

function scoreInfo(record) {
  const tracks = uniqueTrackEntries([record]);
  const scores = tracks.map(({track}) => Number(track.rating)).filter(score => score >= 1 && score <= 10);
  return {count: scores.length, total: tracks.length, average: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null};
}

function artistScoreInfo(artist) {
  const artistId = String(artist.artistId || '');
  const artistName = normalizeArtistName(artist.artistName || artist.name);
  const albums = records.filter(record => {
    if (artistId && record.artistId != null) return String(record.artistId) === artistId;
    return normalizeArtistName(record.artist) === artistName;
  });
  const songScores = ratedTrackScores(albums);
  const releaseScores = albums.map(record => scoreInfo(record).average).filter(score => score != null);
  const scores = artistRatingMode === 'releases' ? releaseScores : songScores;
  return {
    records: albums.length,
    count: scores.length,
    average: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
    mode: artistRatingMode
  };
}

function medianScore(scores) {
  if (!scores.length) return null;
  const sorted = [...scores].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function quartileScores(scores) {
  if (scores.length < 2) return {q1: null, q3: null};
  const sorted = [...scores].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  const lower = sorted.slice(0, midpoint);
  const upper = sorted.slice(Math.ceil(sorted.length / 2));
  return {q1: medianScore(lower), q3: medianScore(upper)};
}

function statsArtists() {
  const artists = new Map();
  const addArtist = (artistId, artistName, genre = '') => {
    if (!artistName) return;
    const sameName = item => normalizeArtistName(item.artistName) === normalizeArtistName(artistName);
    const existing = [...artists.values()].find(item => sameName(item) && (item.artistId == null || artistId == null || String(item.artistId) === String(artistId)));
    if (existing) {
      if (existing.artistId == null && artistId != null) {
        artists.delete(existing.key);
        existing.artistId = artistId;
        existing.key = `id:${artistId}`;
        artists.set(existing.key, existing);
      }
      if (!existing.primaryGenreName && genre) existing.primaryGenreName = genre;
      return;
    }
    const key = artistId != null ? `id:${artistId}` : `name:${normalizeArtistName(artistName)}`;
    artists.set(key, {key, artistId, artistName, primaryGenreName: genre});
  };
  records.forEach(record => addArtist(record.artistId, record.artist));
  savedArtists.forEach(artist => addArtist(artist.artistId, artist.artistName, artist.primaryGenreName));
  return [...artists.values()].sort((a, b) => a.artistName.localeCompare(b.artistName));
}

function statsOptionsMarkup() {
  const artists = statsArtists();
  const releases = [...records].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  const options = [
    ...artists.map(artist => ({value: 'artist:' + artist.key, label: 'Artist: ' + artist.artistName})),
    ...releases.map(record => ({value: 'release:' + record.id, label: 'Release: ' + record.title + ' — ' + record.artist + ' (' + (record.type || 'ALBUM') + (record.year ? ', ' + record.year : '') + ')'}))
  ];
  const labelCounts = new Map();
  options.forEach(option => labelCounts.set(option.label, (labelCounts.get(option.label) || 0) + 1));
  options.forEach(option => {
    if (labelCounts.get(option.label) > 1) option.label += ' · ' + option.value.split(':').slice(1).join(':');
  });
  return {artists, releases, options};
}

function statsOptionListMarkup(options) {
  return options.map(option => '<option value="' + escapeAttr(option.value) + '">' + escapeHTML(option.label) + '</option>').join('');
}

function statsEntityData(selection, artists, releases) {
  if (!selection) return null;
  if (selection.startsWith('artist:')) {
    const artist = artists.find(item => item.key === selection.slice('artist:'.length));
    if (!artist) return null;
    const releaseList = records.filter(record => artist.artistId != null && record.artistId != null
      ? String(record.artistId) === String(artist.artistId)
      : normalizeArtistName(record.artist) === normalizeArtistName(artist.artistName));
    const scores = ratedTrackScores(releaseList);
    return {
      title: artist.artistName,
      subtitle: releaseList.length + ' release' + (releaseList.length === 1 ? '' : 's') + ' · ' + scores.length + ' rated tracks',
      scores,
      releaseList,
      artistScore: artistScoreInfo(artist).average
    };
  }
  const id = selection.slice('release:'.length);
  const record = releases.find(item => String(item.id) === id);
  if (!record) return null;
  const scores = ratedTrackScores([record]);
  return {
    title: record.title,
    subtitle: record.artist + ' · ' + (record.type || 'Album'),
    scores,
    releaseList: [],
    artistScore: null
  };
}

function statsMetric(label, value, note = '') {
  return `<article class="stats-metric"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong>${note ? `<small>${escapeHTML(note)}</small>` : ''}</article>`;
}

function statsRatingCounts(scores) {
  return Array.from({length: 10}, (_, index) => scores.filter(score => Math.round(score) === index + 1).length);
}

function donutSegmentPath(start, end) {
  const point = (radius, angle) => [60 + radius * Math.cos(angle), 60 + radius * Math.sin(angle)];
  if (end - start >= Math.PI * 2 - 0.001) end = start + Math.PI * 2 - 0.001;
  const outerStart = point(50, start);
  const outerEnd = point(50, end);
  const innerEnd = point(28, end);
  const innerStart = point(28, start);
  const largeArc = end - start > Math.PI ? 1 : 0;
  return 'M' + outerStart.join(' ') + ' A50 50 0 ' + largeArc + ' 1 ' + outerEnd.join(' ') +
    ' L' + innerEnd.join(' ') + ' A28 28 0 ' + largeArc + ' 0 ' + innerStart.join(' ') + ' Z';
}

function statsSeriesClass(index) {
  return 'stats-series-' + (index % 6);
}

function statsSeriesKeyMarkup(index) {
  return '<i class="stats-series-key ' + statsSeriesClass(index) + '" aria-hidden="true"></i>';
}

function statsChartLegendMarkup(series) {
  return '<div class="stats-chart-legend">' + series.map((entry, index) =>
    '<span>' + statsSeriesKeyMarkup(index) + escapeHTML(entry.label) + '</span>'
  ).join('') + '</div>';
}

function ratingDistributionMarkup(series, chartType) {
  const counts = series.map(entry => statsRatingCounts(entry.scores));
  const peak = Math.max(1, ...counts.flat());
  const labels = '<div class="stats-chart-axis">' + Array.from({length: 10}, (_, index) => '<span>' + (index + 1) + '</span>').join('') + '</div>';
  if (chartType === 'donut') {
    const donuts = series.map((entry, seriesIndex) => {
      const total = counts[seriesIndex].reduce((sum, count) => sum + count, 0);
      let angle = -Math.PI / 2;
      const slices = counts[seriesIndex].map((count, index) => {
        if (!count || !total) return '';
        const end = angle + count / total * Math.PI * 2;
        const path = '<path class="stats-rating-' + index + '" d="' + donutSegmentPath(angle, end) + '"></path>';
        angle = end;
        return path;
      }).join('');
      return '<article class="stats-donut-card ' + statsSeriesClass(seriesIndex) + '"><h4>' + statsSeriesKeyMarkup(seriesIndex) + '<span>' + escapeHTML(entry.label) + '</span></h4><svg viewBox="0 0 120 120" role="img" aria-label="' +
        escapeAttr('Rating distribution for ' + entry.label) + '">' +
        (total ? slices : '<circle class="stats-donut-empty" cx="60" cy="60" r="39"></circle>') +
        '</svg><p>' + total + ' rated tracks</p></article>';
    }).join('');
    const ratingLegend = '<div class="stats-rating-legend">' + Array.from({length: 10}, (_, index) =>
      '<span><i class="stats-rating-' + index + '"></i>' + (index + 1) + '</span>'
    ).join('') + '</div>';
    return '<div class="stats-donut-grid">' + donuts + '</div>' + ratingLegend;
  }

  const gridLines = [0, 1, 2, 3].map(step => {
    const y = 145 - step * 40;
    return '<line class="stats-chart-gridline" x1="30" y1="' + y + '" x2="970" y2="' + y + '"></line>';
  }).join('');
  let marks = '';
  if (chartType === 'line') {
    marks = series.map((entry, seriesIndex) => {
      const points = counts[seriesIndex].map((count, index) => (50 + index * 100) + ',' + (145 - count / peak * 120)).join(' ');
      const dots = counts[seriesIndex].map((count, index) =>
        '<circle class="' + statsSeriesClass(seriesIndex) + '" cx="' + (50 + index * 100) + '" cy="' + (145 - count / peak * 120) + '" r="3"></circle>'
      ).join('');
      return '<polyline class="stats-chart-line ' + statsSeriesClass(seriesIndex) + '" points="' + points + '"></polyline>' + dots;
    }).join('');
  } else {
    const groupWidth = 78;
    marks = counts.map((seriesCounts, seriesIndex) => {
      const barWidth = Math.min(20, groupWidth / Math.max(1, counts.length));
      return seriesCounts.map((count, index) => {
        const height = count ? Math.max(2, count / peak * 120) : 0;
        const x = 50 + index * 100 - groupWidth / 2 + seriesIndex * barWidth + (groupWidth - barWidth * counts.length) / 2;
        return count ? '<rect class="stats-chart-rect ' + statsSeriesClass(seriesIndex) + '" x="' + x + '" y="' + (145 - height) + '" width="' + Math.max(2, barWidth - 2) + '" height="' + height + '" rx="2"></rect>' : '';
      }).join('');
    }).join('');
  }
  const accessibleLabel = series.map(entry => entry.label + ': ' + entry.scores.length + ' ratings').join('; ');
  return '<svg class="stats-chart stats-chart-' + chartType + '" viewBox="0 0 1000 160" role="img" aria-label="' + escapeAttr(accessibleLabel) + '">' +
    gridLines + marks + '</svg>' + labels + statsChartLegendMarkup(series);
}

function renderStats() {
  const entitySelect = $('#stats-entity-search');
  if (!entitySelect) return;
  const {artists, releases, options} = statsOptionsMarkup();
  if (!options.some(option => option.value === statsSelection)) statsSelection = options[0]?.value || '';
  entitySelect.innerHTML = options.length ? statsOptionListMarkup(options) : '<option value="">No saved artists or releases</option>';
  entitySelect.disabled = !options.length;
  entitySelect.value = statsSelection;
  syncSearchSelect(entitySelect);
  statsComparisons = statsComparisons.filter(value => value !== statsSelection && options.some(option => option.value === value));
  const comparisonOptions = statsComparisons.length < STATS_MAX_COMPARISONS
    ? options.filter(option => option.value !== statsSelection && !statsComparisons.includes(option.value))
    : [];
  const compareSelect = $('#stats-compare-search');
  const comparePrompt = statsComparisons.length >= STATS_MAX_COMPARISONS ? 'Remove one to compare more' : comparisonOptions.length ? 'Choose a comparison' : 'No available comparisons';
  compareSelect.innerHTML = '<option value="">' + escapeHTML(comparePrompt) + '</option>' + statsOptionListMarkup(comparisonOptions);
  compareSelect.value = '';
  compareSelect.disabled = !comparisonOptions.length;
  syncSearchSelect(compareSelect);
  $('#stats-comparisons').innerHTML = statsComparisons.map((value, index) => {
    const option = options.find(item => item.value === value);
    return option ? '<button class="stats-comparison-chip" type="button" data-remove-stats-comparison="' +
      escapeAttr(value) + '" aria-label="Remove comparison ' + escapeAttr(option.label) + '">' + statsSeriesKeyMarkup(index + 1) + '<span class="stats-comparison-label">' + escapeHTML(option.label) + '</span><span class="stats-comparison-remove" aria-hidden="true">×</span></button>' : '';
  }).join('');
  $('#stats-chart-type').value = statsChartType;
  syncSearchSelect($('#stats-chart-type'));
  const content = $('#stats-content');
  if (!statsSelection) {
    content.innerHTML = '<div class="stats-empty">Add a release or save an artist to start exploring your rating stats.</div>';
    return;
  }
  const primary = statsEntityData(statsSelection, artists, releases);
  if (!primary) return;
  const {title, subtitle, scores, releaseList, artistScore} = primary;
  const comparisonSeries = statsComparisons.map(value => {
    const entity = statsEntityData(value, artists, releases);
    const option = options.find(item => item.value === value);
    return entity && option ? {label: option.label, scores: entity.scores} : null;
  }).filter(Boolean);
  const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const median = medianScore(scores);
  const quartiles = quartileScores(scores);
  const highest = scores.length ? Math.max(...scores) : null;
  const lowest = scores.length ? Math.min(...scores) : null;
  const standardDeviation = mean == null ? null : Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length);
  const interquartileRange = quartiles.q1 == null ? null : quartiles.q3 - quartiles.q1;
  const tracksRatedNote = statsSelection.startsWith('release:')
    ? 'of ' + (releases.find(item => String(item.id) === statsSelection.slice(8)) ? uniqueTrackEntries([releases.find(item => String(item.id) === statsSelection.slice(8))]).length : 0)
    : '';
  const metrics = [
    statsMetric('Track average', mean == null ? '—' : `${formatAverage(mean)} / 10`),
    statsMetric('Median rating', median == null ? '—' : `${formatAverage(median)} / 10`),
    statsMetric('Standard deviation', standardDeviation == null ? '—' : `${formatAverage(standardDeviation)} / 10`, 'population spread'),
    statsMetric('Tracks rated', scores.length, tracksRatedNote),
    statsMetric('Lowest rating', lowest == null ? '—' : `${formatAverage(lowest)} / 10`),
    statsMetric('Highest rating', highest == null ? '—' : `${formatAverage(highest)} / 10`),
    statsMetric('Score range', lowest == null ? '—' : `${formatAverage(lowest)}–${formatAverage(highest)} / 10`, 'lowest to highest'),
    statsMetric('Quartiles (Q1 / Q3)', quartiles.q1 == null ? '—' : `${formatAverage(quartiles.q1)} / ${formatAverage(quartiles.q3)}`),
    statsMetric('Interquartile range', interquartileRange == null ? '—' : `${formatAverage(interquartileRange)} / 10`, 'middle half of ratings'),
    ...(artistScore == null || artistRatingMode === 'songs' ? [] : [statsMetric('Artist score', `${formatAverage(artistScore)} / 10`, 'average of rated release scores')])
  ].join('');
  const releaseChart = releaseList.length ? `<section class="stats-panel"><h3>Release averages</h3><div class="stats-release-list">${releaseList.slice(0, 12).map(record => {
    const average = scoreInfo(record).average;
    const width = average == null ? 0 : average * 10;
    return `<div class="stats-release-row"><span class="stats-release-name" title="${escapeAttr(record.title)}">${escapeHTML(record.title)}</span><div class="stats-release-track"><span style="width:${width}%"></span></div><strong>${average == null ? '—' : formatAverage(average)}</strong></div>`;
  }).join('')}</div></section>` : '';
  const chartSeries = [{label: options.find(option => option.value === statsSelection)?.label || title, scores}, ...comparisonSeries];
  content.innerHTML = `<div class="stats-title-row"><div><h2>${escapeHTML(title)}</h2><p>${escapeHTML(subtitle)}</p></div></div><div class="stats-metrics">${metrics}</div><section class="stats-panel"><h3>Track rating distribution</h3><p class="stats-panel-note">Songs per rounded whole-number score</p>${ratingDistributionMarkup(chartSeries, statsChartType)}</section>${releaseChart}`;
}

function artistScoreLabel(info) {
  if (info.average == null) return info.mode === 'releases' ? 'No rated releases yet' : 'No rated songs yet';
  const unit = info.mode === 'releases' ? 'release' : 'song';
  return `${formatAverage(info.average)} / 10 · ${info.count} rated ${unit}${info.count === 1 ? '' : 's'}`;
}

function isArtistSaved(artistId) {
  return savedArtists.some(artist => String(artist.artistId) === String(artistId));
}

function toggleSavedArtist(artist) {
  const artistId = String(artist.artistId);
  if (isArtistSaved(artistId)) {
    savedArtists = savedArtists.filter(item => String(item.artistId) !== artistId);
  } else {
    savedArtists.unshift({
      artistId,
      artistName: artist.artistName,
      primaryGenreName: artist.primaryGenreName || '',
      catalogProvider: artist.catalogProvider || catalogEntityParts(artistId).provider,
      addedAt: Date.now()
    });
  }
  saveArtistList();
}

function savedArtistMarkup(artist, shelfItemId = artist.artistId) {
  const initial = [...artist.artistName][0] || '♫';
  const score = artistScoreInfo(artist);
  const scoreLabel = artistScoreLabel(score);
  const playback = artistPlaybackLink(artist);
  return `<div class="saved-artist-card" data-shelf-item-id="${escapeAttr(shelfItemId)}"><button class="saved-artist-open" type="button" data-saved-artist-id="${escapeAttr(artist.artistId)}"><span class="saved-artist-avatar" aria-hidden="true">${escapeHTML(initial)}</span><span class="saved-artist-copy"><strong>${escapeHTML(artist.artistName)}</strong><span>${escapeHTML(artist.primaryGenreName || 'Artist')}</span><small>${escapeHTML(scoreLabel)}</small></span><span class="saved-artist-arrow" aria-hidden="true">↗</span></button><a class="track-play-link artist-play-link" data-artist-play-link href="${escapeAttr(playback.url)}" target="_self" aria-label="Open ${escapeAttr(artist.artistName)} in ${playback.service}" title="Open in ${playback.service}">▶</a></div>`;
}

function saveShelfRows() {
  try { localStorage.setItem(SHELF_ROWS_KEY, JSON.stringify(shelfRows)); } catch {}
  if (currentUser) saveCloudRecords(currentUser.id, records, savedArtists);
}

function visibleShelfItemIds(section) {
  return [...section.querySelectorAll('[data-shelf-item-id]')].map(item => item.dataset.shelfItemId);
}

function mergeVisibleShelfOrder(row, visibleOrder) {
  const visible = new Set(visibleOrder);
  const previous = row.customOrder || [];
  let nextIndex = 0;
  const merged = previous.map(id => visible.has(id) ? visibleOrder[nextIndex++] : id);
  return [...merged, ...visibleOrder.slice(nextIndex)];
}

function finishShelfPointerDrag(cancelled = false) {
  const drag = shelfPointerDrag;
  if (!drag) return;
  shelfPointerDrag = null;
  drag.element.classList.remove('is-dragging');
  drag.element.style.pointerEvents = '';
  document.body.classList.remove('is-shelf-dragging');
  if (cancelled && drag.dragging) {
    renderLibrary();
    return;
  }
  if (!drag.dragging) return;
  if (drag.kind === 'row') {
    const rowsById = new Map(shelfRows.map(row => [row.id, row]));
    shelfRows = [...$('#shelf-rows').querySelectorAll('[data-shelf-row]')]
      .map(section => rowsById.get(section.dataset.shelfRow)).filter(Boolean);
  } else {
    const row = shelfRows.find(item => item.id === drag.section.dataset.shelfRow);
    if (row) row.customOrder = mergeVisibleShelfOrder(row, visibleShelfItemIds(drag.section));
  }
  saveShelfRows();
  renderLibrary();
  suppressShelfClick = true;
  setTimeout(() => { suppressShelfClick = false; }, 100);
}

function recordArtistKey(record) {
  return record.artistId != null ? String(record.artistId) : `name:${normalizeArtistName(record.artist)}`;
}

function shelfSongKey(record, track) {
  return `${record.id}:${track.id}`;
}

function shelfSongMarkup(item) {
  const rating = item.track.rating == null ? 'Not rated' : `${formatAverage(Number(item.track.rating))} / 10`;
  return `<button class="shelf-song-card" type="button" data-open-song-record="${escapeAttr(item.record.id)}" data-shelf-item-id="${escapeAttr(item.key)}"><strong>${escapeHTML(item.track.name)}</strong><span>${escapeHTML(item.record.artist)} · ${escapeHTML(item.record.title)}</span><small>${escapeHTML(rating)}</small></button>`;
}

function shelfSongReleaseMarkup(group) {
  const record = group.record;
  const cover = record.artwork
    ? `<img src="${escapeAttr(artwork(record.artwork, 300))}" alt="${escapeAttr(record.title)} cover" loading="lazy">`
    : `<span class="shelf-song-cover-fallback" aria-hidden="true">${escapeHTML([...record.title][0] || 'A')}</span>`;
  const tracks = group.items.map(item => {
    const rating = item.track.rating == null ? '—' : formatAverage(Number(item.track.rating));
    const number = item.track.originalNumber ?? item.track.number;
    return `<button class="shelf-song-track" type="button" data-open-song-record="${escapeAttr(record.id)}" data-shelf-item-id="${escapeAttr(item.key)}" aria-label="Open ${escapeAttr(item.track.name)} from ${escapeAttr(record.title)}"><span class="shelf-song-track-number">${number == null ? '·' : String(number).padStart(2, '0')}</span><strong>${escapeHTML(item.track.name)}</strong><small>${escapeHTML(rating)}</small></button>`;
  }).join('');
  return `<article class="shelf-song-release"><button class="shelf-song-release-cover" type="button" data-open="${escapeAttr(record.id)}" aria-label="Open ${escapeAttr(record.title)} by ${escapeAttr(record.artist)}">${cover}</button><div class="shelf-song-release-content"><div class="shelf-song-release-heading"><div><strong>${escapeHTML(record.title)}</strong><span>${escapeHTML(record.artist)}</span></div><small>${group.items.length} SONG${group.items.length === 1 ? '' : 'S'}</small></div><div class="shelf-song-track-list">${tracks}</div></div></article>`;
}

function recordsForShelfRow(row) {
  return records.filter(record => row.type === 'all' || row.type === 'songs' || row.type === 'custom' || String(record.type || 'ALBUM').toLowerCase() === row.type.slice(0, -1));
}

function shelfReleaseType(record) {
  const type = String(record.type || 'ALBUM').toLowerCase();
  return type === 'ep' ? 'ep' : type === 'single' ? 'single' : 'album';
}

function shelfRowMarkup(row, visibleRecords) {
  const definition = {...SHELF_ROW_TYPES[row.type], title: row.title || SHELF_ROW_TYPES[row.type].title};
  const filters = row.filters || {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []};
  let items;
  if (row.type === 'custom') {
    const selected = new Set(filters.itemRefs || []);
    items = [
      ...savedArtists.filter(artist => selected.has(`artist:${artist.artistId}`)).map(artist => ({kind: 'artist', key: `artist:${artist.artistId}`, artist})),
      ...visibleRecords.filter(record => selected.has(`release:${record.id}`)).map(record => ({kind: 'release', key: `release:${record.id}`, record})),
      ...visibleRecords.flatMap(record => (record.tracks || []).filter(track => selected.has(`song:${shelfSongKey(record, track)}`)).map(track => ({kind: 'song', key: `song:${shelfSongKey(record, track)}`, record, track})))
    ];
  } else if (row.type === 'songs') {
    items = visibleRecords.flatMap(record => (record.tracks || []).map(track => ({record, track, key: shelfSongKey(record, track)})));
    if (filters.artistKeys.length) items = items.filter(item => filters.artistKeys.includes(recordArtistKey(item.record)));
    if (filters.releaseIds.length) items = items.filter(item => filters.releaseIds.includes(String(item.record.id)));
    if (filters.trackIds?.length) items = items.filter(item => filters.trackIds.includes(item.key));
  } else if (row.type === 'artists') {
    items = filters.artistKeys.length ? savedArtists.filter(artist => filters.artistKeys.includes(String(artist.artistId))) : savedArtists;
  } else {
    items = row.type === 'all' ? visibleRecords : visibleRecords.filter(record => String(record.type || 'ALBUM').toLowerCase() === row.type.slice(0, -1));
    if (row.type === 'all' && filters.releaseTypes.length) items = items.filter(record => filters.releaseTypes.includes(shelfReleaseType(record)));
    if (filters.artistKeys.length) items = items.filter(record => filters.artistKeys.includes(recordArtistKey(record)));
    if (filters.releaseIds.length) items = items.filter(record => filters.releaseIds.includes(String(record.id)));
  }
  const itemTitle = item => row.type === 'custom' ? item.kind === 'artist' ? item.artist.artistName : item.kind === 'song' ? item.track.name : item.record.title : row.type === 'artists' ? item.artistName : row.type === 'songs' ? item.track.name : item.title;
  const itemArtist = item => row.type === 'custom' ? item.kind === 'artist' ? item.artist.artistName : item.kind === 'song' ? item.record.artist : item.record.artist : row.type === 'songs' ? item.record.artist : item.artist;
  const itemAddedAt = item => row.type === 'custom' ? item.kind === 'artist' ? item.artist.addedAt || 0 : item.record.addedAt || 0 : row.type === 'songs' ? item.record.addedAt || 0 : item.addedAt || 0;
  const itemScore = item => row.type === 'custom' ? item.kind === 'artist' ? artistScoreInfo(item.artist).average : item.kind === 'song' ? item.track.rating == null ? null : Number(item.track.rating) : scoreInfo(item.record).average : row.type === 'artists' ? artistScoreInfo(item).average : row.type === 'songs' ? item.track.rating == null ? null : Number(item.track.rating) : scoreInfo(item).average;
  items = [...items].sort((a, b) => {
    if (row.sortBy === 'custom') {
      const order = row.customOrder || [];
      const idA = String(row.type === 'artists' ? a.artistId : row.type === 'songs' || row.type === 'custom' ? a.key : a.id);
      const idB = String(row.type === 'artists' ? b.artistId : row.type === 'songs' || row.type === 'custom' ? b.key : b.id);
      const indexA = order.indexOf(idA);
      const indexB = order.indexOf(idB);
      if (indexA !== indexB) {
        if (indexA < 0) return 1;
        if (indexB < 0) return -1;
        return indexA - indexB;
      }
      return itemAddedAt(b) - itemAddedAt(a);
    }
    if (row.sortBy === 'title') return itemTitle(a).localeCompare(itemTitle(b));
    if (row.sortBy === 'artist') return itemArtist(a).localeCompare(itemArtist(b));
    if (row.sortBy === 'rating') {
      const scoreA = itemScore(a);
      const scoreB = itemScore(b);
      return (Number.isFinite(scoreB) ? scoreB : -1) - (Number.isFinite(scoreA) ? scoreA : -1);
    }
    return itemAddedAt(b) - itemAddedAt(a);
  });
  const songGroups = [];
  if (row.type === 'songs') {
    const groupsByRelease = new Map();
    for (const item of items) {
      const releaseId = String(item.record.id);
      let group = groupsByRelease.get(releaseId);
      if (!group) {
        group = {record: item.record, items: []};
        groupsByRelease.set(releaseId, group);
        songGroups.push(group);
      }
      group.items.push(item);
    }
  }
  const cards = row.type === 'artists' ? items.map(artist => savedArtistMarkup(artist)).join('')
    : row.type === 'songs' ? songGroups.map(shelfSongReleaseMarkup).join('')
      : row.type === 'custom' ? items.map(item => item.kind === 'artist' ? savedArtistMarkup(item.artist, item.key) : item.kind === 'song' ? shelfSongMarkup(item) : recordMarkup(item.record, item.key)).join('')
        : items.map(record => recordMarkup(record)).join('');
  const emptyText = row.type === 'all' ? '' : `<div class="shelf-row-empty">${escapeHTML(definition.empty)}</div>`;
  const sortOption = (value, label) => `<option value="${value}" ${row.sortBy === value ? 'selected' : ''}>${label}</option>`;
  const sortOptions = row.type === 'artists'
    ? [sortOption('recent', 'Recently saved'), sortOption('title', 'Artist A–Z'), sortOption('rating', 'Highest rated'), sortOption('custom', 'Custom order')].join('')
    : [sortOption('recent', 'Recently added'), sortOption('title', 'Title A–Z'), sortOption('artist', 'Artist A–Z'), sortOption('rating', 'Highest rated'), sortOption('custom', 'Custom order')].join('');
  const filterCount = row.type === 'custom' ? filters.itemRefs?.length || 0 : filters.artistKeys.length + filters.releaseIds.length + (filters.trackIds?.length || 0) + (row.type === 'all' ? filters.releaseTypes.length : 0);
  const rowEmptyText = row.type === 'custom' && filterCount ? 'No selected items are available in this view.'
    : filterCount ? `No ${row.type === 'artists' ? 'artists' : row.type === 'songs' ? 'songs' : 'records'} match these row filters.`
      : definition.empty;
  const emptyMarkup = cards || (row.type === 'all' && !filterCount ? '' : `<div class="shelf-row-empty">${escapeHTML(rowEmptyText)}</div>`);
  const filterLabel = row.type === 'custom' ? 'Edit items' : 'Filter';
  return `<section class="shelf-row" data-shelf-row="${escapeAttr(row.id)}" data-sort-by="${escapeAttr(row.sortBy)}"><div class="shelf-row-heading"><div class="shelf-row-title"><button class="shelf-row-drag-handle" type="button" aria-label="Drag to reorder ${escapeAttr(definition.title)} row" title="Drag to reorder">⠿</button><h3>${escapeHTML(definition.title)} <span>${items.length}</span></h3></div><div class="shelf-row-actions"><label class="shelf-row-sort"><span>ORDER</span><select data-shelf-row-sort aria-label="Sort ${escapeAttr(definition.title)} row">${sortOptions}</select></label><button class="shelf-row-filter-button${filterCount ? ' is-filtered' : ''}" type="button" data-edit-shelf-filter="${escapeAttr(row.id)}" aria-label="${filterLabel} in ${escapeAttr(definition.title)} row">${filterLabel}${filterCount ? ` · ${filterCount}` : ''}</button><button class="shelf-row-remove" type="button" data-remove-shelf-row="${escapeAttr(row.id)}" aria-label="Remove ${escapeAttr(definition.title)} row">Remove row</button></div></div><div class="shelf-row-cards${row.type === 'artists' ? ' artist-row-cards' : row.type === 'songs' ? ' song-row-cards' : row.type === 'custom' ? ' custom-row-cards' : ''}">${emptyMarkup}</div></section>`;
}

function shelfFilterOption(name, value, label, selected) {
  return `<label class="shelf-filter-option"><input type="checkbox" name="${name}" value="${escapeAttr(value)}" ${selected ? 'checked' : ''}><span>${escapeHTML(label)}</span></label>`;
}

function updateShelfFilterPicker(picker) {
  const count = picker.querySelector('[data-shelf-filter-picker-count]');
  if (!count) return;
  count.dataset.emptyLabel ||= count.textContent;
  const selected = picker.querySelectorAll('.shelf-filter-option input:checked').length;
  count.textContent = selected ? `${selected} selected` : count.dataset.emptyLabel;
}

function closeShelfFilterPickers(except = null) {
  document.querySelectorAll('#shelf-row-filter-dialog .shelf-filter-picker').forEach(picker => {
    if (picker === except) return;
    const menu = picker.querySelector('[data-shelf-filter-picker-menu]');
    const toggle = picker.querySelector('[data-shelf-filter-picker-toggle]');
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    picker.classList.remove('is-open');
  });
}

function openShelfRowFilter(rowId) {
  const row = shelfRows.find(item => item.id === rowId);
  if (!row) return;
  activeShelfFilterRowId = row.id;
  const filters = row.filters || {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []};
  $('#shelf-filter-title').textContent = row.type === 'custom' ? `Edit ${row.title || SHELF_ROW_TYPES[row.type].title}` : `Filter ${row.title || SHELF_ROW_TYPES[row.type].title} row`;
  $('#shelf-filter-description').textContent = row.type === 'custom'
    ? 'Choose any saved artists, albums, EPs, singles, and individual songs to show together in this row.'
    : row.type === 'all'
      ? 'Choose which release types to show, then optionally narrow the shelf by artist or specific releases.'
      : 'Choose artists and releases to narrow a row. In Songs rows, you can also select individual songs. Selected filters combine.';
  $('#shelf-filter-artists').innerHTML = '';
  $('#shelf-filter-releases').innerHTML = '';
  $('#shelf-filter-songs').innerHTML = '';
  $('#shelf-filter-types').innerHTML = '';
  $('#shelf-filter-types-section').hidden = row.type !== 'all';
  $('#shelf-filter-types').innerHTML = row.type === 'all'
    ? [['album', 'Albums'], ['ep', 'EPs'], ['single', 'Singles']].map(([value, label]) => shelfFilterOption('shelf-filter-release-type', value, label, filters.releaseTypes.includes(value))).join('')
    : '';
  if (row.type === 'custom') {
    const selected = new Set(filters.itemRefs || []);
    const rowRecords = recordsForShelfRow(row);
    $('#shelf-filter-artists-section').querySelector('h3').textContent = 'Saved artists';
    $('#shelf-filter-artists').innerHTML = savedArtists.length
      ? savedArtists.map(artist => shelfFilterOption('shelf-filter-custom-item', `artist:${artist.artistId}`, artist.artistName, selected.has(`artist:${artist.artistId}`))).join('')
      : '<p class="shelf-filter-empty">Save an artist first to add one here.</p>';
    $('#shelf-filter-releases-section').querySelector('h3').textContent = 'Albums, EPs, and singles';
    $('#shelf-filter-releases-section').hidden = false;
    $('#shelf-filter-releases').innerHTML = rowRecords.length
      ? [...rowRecords].sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)).map(record => shelfFilterOption('shelf-filter-custom-item', `release:${record.id}`, `${record.artist} — ${record.title} (${record.type || 'ALBUM'})`, selected.has(`release:${record.id}`))).join('')
      : '<p class="shelf-filter-empty">Save a release first to add one here.</p>';
    $('#shelf-filter-songs-section').querySelector('h3').textContent = 'Songs';
    $('#shelf-filter-songs-section').hidden = false;
    const songOptions = rowRecords.flatMap(record => (record.tracks || []).map(track => ({record, track, key: shelfSongKey(record, track)})))
      .sort((a, b) => a.record.artist.localeCompare(b.record.artist) || a.record.title.localeCompare(b.record.title) || a.track.name.localeCompare(b.track.name));
    $('#shelf-filter-songs').innerHTML = songOptions.length
      ? songOptions.map(item => shelfFilterOption('shelf-filter-custom-item', `song:${item.key}`, `${item.record.artist} — ${item.record.title}: ${item.track.name}`, selected.has(`song:${item.key}`))).join('')
      : '<p class="shelf-filter-empty">Save a release with tracks first to add songs here.</p>';
  } else if (row.type === 'artists') {
    $('#shelf-filter-artists-section').querySelector('h3').textContent = 'Artists';
    $('#shelf-filter-artists').innerHTML = savedArtists.length
      ? savedArtists.map(artist => shelfFilterOption('shelf-filter-artist', String(artist.artistId), artist.artistName, filters.artistKeys.includes(String(artist.artistId)))).join('')
      : '<p class="shelf-filter-empty">Save an artist first to filter this row.</p>';
    $('#shelf-filter-releases-section').hidden = true;
    $('#shelf-filter-songs-section').hidden = true;
  } else {
    const rowRecords = recordsForShelfRow(row);
    const artists = [...new Map(rowRecords.map(record => [recordArtistKey(record), {key: recordArtistKey(record), name: record.artist}])).values()]
      .sort((a, b) => a.name.localeCompare(b.name));
    $('#shelf-filter-artists-section').querySelector('h3').textContent = 'Artists';
    $('#shelf-filter-artists').innerHTML = artists.length
      ? artists.map(artist => shelfFilterOption('shelf-filter-artist', artist.key, artist.name, filters.artistKeys.includes(artist.key))).join('')
      : '<p class="shelf-filter-empty">Add a record to this row first.</p>';
    $('#shelf-filter-releases-section').hidden = false;
    $('#shelf-filter-releases').innerHTML = rowRecords.length
      ? [...rowRecords].sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)).map(record => shelfFilterOption('shelf-filter-release', String(record.id), `${record.artist} — ${record.title} (${record.type || 'ALBUM'})`, filters.releaseIds.includes(String(record.id)))).join('')
      : '<p class="shelf-filter-empty">Add a record to this row first.</p>';
    $('#shelf-filter-songs-section').hidden = row.type !== 'songs';
    if (row.type === 'songs') {
      const songOptions = rowRecords.flatMap(record => (record.tracks || []).map(track => ({record, track, key: shelfSongKey(record, track)})))
        .sort((a, b) => a.record.artist.localeCompare(b.record.artist) || a.record.title.localeCompare(b.record.title) || a.track.name.localeCompare(b.track.name));
      $('#shelf-filter-songs').innerHTML = songOptions.length
        ? songOptions.map(item => shelfFilterOption('shelf-filter-song', item.key, `${item.record.artist} — ${item.record.title}: ${item.track.name}`, filters.trackIds?.includes(item.key))).join('')
        : '<p class="shelf-filter-empty">Add a release with tracks to filter specific songs.</p>';
    }
  }
  $('#shelf-row-filter-dialog').querySelectorAll('.shelf-filter-picker').forEach(picker => {
    picker.querySelector('[data-shelf-filter-search]').value = '';
    picker.querySelectorAll('.shelf-filter-option').forEach(option => { option.hidden = false; });
    picker.querySelector('[data-shelf-filter-picker-menu]').hidden = true;
    picker.querySelector('[data-shelf-filter-picker-toggle]').setAttribute('aria-expanded', 'false');
    picker.classList.remove('is-open');
    updateShelfFilterPicker(picker);
  });
  $('#shelf-row-filter-dialog').showModal();
}

function renderShelfRows(visibleRecords) {
  $('#shelf-rows').innerHTML = shelfRows.map(row => shelfRowMarkup(row, visibleRecords)).join('');
  $('#shelf-rows').querySelectorAll('[data-shelf-row]').forEach(section => {
    const row = shelfRows.find(item => item.id === section.dataset.shelfRow);
    const heading = $('.shelf-row-title h3', section);
    const count = heading.querySelector('span');
    const titleInput = document.createElement('input');
    titleInput.className = 'shelf-row-title-input';
    titleInput.type = 'text';
    titleInput.maxLength = 60;
    titleInput.size = Math.min(Math.max(row.title.length, 7), 28);
    titleInput.value = row.title;
    titleInput.dataset.shelfRowTitle = '';
    titleInput.setAttribute('aria-label', `Title for ${row.title} row`);
    titleInput.title = 'Edit row title';
    heading.replaceChildren(titleInput, count);
  });
}

function addShelfRow(type) {
  if (!SHELF_ROW_TYPES[type]) return;
  shelfRows.push({id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type, title: SHELF_ROW_TYPES[type].title, sortBy: 'recent', customOrder: [], filters: {artistKeys: [], releaseIds: [], releaseTypes: [], trackIds: [], itemRefs: []}});
  saveShelfRows();
  renderLibrary();
  $('#add-shelf-row-menu').hidden = true;
  $('#add-shelf-row-toggle').setAttribute('aria-expanded', 'false');
}

function removeShelfRow(id) {
  shelfRows = shelfRows.filter(row => row.id !== id);
  saveShelfRows();
  renderLibrary();
}

function updateArtistSaveControls() {
  document.querySelectorAll('.discover-results [data-save-artist-id]').forEach(button => {
    const saved = isArtistSaved(button.dataset.saveArtistId);
    button.textContent = saved ? 'Saved' : 'Save';
    button.disabled = saved;
    button.setAttribute('aria-pressed', String(saved));
  });
  if (currentArtist) {
    const button = $('#artist-save-button');
    const saved = isArtistSaved(currentArtist.artistId);
    button.textContent = saved ? 'Remove from shelf' : 'Save artist';
    button.setAttribute('aria-pressed', String(saved));
  }
}

function formatAverage(value) { return value == null ? '—' : value.toFixed(2).replace(/\.?0+$/, ''); }

async function getCommunityRating(kind, entityId) {
  if (!supabaseClient || !currentUser) return null;
  const key = `${currentUser.id}:${kind}:${entityId}`;
  const cached = communityRatingCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  if (communityRatingRequests.has(key)) return communityRatingRequests.get(key);
  const request = (async () => {
    const {data, error} = await supabaseClient.rpc('side_a_community_ratings', {
      requested_release_ids: kind === 'release' ? [String(entityId)] : [],
      requested_artist_ids: kind === 'artist' ? [String(entityId)] : []
    });
    if (error) throw error;
    const section = kind === 'release' ? 'releases' : 'artists';
    const value = data?.[section]?.[String(entityId)] || null;
    communityRatingCache.set(key, {value, expiresAt: Date.now() + 5 * 60 * 1000});
    return value;
  })();
  communityRatingRequests.set(key, request);
  try { return await request; }
  finally { communityRatingRequests.delete(key); }
}

async function refreshCommunityRating(element, kind, entityId) {
  if (!element) return;
  const requestId = String((Number(element.dataset.requestId) || 0) + 1);
  element.dataset.requestId = requestId;
  element.dataset.entityId = String(entityId);
  if (!supabaseClient || !currentUser) {
    element.textContent = 'Sign in to see other listeners’ average.';
    return;
  }
  element.dataset.viewerId = String(currentUser.id);
  element.textContent = 'Other listeners’ average: loading…';
  try {
    const rating = await getCommunityRating(kind, entityId);
    if (!element.isConnected || element.dataset.requestId !== requestId || element.dataset.entityId !== String(entityId) || element.dataset.viewerId !== String(currentUser?.id)) return;
    element.textContent = rating
      ? `Other listeners’ average: ${formatAverage(Number(rating.average))} / 10 · ${rating.users} users`
      : 'Community average appears after one other signed-in user rates this.';
  } catch {
    if (element.isConnected && element.dataset.requestId === requestId && element.dataset.viewerId === String(currentUser?.id)) element.textContent = 'Community average unavailable.';
  }
}

function escapeAttr(value) { return escapeHTML(value).replace(/`/g, '&#96;'); }

async function lookupTracks(collectionId, providerHint = 'itunes') {
  const {provider, id} = catalogEntityParts(collectionId, providerHint);
  if (provider === 'spotify') {
    const album = await requestMusicCatalog(provider, `https://api.spotify.com/v1/albums/${encodeURIComponent(id)}?market=US`);
    return (album.tracks?.items || []).map((track, index) => ({id: catalogEntityId(provider, track.id), name: track.name, artist: track.artists?.map(item => item.name).join(', ') || album.artists?.map(item => item.name).join(', ') || '', rating: null, number: track.track_number || index + 1, originalNumber: track.track_number || index + 1}));
  }
  if (provider === 'apple') {
    const data = await requestMusicCatalog(provider, `https://api.music.apple.com/v1/catalog/us/albums/${encodeURIComponent(id)}/tracks?limit=200`);
    return (data.data || []).map((track, index) => ({id: catalogEntityId(provider, track.id), name: track.attributes?.name || '', artist: track.attributes?.artistName || '', rating: null, number: track.attributes?.trackNumber || index + 1, originalNumber: track.attributes?.trackNumber || index + 1}));
  }
  const url = `${API}/lookup?id=${encodeURIComponent(id)}&entity=song&limit=200`;
  const data = await requestCatalog(url);
  return (data.results || []).filter(item => item.wrapperType === 'track' && item.kind === 'song').map(item => ({id: item.trackId, name: item.trackName, artist: item.artistName, rating: null, number: item.trackNumber || 0, originalNumber: item.trackNumber || 0}));
}

function encodeSharedRatings(tracks) {
  const ratings = tracks.filter(track => Number.isFinite(Number(track.rating)) && Number(track.rating) >= 1 && Number(track.rating) <= 10)
    .map(track => [Number(track.id), Number(track.rating)]);
  return btoa(JSON.stringify(ratings)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function sharedRatingsFromUrl(encoded) {
  if (!encoded || encoded.length > 12000) return new Map();
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - encoded.length % 4) % 4);
    const parsed = JSON.parse(atob(base64));
    if (!Array.isArray(parsed) || parsed.length > 200) return new Map();
    return new Map(parsed.filter(pair => Array.isArray(pair) && pair.length === 2 &&
      Number.isSafeInteger(Number(pair[0])) && Number.isFinite(Number(pair[1])) && Number(pair[1]) >= 1 && Number(pair[1]) <= 10)
      .map(([id, rating]) => [String(id), Number(rating)]));
  } catch { return new Map(); }
}

function shareReleaseUrl(record) {
  const edition = activeReleaseEdition(record);
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('sharedRelease', String(edition.id));
  url.searchParams.set('sharedRatings', encodeSharedRatings(edition.tracks || []));
  if (showUsernameInSharedRatings) {
    url.searchParams.set('sharedBy', currentProfileUsername || String(currentUser?.user_metadata?.username || '').toLowerCase() || currentSharedBy || 'Guest');
  } else {
    url.searchParams.delete('sharedBy');
  }
  return url.toString();
}

async function copyReleaseShareLink() {
  const record = currentDetailRecord();
  if (!record) return;
  const username = currentProfileUsername || String(currentUser?.user_metadata?.username || '').toLowerCase();
  if (currentUser && !USERNAME_PATTERN.test(username)) {
    $('#share-release-status').textContent = 'Set a username in Account settings before sharing ratings.';
    return;
  }
  const url = shareReleaseUrl(record);
  const status = $('#share-release-status');
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
    else throw new Error('Clipboard access is unavailable.');
    status.textContent = 'Share link copied.';
  } catch {
    const field = document.createElement('textarea');
    field.value = url;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    status.textContent = copied ? 'Share link copied.' : 'Copy this link from the address bar after opening it.';
    if (!copied) window.prompt('Copy this release rating link:', url);
  }
}

async function openSharedReleaseFromUrl() {
  const params = new URLSearchParams(location.search);
  const collectionId = params.get('sharedRelease');
  if (!collectionId) return;
  if (!/^\d{1,15}$/.test(collectionId)) {
    showMessage('This shared release link is invalid.', 'error');
    return;
  }
  const sharedBy = params.get('sharedBy') || '';
  currentSharedBy = sharedBy === 'Guest' ? 'Guest' : USERNAME_PATTERN.test(sharedBy.toLowerCase()) ? sharedBy.toLowerCase() : '';
  try {
    const data = await requestCatalog(`${API}/lookup?id=${encodeURIComponent(collectionId)}&entity=song&limit=200`);
    const results = data.results || [];
    const collection = results.find(item => item.wrapperType === 'collection' && String(item.collectionId) === collectionId);
    if (!collection) throw new Error('The release could not be found in the catalog.');
    const sharedRatings = sharedRatingsFromUrl(params.get('sharedRatings'));
    const tracks = results.filter(item => item.wrapperType === 'track' && item.kind === 'song').map(item => ({
      id: item.trackId,
      name: item.trackName,
      artist: item.artistName,
      rating: sharedRatings.get(String(item.trackId)) ?? null,
      number: item.trackNumber || 0,
      originalNumber: item.trackNumber || 0
    }));
    currentPreviewRecord = {
      id: collection.collectionId,
      title: collection.collectionName,
      artist: collection.artistName,
      artistId: collection.artistId || collection.collectionArtistId || null,
      artwork: artwork(collection.artworkUrl100, 600),
      year: collection.releaseDate?.slice(0, 4) || '',
      type: releaseType(collection),
      addedAt: Date.now(),
      tracks
    };
    currentSharedRelease = true;
    currentEditionId = String(collection.collectionId);
    renderDetail(currentEditionId);
    $('#album-dialog').showModal();
  } catch (error) {
    showMessage(`Couldn't open this shared release. ${error.message}`, 'error');
  }
}

async function searchAlbums(query, limit = 24) {
  const params = new URLSearchParams({term: query, entity: 'album', media: 'music', limit: String(limit), country: 'us'});
  const data = await requestCatalog(`${API}/search?${params}`);
  return (data.results || []).filter(item => item.collectionId && item.collectionName).map(item => ({...item, catalogProvider: 'itunes'}));
}

async function searchSongs(query, limit = 24) {
  const params = new URLSearchParams({term: query, entity: 'song', media: 'music', limit: String(limit), country: 'us'});
  const data = await requestCatalog(`${API}/search?${params}`);
  return (data.results || []).filter(item => item.wrapperType === 'track' && item.kind === 'song' && item.trackId && item.collectionId && item.trackName).map(item => ({...item, catalogProvider: 'itunes'}));
}

async function searchArtists(query) {
  const params = new URLSearchParams({term: query, entity: 'musicArtist', media: 'music', limit: '12', country: 'us'});
  const data = await requestCatalog(`${API}/search?${params}`);
  return (data.results || []).filter(item => item.artistId && item.artistName).map(item => ({...item, catalogProvider: 'itunes'}));
}

async function fetchPopularAlbumSeeds() {
  const chartUrls = [
    'https://rss.marketingtools.apple.com/api/v2/us/music/most-played/12/albums.json',
    'https://rss.applemarketingtools.com/api/v2/us/music/most-played/12/albums.json'
  ];
  for (const chartUrl of chartUrls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let response;
      try {
        response = await fetch(chartUrl, {signal: controller.signal});
      } finally {
        clearTimeout(timeout);
      }
      if (!response.ok) throw new Error(`Apple's chart feed returned ${response.status}.`);
      const payload = await response.json();
      const results = payload.feed?.results || payload.results || payload.data;
      if (Array.isArray(results) && results.some(seed => {
        const details = popularSeedDetails(seed);
        return details.name && popularReleaseId(details);
      })) return results;
    } catch (error) {
      console.warn('An Apple chart feed was unavailable; trying the next source.', error);
    }
  }

  const feed = await requestCatalog('https://itunes.apple.com/us/rss/topalbums/limit=12/json', true);
  const results = feed.feed?.results || feed.results || [];
  if (Array.isArray(results) && results.some(seed => {
    const details = popularSeedDetails(seed);
    return details.name && popularReleaseId(details);
  })) return results;
  throw new Error('Apple’s popular album feeds returned no usable releases. Try a search instead.');
}

function popularArtistId(seed) {
  if (/^\d+$/.test(String(seed.artistId || ''))) return String(seed.artistId);
  if (seed.artistId) {
    try { return new URL(seed.artistId).pathname.match(/\/(\d+)\/?$/)?.[1] || ''; }
    catch {}
  }
  try { return new URL(seed.artistUrl).pathname.match(/\/(\d+)\/?$/)?.[1] || ''; }
  catch { return ''; }
}

function popularReleaseId(seed) {
  const id = seed.id?.attributes?.['im:id'] || seed.id;
  if (/^\d+$/.test(String(id || ''))) return String(id);
  try { return new URL(seed.url || id).pathname.match(/\/(\d+)\/?$/)?.[1] || ''; }
  catch { return ''; }
}

function popularSeedDetails(seed) {
  seed = seed?.attributes ? {...seed, ...seed.attributes} : seed;
  const artist = seed.artistName || seed['im:artist']?.label || '';
  const genre = seed.genres?.[0];
  const artwork = seed.artworkUrl100 || seed.artworkUrl || appleArtwork(seed.artwork?.url, 100) || seed['im:image']?.at(-1)?.label || '';
  return {
    name: seed.name || seed.title || seed['im:name']?.label || '',
    artistName: artist,
    artistId: seed.artistId || seed.primaryArtists?.[0]?.id || seed['im:artist']?.attributes?.href || '',
    artistUrl: seed.artistUrl || '',
    id: seed.id?.attributes?.['im:id'] || seed.id || '',
    url: seed.url || '',
    artworkUrl100: artwork,
    releaseDate: seed.releaseDate || seed['im:releaseDate']?.attributes?.label || '',
    trackCount: seed.trackCount || 0,
    genres: Array.isArray(seed.genres) ? seed.genres : (genre ? [genre] : [])
  };
}

function popularArtistFromSeed(seed, provider = 'itunes') {
  const details = popularSeedDetails(seed);
  const artistId = popularArtistId(details);
  const primaryGenre = details.genres[0];
  return artistId && details.artistName ? {
    artistId: catalogEntityId(provider, artistId), artistName: details.artistName,
    primaryGenreName: typeof primaryGenre === 'string' ? primaryGenre : primaryGenre?.name || '', catalogProvider: provider
  } : null;
}

async function getPopularCatalogItems() {
  const seeds = (await fetchPopularAlbumSeeds()).map(popularSeedDetails);
  const albums = seeds.map(seed => ({
    collectionId: popularReleaseId(seed), catalogProvider: 'itunes', collectionName: seed.name, artistName: seed.artistName,
    artistId: popularArtistId(seed) || null, artworkUrl100: seed.artworkUrl100, releaseDate: seed.releaseDate,
    trackCount: seed.trackCount || 10, collectionType: 'album'
  })).filter(album => album.collectionId && album.collectionName);
  const unresolvedSeeds = seeds.filter(seed => !popularArtistId(seed) && popularReleaseId(seed));
  const artistsByRelease = new Map();
  if (unresolvedSeeds.length) {
    try {
      const params = new URLSearchParams({id: unresolvedSeeds.map(popularReleaseId).join(','), entity: 'album', limit: '200'});
      const lookup = await requestCatalog(`${API}/lookup?${params}`);
      for (const item of lookup.results || []) {
        if (item.collectionId && item.artistId && item.artistName) {
          artistsByRelease.set(String(item.collectionId), {artistId: String(item.artistId), artistName: item.artistName});
        }
      }
    } catch (error) {
      console.warn('Could not fill in chart artist IDs from the iTunes catalog.', error);
    }
  }
  const artists = seeds.map(seed => {
    const catalogArtist = artistsByRelease.get(popularReleaseId(seed));
    return popularArtistFromSeed(catalogArtist ? {...seed, ...catalogArtist} : seed, 'itunes');
  }).filter(Boolean);
  return {albums, artists: artists.filter((artist, index) => artists.findIndex(item => item.artistId === artist.artistId) === index)};
}

function recentlyRatedMarkup(release, index) {
  const kind = String(release.type || 'ALBUM').toUpperCase();
  const average = Number.isFinite(Number(release.average)) ? `${formatAverage(Number(release.average))} / 10` : 'No average';
  const cover = release.artwork
    ? `<img class="recent-release-art" crossorigin="anonymous" src="${escapeAttr(artwork(release.artwork, 180))}" alt="${escapeAttr(release.title)} cover — click to use as accent" title="Click cover art to use its color" loading="lazy">`
    : `<span class="recent-release-fallback" aria-hidden="true">${escapeHTML([...String(release.title || 'A')][0])}</span>`;
  const usernames = Array.isArray(release.usernames) ? release.usernames : [];
  const credited = usernames.slice(0, 2).map(username => `@${username}`).join(', ');
  const moreNames = usernames.length > 2 ? ` +${usernames.length - 2}` : '';
  const byline = credited ? `${credited}${moreNames}` : 'Community rated';
  const ratedTracks = Number(release.rated_tracks) || 0;
  const totalTracks = Number(release.total_tracks) || 0;
  const trackCount = `${ratedTracks}/${totalTracks} tracks rated`;
  const label = `View ${release.title} by ${release.artist}. Rating ${average} from ${byline}; ${trackCount}.`;
  return `<button class="recent-release-card" type="button" data-open-recent-release="${index}" aria-label="${escapeAttr(label)}">${cover}<span class="recent-release-copy"><strong title="${escapeAttr(release.title)}">${escapeHTML(release.title)}</strong><small>${escapeHTML(release.artist)}</small><span class="recent-release-meta"><span>${escapeHTML(kind)}</span><span>${trackCount}</span><b>${escapeHTML(average)}</b></span><small class="recent-release-byline">${escapeHTML(byline)}</small></span></button>`;
}

function updateRecentlyRatedScroll() {
  const viewport = $('#recently-rated-viewport');
  const track = $('#recently-rated-track');
  const group = track.firstElementChild;
  if (!group) return;
  const cards = group.querySelectorAll('.recent-release-card');
  const firstCard = cards[0];
  const lastCard = cards[cards.length - 1];
  if (!firstCard || !lastCard) return;
  const nextGroup = group.nextElementSibling;
  const nextFirstCard = nextGroup?.querySelector('.recent-release-card');
  if (!nextFirstCard) return;
  const loopWidth = nextFirstCard.offsetLeft - firstCard.offsetLeft;
  if (!loopWidth) return;
  const requiredGroups = 2 + Math.ceil(viewport.clientWidth / loopWidth);
  while (track.children.length < requiredGroups) {
    const duplicate = group.cloneNode(true);
    duplicate.setAttribute('aria-hidden', 'true');
    duplicate.inert = false;
    duplicate.querySelectorAll('button').forEach(button => { button.tabIndex = -1; });
    track.append(duplicate);
  }
  if (Math.abs(recentlyRatedLoopWidth - loopWidth) > 1) {
    recentlyRatedLoopWidth = loopWidth;
    recentlyRatedScrollAdjusting = true;
    viewport.scrollLeft = loopWidth;
    requestAnimationFrame(() => { recentlyRatedScrollAdjusting = false; });
  }
  if (!recentlyRatedFrame) recentlyRatedFrame = requestAnimationFrame(animateRecentlyRatedScroll);
}

function normalizeRecentlyRatedScroll() {
  if (recentlyRatedScrollAdjusting || !recentlyRatedLoopWidth) return;
  const viewport = $('#recently-rated-viewport');
  const left = viewport.scrollLeft;
  const width = recentlyRatedLoopWidth;
  if (left < width || left >= width * 2) {
    recentlyRatedScrollAdjusting = true;
    let wrappedLeft = left;
    while (wrappedLeft < width) wrappedLeft += width;
    while (wrappedLeft >= width * 2) wrappedLeft -= width;
    viewport.scrollLeft = wrappedLeft;
    requestAnimationFrame(() => { recentlyRatedScrollAdjusting = false; });
  }
}

function animateRecentlyRatedScroll(timestamp) {
  const viewport = $('#recently-rated-viewport');
  if (!recentlyRatedFrameTime) recentlyRatedFrameTime = timestamp;
  const elapsed = Math.min(50, timestamp - recentlyRatedFrameTime);
  recentlyRatedFrameTime = timestamp;
  if (recentlyRatedItems.length && !reduceMotion && !recentlyRatedManualScroll && activePage === 'discover' && document.visibilityState === 'visible') {
    viewport.scrollLeft += elapsed * .028;
    normalizeRecentlyRatedScroll();
  }
  recentlyRatedFrame = requestAnimationFrame(animateRecentlyRatedScroll);
}

function restartRecentlyRatedAnimation() {
  if (recentlyRatedFrame) cancelAnimationFrame(recentlyRatedFrame);
  recentlyRatedFrameTime = 0;
  recentlyRatedFrame = requestAnimationFrame(animateRecentlyRatedScroll);
}

function renderRecentlyRated() {
  const section = $('#recently-rated-section');
  if (!section) return;
  const track = $('#recently-rated-track');
  const message = $('#recently-rated-message');
  section.hidden = !supabaseClient;
  message.textContent = recentlyRatedStatus || (recentlyRatedLoaded && !recentlyRatedItems.length
    ? 'No other shelves have qualifying recently rated releases yet.'
    : recentlyRatedLoaded ? '' : 'Loading community releases…');
  if (!recentlyRatedItems.length) {
    track.replaceChildren();
    recentlyRatedLoopWidth = 0;
    $('#recently-rated-viewport').scrollLeft = 0;
    return;
  }
  const group = document.createElement('div');
  group.className = 'recently-rated-group';
  group.innerHTML = recentlyRatedItems.map(recentlyRatedMarkup).join('');
  recentlyRatedLoopWidth = 0;
  track.replaceChildren(group);
  for (let index = 1; index < 3; index++) {
    const duplicate = group.cloneNode(true);
    duplicate.setAttribute('aria-hidden', 'true');
    duplicate.inert = false;
    duplicate.querySelectorAll('button').forEach(button => { button.tabIndex = -1; });
    track.append(duplicate);
  }
  updateRecentlyRatedScroll();
}

async function loadRecentlyRatedReleases(force = false) {
  if (!supabaseClient) {
    renderRecentlyRated();
    return;
  }
  if (!force && recentlyRatedLoaded) {
    renderRecentlyRated();
    return;
  }
  const requestId = ++recentlyRatedRequestId;
  recentlyRatedStatus = '';
  recentlyRatedLoaded = false;
  recentlyRatedItems = [];
  renderRecentlyRated();
  try {
    const {data, error} = await supabaseClient.rpc('side_a_recently_rated_releases', {requested_limit: 20});
    if (requestId !== recentlyRatedRequestId) return;
    if (error) throw error;
    recentlyRatedItems = Array.isArray(data) ? data : [];
    recentlyRatedLoaded = true;
    recentlyRatedStatus = '';
  } catch (error) {
    if (requestId !== recentlyRatedRequestId) return;
    recentlyRatedItems = [];
    recentlyRatedLoaded = true;
    recentlyRatedStatus = `Could not load community releases. Run the latest Supabase setup SQL. ${error.message}`;
  }
  renderRecentlyRated();
}

function renderRecentlyRatedContributors(contributors) {
  if (!contributors.length) return '<p class="recently-rated-detail-empty">No listeners have chosen to share individual track ratings for this release.</p>';
  return contributors.map(contributor => {
    const name = contributor.username ? `@${contributor.username}` : 'Anonymous listener';
    const tracks = Array.isArray(contributor.tracks) ? contributor.tracks : [];
    return `<section class="recently-rated-contributor"><div class="recently-rated-contributor-heading"><strong>${escapeHTML(name)}</strong><span>${escapeHTML(formatAverage(Number(contributor.average)))} / 10</span></div><div class="recently-rated-track-scores">${tracks.map(track => `<div><span>${escapeHTML(track.name)}</span><b>${escapeHTML(formatAverage(Number(track.rating)))}</b></div>`).join('')}</div></section>`;
  }).join('');
}

async function openRecentlyRatedDetail(release) {
  const dialog = $('#recently-rated-dialog');
  $('#recently-rated-detail-kicker').textContent = `${String(release.type || 'ALBUM').toUpperCase()} · LISTENER RATING`;
  $('#recently-rated-detail-title').textContent = release.title || 'Untitled release';
  $('#recently-rated-detail-artist').textContent = release.artist || 'Unknown artist';
  $('#recently-rated-detail-score').textContent = formatAverage(Number(release.average));
  const listenerCount = Number(release.listener_count) || 0;
  $('#recently-rated-detail-count').textContent = `/ 10 · ${listenerCount} ${listenerCount === 1 ? 'listener' : 'listeners'}; each rated at least 75% of tracks`;
  $('#recently-rated-detail-users').textContent = 'Track ratings are shown according to this listener’s privacy setting.';
  const art = $('#recently-rated-detail-art');
  art.hidden = !release.artwork;
  if (release.artwork) { art.crossOrigin = 'anonymous'; art.src = artwork(release.artwork, 600); }
  const contributors = $('#recently-rated-detail-contributors');
  contributors.innerHTML = '<p class="recently-rated-detail-empty">Loading shared track ratings…</p>';
  if (!dialog.open) dialog.showModal();
  try {
    const {data, error} = await supabaseClient.rpc('side_a_recently_rated_release_details', {
      requested_release_id: String(release.release_id), requested_rating_key: String(release.rating_key), requested_limit: 1
    });
    if (error) throw error;
    contributors.innerHTML = renderRecentlyRatedContributors(Array.isArray(data) ? data : []);
  } catch (error) {
    contributors.innerHTML = `<p class="recently-rated-detail-empty">Could not load track ratings. Run the latest Supabase setup SQL. ${escapeHTML(error.message)}</p>`;
  }
}

function renderPopularDiscover() {
  searchMatches = popularAlbums;
  searchArtistMatches = popularArtists;
  searchSongMatches = [];
  renderDiscoverResults($('#popular-results'), '', true);
  $('#popular-section').hidden = false;
  const filter = $('#discover-type-filter').value;
  $('#popular-message').textContent = filter === 'song'
    ? 'Popular song charts are not available here yet. Search above to find songs.'
    : popularAlbums.length || popularArtists.length ? '' : 'No popular releases or artists are available right now.';
}

async function loadPopularDiscover(force = false) {
  if (discoverHasSearched) return;
  if (!force && popularLoaded) {
    renderPopularDiscover();
    return;
  }
  const requestId = ++popularRequestId;
  popularLoaded = false;
  $('#popular-section').hidden = false;
  $('#popular-message').textContent = 'Loading popular releases and artists…';
  try {
    const items = await getPopularCatalogItems();
    if (requestId !== popularRequestId || discoverHasSearched) return;
    popularAlbums = items.albums;
    popularArtists = items.artists;
    popularLoaded = true;
    renderPopularDiscover();
  } catch (error) {
    if (requestId !== popularRequestId) return;
    popularLoaded = false;
    $('#popular-message').textContent = `${error.message} Try a search instead.`;
  }
}

function suggestionMatchRank(text, query) {
  const normalizedText = normalizeArtistName(text);
  const normalizedQuery = normalizeArtistName(query);
  if (!normalizedText || !normalizedQuery) return 4;
  if (normalizedText === normalizedQuery) return 0;
  if (normalizedText.startsWith(normalizedQuery)) return 1;
  if (String(text).toLowerCase().split(/\s+/).some(word => normalizeArtistName(word).startsWith(normalizedQuery))) return 2;
  if (normalizedText.includes(normalizedQuery)) return 3;
  return 4;
}

function buildSuggestions(albums, artists, query) {
  const matches = [
    ...artists.slice(0, 10).map((artist, index) => ({
      kind: 'artist', item: artist, rank: suggestionMatchRank(artist.artistName, query), catalogRank: index,
      title: artist.artistName, detail: artist.primaryGenreName || 'Artist', searchTerm: artist.artistName
    })),
    ...albums.slice(0, 16).map((album, index) => ({
      kind: 'album', item: album,
      rank: Math.min(suggestionMatchRank(album.collectionName, query), suggestionMatchRank(album.artistName, query) + 1),
      catalogRank: index, title: album.collectionName,
      detail: `${album.artistName} · ${releaseType(album)}`,
      searchTerm: `${album.collectionName} ${album.artistName}`.trim()
    }))
  ];
  return orderSuggestions(matches);
}

function orderSuggestions(suggestions) {
  return [...suggestions].sort((a, b) => a.catalogRank - b.catalogRank || (a.kind === b.kind ? 0 : a.kind === 'album' ? -1 : 1));
}

function orderCatalogResults(items, query, getMatchRank) {
  return items.map((item, index) => ({item, index, rank: getMatchRank(item, query)}))
    .sort((a, b) => searchSort === 'popular' ? a.index - b.index : a.rank - b.rank || a.index - b.index)
    .map(entry => entry.item);
}

function songCollection(song) {
  return {
    collectionId: String(song.collectionId), catalogProvider: song.catalogProvider || 'itunes',
    collectionName: song.collectionName || song.trackName, artistName: song.artistName || 'Unknown artist',
    artistId: song.artistId || null, artworkUrl100: song.artworkUrl100 || '', releaseDate: song.releaseDate || '',
    trackCount: song.collectionTrackCount || 0, collectionType: 'album'
  };
}

function songResultMarkup(song) {
  const collection = songCollection(song);
  const alreadySaved = records.some(record => String(record.id) === String(collection.collectionId));
  return `<article class="search-result song-search-result"><button class="result-open" type="button" data-open-catalog="${escapeAttr(collection.collectionId)}" aria-label="Open ${escapeAttr(song.trackName)} by ${escapeAttr(song.artistName)}"><img class="result-art" src="${escapeAttr(artwork(song.artworkUrl100, 160))}" crossorigin="anonymous" alt="Cover art — click to use as accent" title="Click cover art to use its color" loading="lazy"><span class="result-info"><span class="result-title">${escapeHTML(song.trackName)}</span><span class="result-meta">${escapeHTML(song.artistName)} · ${escapeHTML(collection.collectionName || 'Unknown release')} · SONG</span></span></button><button class="result-add" type="button" data-add="${escapeAttr(collection.collectionId)}" ${alreadySaved ? 'disabled' : ''}>${alreadySaved ? 'On shelf' : 'Add release'}</button></article>`;
}

function renderDiscoverResults(container, query = '', popular = false) {
  if (!container) return;
  const filter = $('#discover-type-filter').value || 'all';
  const entries = [];
  if (filter === 'all') {
    searchArtistMatches.forEach((item, index) => entries.push({kind: 'artist', item, index}));
  }
  searchMatches.forEach((item, index) => {
    if (filter === 'all' || filter === 'release' || releaseType(item).toLowerCase() === filter) entries.push({kind: 'release', item, index});
  });
  if (filter === 'all' || filter === 'song') {
    searchSongMatches.forEach((item, index) => entries.push({kind: 'song', item, index}));
  }
  if (!popular && query && searchSort !== 'popular') {
    const rank = entry => entry.kind === 'artist'
      ? suggestionMatchRank(entry.item.artistName, query)
      : entry.kind === 'song'
        ? Math.min(suggestionMatchRank(entry.item.trackName, query), suggestionMatchRank(entry.item.artistName, query) + 1)
        : Math.min(suggestionMatchRank(entry.item.collectionName, query), suggestionMatchRank(entry.item.artistName, query) + 1);
    entries.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  } else {
    const kindOrder = {artist: 0, release: 1, song: 2};
    entries.sort((a, b) => a.index - b.index || kindOrder[a.kind] - kindOrder[b.kind]);
  }
  const counts = {artist: 0, release: 0, song: 0};
  container.innerHTML = entries.filter(entry => {
    const max = entry.kind === 'artist' ? 8 : entry.kind === 'song' ? 16 : 12;
    if (counts[entry.kind] >= max) return false;
    counts[entry.kind]++;
    return true;
  }).map(entry => entry.kind === 'artist'
    ? artistResultMarkup(entry.item)
    : entry.kind === 'song' ? songResultMarkup(entry.item) : resultMarkup(entry.item)).join('');
}

function renderSearchResults(query) {
  renderDiscoverResults($('#search-results'), query);
}

function renderSuggestionOptions() {
  const options = orderSuggestions(liveSuggestions).slice(0, 8);
  activeSuggestionIndex = -1;
  $('#search-suggestion-options').innerHTML = options.length
    ? options.map(suggestionMarkup).join('')
    : '<div class="suggestion-status" role="status">No matching suggestions. Press Enter to search.</div>';
  $('#search-input').removeAttribute('aria-activedescendant');
}

function setSearchSort(sort) {
  searchSort = sort === 'popular' ? 'popular' : 'relevant';
  document.querySelectorAll('.search-sort-select').forEach(select => { select.value = searchSort; syncSearchSelect(select); });
  if (discoverHasSearched && (searchMatches.length || searchArtistMatches.length || searchSongMatches.length)) renderSearchResults($('#search-input').value.trim());
  if (!$('#search-suggestions').hidden && liveSuggestions.length) renderSuggestionOptions();
}

function suggestionMarkup(suggestion, index) {
  const art = suggestion.kind === 'album'
    ? `<img class="suggestion-art" src="${escapeAttr(artwork(suggestion.item.artworkUrl100, 100))}" alt="" loading="lazy">`
    : `<span class="suggestion-artist-mark" aria-hidden="true">${escapeHTML([...suggestion.title][0] || '♫')}</span>`;
  const kind = suggestion.kind === 'artist' ? 'ARTIST' : releaseType(suggestion.item);
  return `<button class="search-suggestion" id="search-suggestion-${index}" type="button" role="option" aria-selected="false" data-suggestion-index="${index}" data-search-term="${escapeAttr(suggestion.searchTerm)}">${art}<span class="suggestion-copy"><strong>${escapeHTML(suggestion.title)}</strong><span>${escapeHTML(suggestion.detail)}</span></span><span class="suggestion-kind">${escapeHTML(kind)}</span></button>`;
}

function showSuggestionStatus(message) {
  $('#search-suggestion-options').innerHTML = `<div class="suggestion-status" role="status">${escapeHTML(message)}</div>`;
  const panel = $('#search-suggestions');
  panel.hidden = false;
  $('#search-input').setAttribute('aria-expanded', 'true');
}

function hideSearchSuggestions() {
  clearTimeout(searchTimer);
  searchTimer = null;
  suggestionRequestId++;
  liveSuggestions = [];
  activeSuggestionIndex = -1;
  $('#search-suggestions').hidden = true;
  $('#search-suggestion-options').innerHTML = '';
  $('#search-input').setAttribute('aria-expanded', 'false');
  $('#search-input').removeAttribute('aria-activedescendant');
}

function setActiveSuggestion(index) {
  const options = $('#search-suggestion-options').querySelectorAll('[data-suggestion-index]');
  if (!options.length) return;
  activeSuggestionIndex = (index + options.length) % options.length;
  options.forEach((option, optionIndex) => option.setAttribute('aria-selected', String(optionIndex === activeSuggestionIndex)));
  const activeOption = options[activeSuggestionIndex];
  $('#search-input').setAttribute('aria-activedescendant', activeOption.id);
  activeOption.scrollIntoView({block: 'nearest'});
}

async function performSuggestions(query, requestId) {
  try {
    const [albums, artists] = await Promise.all([searchAlbums(query), searchArtists(query)]);
    if (requestId !== suggestionRequestId || query !== $('#search-input').value.trim()) return;
    liveSuggestions = buildSuggestions(albums, artists, query);
    const panel = $('#search-suggestions');
    renderSuggestionOptions();
    panel.hidden = false;
    $('#search-input').setAttribute('aria-expanded', 'true');
    $('#search-input').removeAttribute('aria-activedescendant');
  } catch (error) {
    if (requestId === suggestionRequestId) showSuggestionStatus(`${error.message || 'Catalog suggestions are unavailable.'} Press Enter to retry.`);
  }
}

function normalizeArtistName(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function normalizeEditionTitle(title) {
  return normalizeArtistName(String(title || '').replace(/\b(super deluxe|deluxe|expanded|anniversary|bonus tracks?|special|complete|standard|edition|version|remaster(?:ed)?|explicit|clean|mono|stereo|digital)\b/gi, ''));
}

function editionSearchTitle(title) {
  return String(title || '')
    .replace(/[\[(][^)\]]*(?:super deluxe|deluxe|expanded|anniversary|bonus track|special edition|complete edition|standard edition|remaster|explicit|clean)[^)\]]*[\])]/gi, ' ')
    .replace(/\b(super deluxe|deluxe|expanded|anniversary|bonus tracks?|special edition|complete edition|standard edition|remaster(?:ed)?|explicit|clean)\b/gi, ' ')
    .replace(/[\s\-–—:]+$/g, '').trim();
}

function editionButtonLabel(edition, index) {
  const marker = String(edition.title || '').match(/\b(super deluxe(?: edition)?|deluxe(?: edition)?|bonus tracks?(?: version)?|expanded(?: edition)?|anniversary(?: edition)?|special edition|complete edition|standard edition|remastered?|explicit|clean|mono|stereo|digital)\b/i);
  if (marker) return marker[0].replace(/\b\w/g, character => character.toUpperCase());
  const title = String(edition.title || '');
  const opening = Math.max(title.lastIndexOf('('), title.lastIndexOf('['));
  const suffix = opening >= 0 && (title.endsWith(')') || title.endsWith(']')) ? title.slice(opening + 1, -1) : '';
  if (suffix) return suffix.trim();
  return index === 0 ? 'Standard edition' : `Edition ${index + 1}`;
}

function releaseType(item) {
  const tracks = Number(item.trackCount);
  if (tracks <= 1) return 'SINGLE';
  if (tracks <= 6) return 'EP';
  return 'ALBUM';
}

function resultMarkup(album) {
  const alreadySaved = records.some(record => record.id === album.collectionId);
  const year = album.releaseDate?.slice(0, 4);
  return `<article class="search-result">
    <button class="result-open" type="button" data-open-catalog="${album.collectionId}" aria-label="Open ${escapeAttr(album.collectionName)} by ${escapeAttr(album.artistName)}">
      <img class="result-art" src="${escapeAttr(artwork(album.artworkUrl100, 160))}" crossorigin="anonymous" alt="Cover art — click to use as accent" title="Click cover art to use its color" loading="lazy">
      <span class="result-info"><span class="result-title">${escapeHTML(album.collectionName)}</span><span class="result-meta">${escapeHTML(album.artistName)} · ${year ? `${escapeHTML(year)} · ` : ''}${releaseType(album)}</span></span>
    </button>
    <button class="result-add" data-add="${album.collectionId}" ${alreadySaved ? 'disabled' : ''}>${alreadySaved ? 'On shelf' : '+ Add'}</button>
  </article>`;
}

function artistResultMarkup(artist) {
  const initial = [...artist.artistName][0] || '♫';
  const score = artistScoreInfo(artist);
  const scoreLabel = artistScoreLabel(score);
  const saved = isArtistSaved(artist.artistId);
  const playback = artistPlaybackLink(artist);
  return `<div class="artist-result"><button class="artist-result-open" type="button" data-artist-id="${escapeAttr(artist.artistId)}"><span class="artist-result-avatar" aria-hidden="true">${escapeHTML(initial)}</span><span class="artist-result-info"><span class="artist-result-name">${escapeHTML(artist.artistName)}</span><span class="artist-result-meta">${escapeHTML(artist.primaryGenreName || 'Artist')}</span><span class="artist-result-score">${escapeHTML(scoreLabel)}</span></span><span class="artist-result-arrow" aria-hidden="true">↗</span></button><a class="track-play-link artist-play-link" data-artist-play-link href="${escapeAttr(playback.url)}" target="_self" aria-label="Open ${escapeAttr(artist.artistName)} in ${playback.service}" title="Open in ${playback.service}">▶</a><button class="artist-save-button" type="button" data-save-artist-id="${escapeAttr(artist.artistId)}" aria-pressed="${saved}" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : 'Save'}</button></div>`;
}

function renderArtistScores() {
  if (currentArtist) {
    const info = artistScoreInfo(currentArtist);
    const average = info.average == null ? '—' : formatAverage(info.average);
    const summary = info.count
      ? info.mode === 'releases'
        ? `The average of ${info.count} rated release${info.count === 1 ? '' : 's'}; each release counts equally.`
        : `Based on ${info.count} rated song${info.count === 1 ? '' : 's'} across ${info.records} saved release${info.records === 1 ? '' : 's'}.`
      : info.mode === 'releases'
        ? 'Rate songs on saved albums, EPs, or singles to build a release average.'
        : 'Rate songs on this artist’s saved releases to build an average.';
    const kicker = info.mode === 'releases' ? 'AVERAGE OF RELEASE AVERAGES' : 'AVERAGE OF YOUR RATED SONGS';
    $('#artist-score').innerHTML = `<div class="artist-score-kicker">${kicker}</div><div class="artist-score-value"><strong>${average}</strong><span>/ 10</span></div><p>${summary}</p>`;
  }
  document.querySelectorAll('.discover-results [data-artist-id]').forEach(button => {
    const artist = searchArtistMatches.find(item => String(item.artistId) === button.dataset.artistId);
    if (!artist) return;
    const info = artistScoreInfo(artist);
    $('.artist-result-score', button).textContent = artistScoreLabel(info);
  });
  updateArtistSaveControls();
}

function showMessage(text, kind = '') {
  const node = $('#search-message');
  node.textContent = text;
  node.className = `search-message ${kind}`;
}

async function performSearch(query, requestId) {
  const button = $('#search-button');
  button.disabled = true;
  button.querySelector('span').textContent = 'Searching…';
  showMessage('Looking through the catalog…');
  try {
    const [albums, artists, songs] = await Promise.all([searchAlbums(query), searchArtists(query), searchSongs(query).catch(error => { console.warn('Song search was unavailable.', error); return []; })]);
    if (requestId !== searchRequestId || query !== $('#search-input').value.trim()) return;
    searchMatches = albums;
    searchArtistMatches = artists;
    searchSongMatches = songs;
    const summary = [
      artists.length && `${artists.length} artist${artists.length === 1 ? '' : 's'}`,
      albums.length && `${albums.length} release${albums.length === 1 ? '' : 's'}`,
      songs.length && `${songs.length} song${songs.length === 1 ? '' : 's'}`
    ].filter(Boolean).join(' and ');
    showMessage(summary ? `${summary} found` : 'No matches found. Try another album or artist.');
    $('#discover-search-heading').hidden = !summary;
    document.querySelectorAll('.search-sort-select').forEach(select => { select.value = searchSort; syncSearchSelect(select); });
    renderSearchResults(query);
  } catch (error) {
    if (requestId === searchRequestId) showMessage(`${error.message} Check your connection or try again later.`, 'error');
  } finally {
    if (requestId === searchRequestId) {
      button.disabled = false;
      button.querySelector('span').textContent = 'Search';
    }
  }
}

function scheduleSearch() {
  clearTimeout(searchTimer);
  searchTimer = null;
  searchRequestId++;
  const button = $('#search-button');
  button.disabled = false;
  button.querySelector('span').textContent = 'Search';
  const query = $('#search-input').value.trim();
  hideSearchSuggestions();
  if (query.length < 2) return;
  const requestId = ++suggestionRequestId;
  showSuggestionStatus('Finding popular matches…');
  searchTimer = setTimeout(() => {
    searchTimer = null;
    performSuggestions(query, requestId);
  }, 250);
}

function revealSearchSuggestions() {
  const query = $('#search-input').value.trim();
  if (query.length < 2 || !$('#search-suggestions').hidden || searchTimer !== null) return;
  scheduleSearch();
}

function onSearch(event) {
  event.preventDefault();
  clearTimeout(searchTimer);
  hideSearchSuggestions();
  const query = $('#search-input').value.trim();
  if (!query) {
    if (activePage !== 'discover') setPage('discover');
    showMessage('Type an album or artist to get started.');
    return;
  }
  discoverHasSearched = true;
  $('#popular-section').hidden = true;
  $('#discover-search-heading').hidden = false;
  if (activePage !== 'discover') setPage('discover');
  const requestId = ++searchRequestId;
  searchMatches = [];
  searchArtistMatches = [];
  searchSongMatches = [];
  $('#search-results').innerHTML = '';
  $('#discover-search-heading').hidden = true;
  performSearch(query, requestId);
}

async function openSearchSuggestion(suggestion) {
  if (!suggestion) return;
  hideSearchSuggestions();
  if (suggestion.kind === 'artist') {
    openArtist(suggestion.item, 'discover');
    return;
  }
  const album = suggestion.item;
  if (!searchMatches.some(item => String(item.collectionId) === String(album.collectionId))) {
    searchMatches = [album, ...searchMatches];
  }
  const savedRecord = records.find(record => String(record.id) === String(album.collectionId));
  if (savedRecord) {
    openRecord(savedRecord.id);
    return;
  }
  try {
    const record = await buildAlbumRecord(album.collectionId);
    if (record) openRecord(record.id, record);
  } catch (error) {
    showMessage(`Couldn't load this record's tracks. ${error.message}`, 'error');
  }
}

function visibleSuggestions() {
  return orderSuggestions(liveSuggestions).slice(0, 8);
}

async function addAlbum(collectionId, sourceButton = null) {
  if (records.some(record => String(record.id) === String(collectionId))) return records.find(record => String(record.id) === String(collectionId));
  const button = sourceButton || $(`[data-add="${collectionId}"]`);
  if (button) { button.disabled = true; button.textContent = 'Adding…'; }
  try {
    const record = await buildAlbumRecord(collectionId);
    if (!record) throw new Error('The release could not be found.');
    records.unshift(record);
    saveRecords();
    showMessage(`Added “${record.title}” to your shelf.`);
    const resultButton = sourceButton || $(`[data-add="${collectionId}"]`);
    if (resultButton) { resultButton.disabled = true; resultButton.textContent = 'On shelf'; }
    return record;
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = '+ Add'; }
    const message = `Couldn't load this record's tracks. ${error.message}`;
    if (activePage === 'artist') $('#artist-message').textContent = message;
    else showMessage(message, 'error');
  }
}

async function buildAlbumRecord(collectionId) {
  let album = searchMatches.find(item => String(item.collectionId) === String(collectionId));
  if (!album) {
    const song = searchSongMatches.find(item => String(item.collectionId) === String(collectionId));
    if (song) album = songCollection(song);
  }
  if (!album) return null;
  const provider = normalizeCatalogProvider(album.catalogProvider || catalogEntityParts(collectionId).provider);
  const tracks = await lookupTracks(collectionId, provider);
  return {
    id: album.collectionId,
    title: album.collectionName,
    artist: album.artistName,
    artistId: album.artistId || album.collectionArtistId || null,
    catalogProvider: provider,
    artwork: artwork(album.artworkUrl100, 600),
    year: album.releaseDate?.slice(0, 4) || '',
    type: releaseType({...album, trackCount: tracks.length}),
    addedAt: Date.now(),
    tracks
  };
}

function recordMarkup(record, shelfItemId = record.id) {
  const info = scoreInfo(record);
  const progress = info.total ? Math.round(info.count / info.total * 100) : 0;
  const coverUrl = record.artwork ? artwork(record.artwork, 480) : '';
  const isSelectedCover = Boolean(coverAccent && coverUrl && coverAccent.url === coverUrl);
  return `<article class="album-card" tabindex="0" role="button" aria-label="Rate ${escapeAttr(record.title)} by ${escapeAttr(record.artist)}" data-open="${record.id}" data-shelf-item-id="${escapeAttr(shelfItemId)}">
    <div class="album-art-wrap">${record.artwork ? `<img class="album-art" src="${escapeAttr(coverUrl)}" crossorigin="anonymous" alt="${escapeAttr(record.title)} cover — click to use as accent" title="Click cover art to use its color" loading="lazy"><button class="cover-accent-select" type="button" data-use-cover-accent data-cover-accent-url="${escapeAttr(coverUrl)}" aria-pressed="${isSelectedCover}"${coverAccentPickerActive ? '' : ' hidden'} aria-label="${isSelectedCover ? 'Using' : 'Use'} ${escapeAttr(record.title)} cover for accent color">${isSelectedCover ? 'Using cover' : 'Use cover'}</button>` : '<div class="album-fallback">A</div>'}
    <span class="rating-badge">${info.average == null ? '—' : `${formatAverage(info.average)} <small>/ 10</small>`}</span><span class="card-type">${escapeHTML(record.type || 'ALBUM / EP')}</span></div>
    <h3>${escapeHTML(record.title)}</h3><div class="album-artist">${escapeHTML(record.artist)}${record.year ? ` · ${escapeHTML(record.year)}` : ''}</div>
    <div class="card-progress"><span style="width:${progress}%"></span></div><div class="card-progress-label">${info.count} / ${info.total} TRACKS RATED</div>
  </article>`;
}

function renderLibrary() {
  $('#all-count').textContent = records.length;
  const names = {all: 'All records', rated: 'Rated', unrated: 'In progress'};
  $('#view-name').textContent = activePage === 'shelf' ? (activeFilter === 'all' ? 'Record shelf' : names[activeFilter]) : activePage === 'artist' ? $('#artist-page-name').textContent : activePage === 'stats' ? 'Stats' : activePage === 'matchup' ? 'Compare songs' : 'Find music';
  $('#library-title').childNodes[0].textContent = activeFilter === 'all' ? 'On your shelf ' : names[activeFilter] + ' ';
  let visible = records.filter(record => {
    const info = scoreInfo(record);
    if (activeFilter === 'rated') return info.count > 0;
    if (activeFilter === 'unrated') return info.count === 0 || info.count < info.total;
    return true;
  });
  $('#shelf-count').textContent = activeFilter === 'all' ? visible.length + savedArtists.length : visible.length;
  renderShelfRows(visible);
  renderArtistScores();
  renderRecentlyRated();
  if ($('#stats-page')) renderStats();
  const empty = $('#empty-state');
  empty.classList.toggle('visible', visible.length === 0 && (activeFilter !== 'all' ? records.length > 0 : savedArtists.length === 0));
  if (visible.length === 0 && records.length && activeFilter !== 'all') {
    $('h3', empty).textContent = activeFilter === 'rated' ? 'No rated records yet.' : 'All caught up.';
    $('p', empty).textContent = activeFilter === 'rated' ? 'Rate a song to see the record here.' : 'You’ve finished rating every track on your shelf.';
  } else {
    $('h3', empty).textContent = 'Your shelf is waiting.';
    $('p', empty).textContent = 'Search for a favorite record above to start building your collection.';
  }
}

function setPage(page) {
  activePage = ['discover', 'stats', 'matchup'].includes(page) ? page : 'shelf';
  artistRequestId++;
  $('#shelf-page').hidden = activePage !== 'shelf';
  $('#discover-page').hidden = activePage !== 'discover';
  $('#stats-page').hidden = activePage !== 'stats';
  $('#matchup-page').hidden = activePage !== 'matchup';
  $('#artist-page').hidden = true;
  document.querySelectorAll('[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === activePage));
  $('#view-name').textContent = activePage === 'shelf' ? (activeFilter === 'all' ? 'Record shelf' : {rated: 'Rated', unrated: 'In progress'}[activeFilter]) : activePage === 'stats' ? 'Stats' : activePage === 'matchup' ? 'Compare songs' : 'Find music';
  if (activePage === 'stats') renderStats();
  if (activePage === 'matchup') chooseSongMatchup();
  if (activePage === 'discover') {
    void loadRecentlyRatedReleases();
    if (!discoverHasSearched) void loadPopularDiscover();
    requestAnimationFrame(() => {
      updateRecentlyRatedScroll();
      restartRecentlyRatedAnimation();
    });
  }
  window.scrollTo(0, 0);
}

function ratedShelfSongs() {
  return uniqueTrackEntries(records)
    .filter(({track}) => Number.isFinite(Number(track.rating)) && Number(track.rating) >= 1 && Number(track.rating) <= 10)
    .map(({record, track, key}) => ({
      key, record, track, recordId: String(record.id), trackId: String(track.id), name: track.name, artist: track.artist || record.artist,
      release: record.title, artwork: record.artwork, rating: Number(track.rating)
    }));
}

const MATCHUP_ELO_K_FACTOR_LOW = 96;
const MATCHUP_ELO_K_FACTOR_HIGH = 32;
const MATCHUP_ELO_POINTS_PER_RATING_POINT = 400;

function matchupEloKFactor(song) {
  const ratingProgress = (Math.max(1, Math.min(10, song.rating)) - 1) / 9;
  return MATCHUP_ELO_K_FACTOR_LOW + (MATCHUP_ELO_K_FACTOR_HIGH - MATCHUP_ELO_K_FACTOR_LOW) * ratingProgress;
}

function matchupEloUpdate(player, opponent, result) {
  const ratingDifference = (player.rating - opponent.rating) * MATCHUP_ELO_POINTS_PER_RATING_POINT;
  const expected = 1 / (1 + 10 ** (-ratingDifference / 400));
  const currentCents = Math.round(player.rating * 100);
  const nextCents = Math.max(100, Math.min(1000, Math.round(currentCents + matchupEloKFactor(player) * (result - expected) * 100 / MATCHUP_ELO_POINTS_PER_RATING_POINT)));
  return {rating: nextCents / 100, change: (nextCents - currentCents) / 100};
}

function matchupOutcome(songs, choice) {
  const winner = songs[choice];
  const loser = songs[choice === 0 ? 1 : 0];
  return {
    winner,
    loser,
    winnerUpdate: matchupEloUpdate(winner, loser, 1),
    loserUpdate: matchupEloUpdate(loser, winner, 0)
  };
}

function formatMatchupChange(value) {
  return Math.abs(value).toFixed(2).replace(/\.?0+$/, '') || '0';
}

function matchupSongCard(song, choice) {
  const playback = trackPlaybackLink(song.record, song.track);
  const choiceMarkup = songMatchup.completed
    ? `<div class="matchup-choice-button">Applied ${songMatchup.appliedChanges[choice] < 0 ? '−' : '+'}${formatMatchupChange(songMatchup.appliedChanges[choice])}</div>`
    : (() => {
        const {winnerUpdate, loserUpdate} = songMatchup.outcomes[choice];
        return `<button type="button" class="matchup-choice-button" data-song-matchup-choice="${choice}">This song is better <small>You +${formatMatchupChange(winnerUpdate.change)} · Other −${formatMatchupChange(-loserUpdate.change)}</small></button>`;
      })();
  return `<article class="matchup-song-card"><div class="matchup-song-art">${song.artwork ? `<img src="${escapeAttr(artwork(song.artwork, 300))}" alt="" loading="lazy">` : '<span aria-hidden="true">A</span>'}</div><div class="matchup-song-rating">${formatAverage(song.rating)} <small>/ 10</small></div><div class="matchup-song-title-row"><h2>${escapeHTML(song.name)}</h2><a class="track-play-link" href="${escapeAttr(playback.url)}" target="_self" aria-label="Open ${escapeAttr(song.name)} in ${playback.service}" title="Open in ${playback.service}">▶</a></div><p>${escapeHTML(song.artist)}<br>${escapeHTML(song.release)}</p>${choiceMarkup}</article>`;
}

function renderSongMatchup(message = '') {
  const container = $('#song-matchup');
  if (!songMatchup) {
    container.innerHTML = `<div class="matchup-empty">${escapeHTML(message || 'Rate at least two songs on your shelf to start comparing.')}</div>`;
    return;
  }
  songMatchup.outcomes = songMatchup.completed ? [] : [matchupOutcome(songMatchup.songs, 0), matchupOutcome(songMatchup.songs, 1)];
  $('#new-song-matchup').textContent = songMatchup.completed ? 'Next matchup' : 'New matchup';
  const [first, second] = songMatchup.songs;
  container.innerHTML = `${matchupSongCard(first, 0)}<div class="matchup-versus" aria-hidden="true">VS</div>${matchupSongCard(second, 1)}`;
}

function chooseSongMatchup() {
  const songs = ratedShelfSongs();
  if (songs.length < 2) {
    songMatchup = null;
    renderSongMatchup();
    return;
  }
  const sortedSongs = [...songs].sort((a, b) => a.rating - b.rating || a.key.localeCompare(b.key));
  let candidatePairs = [];
  for (let firstIndex = 0; firstIndex < sortedSongs.length; firstIndex++) {
    for (let secondIndex = firstIndex + 1; secondIndex < sortedSongs.length; secondIndex++) {
      const first = sortedSongs[firstIndex];
      const second = sortedSongs[secondIndex];
      const gap = second.rating - first.rating;
      if (first.rating >= 10 && second.rating >= 10) continue;
      candidatePairs.push({songs: [first, second], weight: 1 / (1 + gap)});
    }
  }
  if (!candidatePairs.length) {
    songMatchup = null;
    renderSongMatchup('Compare needs at least one song rated below 10.');
    return;
  }
  const totalWeight = candidatePairs.reduce((sum, candidate) => sum + candidate.weight, 0);
  let selection = Math.random() * totalWeight;
  const pair = candidatePairs.find(candidate => (selection -= candidate.weight) < 0)?.songs || candidatePairs[candidatePairs.length - 1].songs;
  pair.sort((a, b) => a.key.localeCompare(b.key));
  songMatchup = {songs: pair};
  renderSongMatchup();
}

function writeSavedTrackRating(song, rating) {
  const record = records.find(item => String(item.id) === song.recordId);
  if (!record) return false;
  const edition = releaseEditions(record).find(item => (item.tracks || []).some(track => String(track.id) === song.trackId));
  const track = edition?.tracks.find(item => String(item.id) === song.trackId);
  if (!track) return false;
  const key = trackMatchKey(track, record);
  const ratedAt = rating == null ? null : Date.now();
  const updateTrack = savedTrack => {
    savedTrack.rating = rating;
    if (ratedAt == null) delete savedTrack.ratedAt;
    else savedTrack.ratedAt = ratedAt;
    delete savedTrack.matchupCount;
    delete savedTrack.matchupRatingDeviation;
    delete savedTrack.matchupVolatility;
  };
  if (!key) {
    updateTrack(track);
    return true;
  }
  for (const savedRecord of records) {
    for (const savedEdition of releaseEditions(savedRecord)) {
      for (const savedTrack of savedEdition.tracks || []) {
        if (trackMatchKey(savedTrack, savedRecord) === key) updateTrack(savedTrack);
      }
    }
  }
  return true;
}

function applySongMatchupChoice(choice) {
  if (![0, 1].includes(choice) || !songMatchup?.songs[choice]) return;
  const outcome = songMatchup.outcomes?.[choice] || matchupOutcome(songMatchup.songs, choice);
  if (writeSavedTrackRating(outcome.winner, outcome.winnerUpdate.rating) &&
      writeSavedTrackRating(outcome.loser, outcome.loserUpdate.rating)) {
    const changesByKey = new Map([
      [outcome.winner.key, outcome.winnerUpdate.change],
      [outcome.loser.key, outcome.loserUpdate.change]
    ]);
    songMatchup.appliedChanges = songMatchup.songs.map(song => changesByKey.get(song.key));
    outcome.winner.rating = outcome.winnerUpdate.rating;
    outcome.loser.rating = outcome.loserUpdate.rating;
    songMatchup.completed = true;
    saveRecords();
    renderSongMatchup();
  }
}

async function openArtist(artistOrId, returnPage = activePage) {
  let artist = typeof artistOrId === 'object'
    ? artistOrId
    : searchArtistMatches.find(item => String(item.artistId) === String(artistOrId));
  if (!artist?.artistId || !artist.artistName) return;
  const provider = normalizeCatalogProvider(artist.catalogProvider || catalogEntityParts(artist.artistId).provider);
  artist = {...artist, catalogProvider: provider};
  artistReturnPage = returnPage === 'shelf' ? 'shelf' : 'discover';
  $('#artist-back').textContent = artistReturnPage === 'shelf' ? '← BACK TO RECORD SHELF' : '← BACK TO FIND MUSIC';
  const requestId = ++artistRequestId;
  activePage = 'artist';
  $('#shelf-page').hidden = true;
  $('#discover-page').hidden = true;
  $('#stats-page').hidden = true;
  $('#matchup-page').hidden = true;
  $('#artist-page').hidden = false;
  document.querySelectorAll('[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === 'discover'));
  $('#artist-page-name').textContent = artist.artistName;
  $('#artist-page-meta').textContent = artist.primaryGenreName || 'Artist';
  const artistPlayback = artistPlaybackLink(artist);
  $('#artist-play-button').href = artistPlayback.url;
  $('#artist-play-button').setAttribute('aria-label', `Open ${artist.artistName} in ${artistPlayback.service}`);
  $('#artist-play-button').title = `Open in ${artistPlayback.service}`;
  currentArtist = artist;
  renderArtistScores();
  void refreshCommunityRating($('#artist-community-rating'), 'artist', artist.artistId);
  $('#view-name').textContent = artist.artistName;
  $('#artist-message').textContent = 'Loading discography…';
  $('#artist-discography').innerHTML = '';
  window.scrollTo(0, 0);
  try {
    let artistInfo = null;
    let releases = [];
    if (provider === 'spotify') {
      const {id} = catalogEntityParts(artist.artistId, provider);
      let next = `https://api.spotify.com/v1/artists/${encodeURIComponent(id)}/albums?include_groups=album,single&market=US&limit=50`;
      while (next && releases.length < 200) {
        const data = await requestMusicCatalog(provider, next);
        releases.push(...(data.items || []).map(normalizeSpotifyAlbum));
        next = data.next;
      }
    } else if (provider === 'apple') {
      const {id} = catalogEntityParts(artist.artistId, provider);
      let next = `https://api.music.apple.com/v1/catalog/us/artists/${encodeURIComponent(id)}/albums?limit=100`;
      while (next && releases.length < 200) {
        const data = await requestMusicCatalog(provider, next);
        releases.push(...(data.data || []).map(normalizeAppleAlbum));
        next = data.next ? `https://api.music.apple.com${data.next}` : null;
      }
    } else {
      const params = new URLSearchParams({id: String(artist.artistId), entity: 'album', limit: '200', country: 'us'});
      const data = await requestCatalog(`${API}/lookup?${params}`);
      artistInfo = (data.results || []).find(item => item.wrapperType === 'artist');
      releases = (data.results || []).filter(item => item.collectionId && item.collectionName).map(item => ({...item, catalogProvider: 'itunes'}));
    }
    if (requestId !== artistRequestId) return;
    const uniqueReleases = [...new Map(releases.map(item => [item.collectionId, item])).values()]
      .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
    const artistReleases = uniqueReleases.map(release => ({...release, artistId: artist.artistId, artistName: artist.artistName, catalogProvider: provider}));
    searchMatches = [...searchMatches.filter(item => !artistReleases.some(release => release.collectionId === item.collectionId)), ...artistReleases];
    $('#artist-page-meta').textContent = [artistInfo?.primaryGenreName || artist.primaryGenreName, `${uniqueReleases.length} releases`].filter(Boolean).join(' · ');
    $('#artist-message').textContent = uniqueReleases.length ? 'DISCOGRAPHY' : 'No releases found for this artist.';
    $('#artist-discography').innerHTML = artistReleases.map(resultMarkup).join('');
    renderArtistScores();
  } catch (error) {
    if (requestId === artistRequestId) $('#artist-message').textContent = `${error.message} Check your connection and try again.`;
  }
}

async function openDetailArtist(button) {
  const record = currentDetailRecord();
  if (!record) return;
  let artist = record.artistId
    ? savedArtists.find(item => String(item.artistId) === String(record.artistId)) || {artistId: record.artistId, artistName: record.artist}
    : savedArtists.find(item => normalizeArtistName(item.artistName) === normalizeArtistName(record.artist));
  if (!artist?.artistId) {
    button.disabled = true;
    try {
      const matches = await searchArtists(record.artist);
      artist = matches.find(item => normalizeArtistName(item.artistName) === normalizeArtistName(record.artist)) || matches[0];
    } catch {}
    button.disabled = false;
  }
  if (!artist?.artistId) return;
  const returnPage = activePage === 'artist' ? artistReturnPage : activePage;
  $('#album-dialog').close();
  openArtist(artist, returnPage);
}

function detailMarkup(record) {
  const info = scoreInfo(record);
  const tracks = [...(record.tracks || [])].sort((a, b) => a.number - b.number);
  const shelfRecordId = currentRecordId ?? record.id;
  const sharedView = currentSharedRelease && String(currentPreviewRecord?.id) === String(shelfRecordId);
  const isOnShelf = !sharedView && records.some(item => String(item.id) === String(shelfRecordId));
  const rateAttrs = isOnShelf ? '' : ' disabled';
  return `<div class="detail-head">${record.artwork ? `<img class="detail-art" crossorigin="anonymous" src="${escapeAttr(artwork(record.artwork, 320))}" alt="${escapeAttr(record.title)} cover">` : '<div class="detail-art album-fallback">A</div>'}
    <div class="detail-copy"><div class="detail-kicker">${escapeHTML(record.type || 'ALBUM / EP')} ${record.year ? `· ${escapeHTML(record.year)}` : ''}</div><h2>${escapeHTML(record.title)}</h2><p>${escapeHTML(record.artist)} · ${tracks.length} tracks</p><div class="detail-score"><strong>${formatAverage(info.average)}</strong><span>/ 10${info.count ? ` · ${info.count} of ${info.total} rated` : ' · no tracks rated yet'}</span></div><div class="community-rating" id="community-release-rating"></div></div></div>
    ${tracks.length ? `<div class="track-heading"><span>TRACKLIST</span><div class="track-heading-actions"><span>TYPE SCORE · 1–10</span><button class="track-reorder-toggle" type="button" data-track-reorder aria-pressed="${reorderMode}"${rateAttrs}>${reorderMode ? 'Done' : 'Reorder tracks'}</button></div></div><div class="track-list${reorderMode ? ' is-reordering' : ''}">${tracks.map((track, index) => { const playback = trackPlaybackLink(record, track); const externalTarget = '_self'; return `<div class="track-row" data-track-row-id="${escapeAttr(track.id)}"><div class="track-order-controls"><span class="track-drag-handle" draggable="${reorderMode && isOnShelf}" tabindex="${reorderMode && isOnShelf ? '0' : '-1'}" role="button" aria-roledescription="drag handle" aria-label="Drag ${escapeAttr(track.name)} to reorder">⠿</span></div><span class="track-num">${String(index + 1).padStart(2, '0')}${reorderMode ? `<small class="track-num-original" title="Original track number">${String(track.originalNumber ?? track.number).padStart(2, '0')}</small>` : ''}</span><span class="track-name" title="${escapeAttr(track.name)}">${escapeHTML(track.name)}</span><a class="track-play-link" href="${escapeAttr(playback.url)}" target="${externalTarget}" aria-label="Open ${escapeAttr(track.name)} in ${playback.service}" title="Open in ${playback.service}">▶</a><div class="rating-entry"><input class="rating-number" data-rating-input="${escapeAttr(track.id)}" type="number" min="1" max="10" step="1" inputmode="decimal" placeholder="1–10" value="${track.rating ?? ''}" aria-label="Score ${escapeAttr(track.name)} from 1 to 10, up to two decimal places; arrows change by 1"${rateAttrs}></div></div>`; }).join('')}</div>` : '<div class="no-tracks">No track list was returned for this record.</div>'}
    <div class="detail-actions"><span>${isOnShelf ? 'AVERAGE USES TRACKS YOU’VE RATED' : 'ADD TO SHELF TO RATE TRACKS'}</span><button class="remove-button${isOnShelf ? '' : ' add-record-button'}" data-shelf-toggle="${shelfRecordId}">${isOnShelf ? 'Remove from shelf' : 'Add to shelf'}</button></div>`;
}

function currentDetailRecord() {
  if (currentSharedRelease && String(currentPreviewRecord?.id) === String(currentRecordId)) return currentPreviewRecord;
  return records.find(item => String(item.id) === String(currentRecordId)) ||
    (String(currentPreviewRecord?.id) === String(currentRecordId) ? currentPreviewRecord : null);
}

function renderDetail(id) {
  const record = currentSharedRelease && String(currentPreviewRecord?.id) === String(id) ? currentPreviewRecord : records.find(item => String(item.id) === String(id)) ||
    (String(currentPreviewRecord?.id) === String(id) ? currentPreviewRecord : null);
  if (!record) return;
  currentRecordId = record.id;
  const edition = activeReleaseEdition(record);
  $('#dialog-content').innerHTML = detailMarkup({...record, ...edition, tracks: edition.tracks || []});
  $('#dialog-content').querySelectorAll('.track-drag-handle').forEach(handle => handle.removeAttribute('draggable'));
  const detailActions = $('.detail-actions', $('#dialog-content'));
  if (currentSharedRelease && String(currentPreviewRecord?.id) === String(id)) {
    detailActions.querySelector('span').textContent = 'SHARED RATINGS SNAPSHOT · READ ONLY';
    detailActions.querySelector('[data-shelf-toggle]')?.remove();
  }
  const shareButton = document.createElement('button');
  shareButton.type = 'button';
  shareButton.className = 'share-release-button';
  shareButton.dataset.shareRelease = '';
  shareButton.textContent = 'Share ratings';
  const shareControl = document.createElement('div');
  shareControl.className = 'detail-share-control';
  shareControl.append(shareButton);
  const shareStatus = document.createElement('p');
  shareStatus.className = 'share-release-status';
  shareStatus.id = 'share-release-status';
  shareStatus.setAttribute('aria-live', 'polite');
  shareControl.append(shareStatus);
  $('.detail-score', $('#dialog-content')).after(shareControl);
  const editions = releaseEditions(record);
  if (editions.length > 1) {
    const toggle = document.createElement('div');
    toggle.className = 'edition-toggle';
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', 'Release edition');
    const editionLabels = editions.map(editionButtonLabel);
    const editionLabelCounts = new Map();
    editionLabels.forEach(label => editionLabelCounts.set(label, (editionLabelCounts.get(label) || 0) + 1));
    toggle.innerHTML = editions.map((item, index) => {
      const rawLabel = editionLabels[index];
      const label = escapeHTML(editionLabelCounts.get(rawLabel) > 1 ? `${rawLabel} ${item.year || index + 1}` : rawLabel);
      const selected = String(item.id) === String(currentEditionId);
      return `<button type="button" class="edition-toggle-button" data-edition-id="${escapeAttr(item.id)}" aria-pressed="${selected}">${label}</button>`;
    }).join('');
    $('#dialog-content').prepend(toggle);
  } else if (!record.editionLookupDone && String(record.type).toUpperCase() !== 'SINGLE') {
    const status = document.createElement('div');
    status.className = 'edition-toggle-status';
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Checking for another edition…';
    $('#dialog-content').prepend(status);
  }
  const artistLine = $('.detail-copy p', $('#dialog-content'));
  const artistLink = document.createElement('button');
  artistLink.type = 'button';
  artistLink.className = 'detail-artist-link';
  artistLink.dataset.detailArtistId = record.artistId || '';
  artistLink.textContent = record.artist;
  artistLine.replaceChildren(artistLink, document.createTextNode(` · ${(record.tracks || []).length} tracks`));
  if (currentSharedRelease) {
    const byline = document.createElement('div');
    byline.className = 'shared-rating-byline';
    byline.textContent = currentSharedBy ? `Ratings shared by ${currentSharedBy === 'Guest' ? 'Guest' : '@' + currentSharedBy}` : 'Shared ratings snapshot';
    $('.detail-copy', $('#dialog-content')).append(byline);
  }
  void refreshCommunityRating($('#community-release-rating'), 'release', edition.id);
}

function openRecord(id, previewRecord = null) {
  reorderMode = false;
  currentSharedRelease = false;
  currentSharedBy = '';
  currentPreviewRecord = records.some(record => String(record.id) === String(id)) ? null : previewRecord;
  currentEditionId = String(id);
  renderDetail(id);
  $('#album-dialog').showModal();
  const record = currentDetailRecord();
  if (record) discoverRelatedEdition(record);
}

function releaseEditions(record) {
  return [record, ...(Array.isArray(record.relatedEditions) ? record.relatedEditions : [])];
}

function activeReleaseEdition(record) {
  return releaseEditions(record).find(edition => String(edition.id) === String(currentEditionId)) || record;
}

function trackMatchKey(track, record) {
  const title = normalizeArtistName(track?.name || '');
  const artist = normalizeArtistName(track?.artist || record?.artist || '');
  return title && artist ? `${artist}\u0000${title}` : '';
}

function uniqueTrackEntries(releaseList) {
  const seen = new Set();
  return releaseList.flatMap(record => (record.tracks || []).flatMap((track, index) => {
    const key = trackMatchKey(track, record) || `unmatched:${record.id}:${track.id ?? index}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{record, track, key}];
  }));
}

function ratedTrackScores(releaseList) {
  return uniqueTrackEntries(releaseList).map(({track}) => Number(track.rating))
    .filter(score => Number.isFinite(score) && score >= 1 && score <= 10);
}

function syncAllSongRatings() {
  const ratings = new Map();
  for (const record of records) {
    for (const edition of releaseEditions(record)) {
      for (const track of edition.tracks || []) {
        const key = trackMatchKey(track, record);
        if (key && track.rating != null && !ratings.has(key)) ratings.set(key, track.rating);
      }
    }
  }
  let changed = false;
  for (const record of records) {
    for (const edition of releaseEditions(record)) {
      for (const track of edition.tracks || []) {
        const key = trackMatchKey(track, record);
        if (key && ratings.has(key) && track.rating !== ratings.get(key)) {
          track.rating = ratings.get(key);
          changed = true;
        }
      }
    }
  }
  return changed;
}

function syncEditionRatings(record) {
  const ratings = new Map();
  for (const edition of releaseEditions(record)) {
    for (const track of edition.tracks || []) {
      const key = trackMatchKey(track, record);
      if (key && track.rating != null && !ratings.has(key)) ratings.set(key, track.rating);
    }
  }
  for (const edition of releaseEditions(record)) {
    for (const track of edition.tracks || []) {
      const key = trackMatchKey(track, record);
      if (key && ratings.has(key)) track.rating = ratings.get(key);
    }
  }
}

async function discoverRelatedEdition(record) {
  const recordId = String(record.id);
  if (String(record.type).toUpperCase() === 'SINGLE' || record.editionLookupComplete) return;
  const requestId = ++editionLookupRequestId;
  try {
    const baseTitle = normalizeEditionTitle(record.title);
    if (!baseTitle) return;
    const provider = 'itunes';
    const results = await searchAlbums(`${record.title} ${record.artist}`, 50, provider);
    if (requestId !== editionLookupRequestId || String(currentRecordId) !== recordId) return;
    const baseSearchTitle = editionSearchTitle(record.title);
    const hasDistinctBaseTitle = normalizeArtistName(baseSearchTitle) !== normalizeArtistName(record.title);
    const baseResults = baseSearchTitle && hasDistinctBaseTitle ? await searchAlbums(`${baseSearchTitle} ${record.artist}`, 50, provider) : [];
    if (requestId !== editionLookupRequestId || String(currentRecordId) !== recordId) return;
    const allResults = [...new Map([...results, ...baseResults].map(item => [String(item.collectionId), item])).values()];
    const candidates = allResults.filter(item => {
      const type = releaseType(item);
      return String(item.collectionId) !== String(record.id) &&
        normalizeEditionTitle(item.collectionName) === baseTitle &&
        normalizeArtistName(item.artistName) === normalizeArtistName(record.artist) &&
        type !== 'SINGLE' && (record.type === 'EP' ? type === 'EP' : type === 'ALBUM');
    });
    record.relatedEditions ||= [];
    const knownIds = new Set([String(record.id), ...record.relatedEditions.map(edition => String(edition.id))]);
    for (const candidate of candidates) {
      if (knownIds.has(String(candidate.collectionId))) continue;
      const tracks = await lookupTracks(candidate.collectionId, provider);
      if (requestId !== editionLookupRequestId || String(currentRecordId) !== recordId) return;
      record.relatedEditions.push({
        id: candidate.collectionId,
        title: candidate.collectionName,
        artist: candidate.artistName,
        artistId: candidate.artistId || candidate.collectionArtistId || record.artistId || null,
        catalogProvider: provider,
        artwork: artwork(candidate.artworkUrl100, 600),
        year: candidate.releaseDate?.slice(0, 4) || '',
        type: releaseType(candidate),
        tracks
      });
      knownIds.add(String(candidate.collectionId));
    }
    record.editionLookupDone = true;
    record.editionLookupComplete = true;
    syncEditionRatings(record);
    if (records.some(item => String(item.id) === String(record.id))) saveRecords();
    else renderDetail(record.id);
  } catch {
    // Keep lookup retryable when the catalog is temporarily unavailable.
  }
}

function saveTrackOrder(trackIds) {
  const record = records.find(item => String(item.id) === String(currentRecordId));
  if (!record) return;
  const edition = activeReleaseEdition(record);
  const tracksById = new Map((edition.tracks || []).map(track => [String(track.id), track]));
  const orderedTracks = trackIds.map(id => tracksById.get(String(id))).filter(Boolean);
  if (orderedTracks.length !== tracksById.size) return;
  edition.tracks = orderedTracks.map((track, order) => ({...track, originalNumber: track.originalNumber ?? track.number, number: order + 1}));
  reorderMode = true;
  saveRecords();
}

function setRating(trackId, rating) {
  const record = records.find(item => String(item.id) === String(currentRecordId));
  if (!record) return;
  const edition = activeReleaseEdition(record);
  const track = (edition.tracks || []).find(item => String(item.id) === String(trackId));
  if (!track) return;
  writeSavedTrackRating({recordId: String(record.id), trackId: String(track.id)}, rating == null ? null : Number(rating));
  saveRecords();
}

function toggleRecordShelf(id) {
  const record = records.find(item => String(item.id) === String(id));
  if (record) {
    records = records.filter(item => String(item.id) !== String(id));
    currentPreviewRecord = record;
  } else if (String(currentPreviewRecord?.id) === String(id)) {
    records.unshift(currentPreviewRecord);
    currentPreviewRecord = null;
  } else return;
  saveRecords();
}

$('#search-form').addEventListener('submit', onSearch);
$('#search-form').addEventListener('click', event => {
  if (event.target.closest('button, select, #search-suggestions')) return;
  $('#search-input').focus();
  revealSearchSuggestions();
});
document.addEventListener('change', event => {
  if (event.target.matches('.search-sort-select')) setSearchSort(event.target.value);
  if (event.target.matches('#discover-type-filter')) {
    if (discoverHasSearched) renderSearchResults($('#search-input').value.trim());
    else if (popularLoaded) renderPopularDiscover();
  }
});
$('#search-input').addEventListener('input', scheduleSearch);
$('#search-input').addEventListener('focus', revealSearchSuggestions);
$('#search-input').addEventListener('keydown', event => {
  if ($('#search-suggestions').hidden) return;
  if (event.key === 'ArrowDown' && liveSuggestions.length) {
    event.preventDefault();
    setActiveSuggestion(activeSuggestionIndex + 1);
  } else if (event.key === 'ArrowUp' && liveSuggestions.length) {
    event.preventDefault();
    setActiveSuggestion(activeSuggestionIndex < 0 ? visibleSuggestions().length - 1 : activeSuggestionIndex - 1);
  } else if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
    event.preventDefault();
    openSearchSuggestion(visibleSuggestions()[activeSuggestionIndex]);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    hideSearchSuggestions();
  }
});
$('#search-suggestions').addEventListener('click', event => {
  const option = event.target.closest('[data-suggestion-index]');
  if (!option) return;
  openSearchSuggestion(visibleSuggestions()[Number(option.dataset.suggestionIndex)]);
});
document.addEventListener('pointerdown', event => {
  if (!$('#search-suggestions').hidden && !$('#search-form').contains(event.target)) hideSearchSuggestions();
});
$('#discover-page').addEventListener('click', event => {
  const addButton = event.target.closest('.discover-results [data-add]');
  if (addButton) { addAlbum(addButton.dataset.add, addButton); return; }
  const artistSaveButton = event.target.closest('.discover-results [data-save-artist-id]');
  if (artistSaveButton) {
    if (!artistSaveButton.disabled) {
      const artist = searchArtistMatches.find(item => String(item.artistId) === artistSaveButton.dataset.saveArtistId);
      if (artist) toggleSavedArtist(artist);
    }
    return;
  }
  const artistButton = event.target.closest('.discover-results [data-artist-id]');
  if (artistButton) { openArtist(artistButton.dataset.artistId); return; }
  const releaseButton = event.target.closest('.discover-results [data-open-catalog]');
  if (releaseButton) {
    let album = searchMatches.find(item => String(item.collectionId) === releaseButton.dataset.openCatalog);
    if (!album) {
      const song = searchSongMatches.find(item => String(item.collectionId) === releaseButton.dataset.openCatalog);
      if (song) {
        album = songCollection(song);
        searchMatches.unshift(album);
      }
    }
    if (album) openSearchSuggestion({kind: 'album', item: album});
  }
});
$('#recently-rated-viewport').addEventListener('click', event => {
  if (recentlyRatedIgnoreClick) { recentlyRatedIgnoreClick = false; return; }
  const button = event.target.closest('[data-open-recent-release]');
  const release = recentlyRatedItems[Number(button?.dataset.openRecentRelease)];
  if (release) void openRecentlyRatedDetail(release);
});
$('#recently-rated-viewport').addEventListener('scroll', normalizeRecentlyRatedScroll, {passive: true});
$('#recently-rated-viewport').addEventListener('wheel', event => {
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    event.preventDefault();
    event.currentTarget.scrollLeft += event.deltaY;
    normalizeRecentlyRatedScroll();
  }
}, {passive: false});
$('#recently-rated-viewport').addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  recentlyRatedManualScroll = true;
  recentlyRatedDrag = {startX: event.clientX, lastX: event.clientX, moved: false};
});
window.addEventListener('pointermove', event => {
  if (!recentlyRatedDrag) return;
  const distanceFromStart = event.clientX - recentlyRatedDrag.startX;
  const dx = event.clientX - recentlyRatedDrag.lastX;
  if (!recentlyRatedDrag.moved && Math.abs(distanceFromStart) < 10) return;
  recentlyRatedDrag.moved = true;
  recentlyRatedDrag.lastX = event.clientX;
  recentlyRatedIgnoreClick = true;
  $('#recently-rated-viewport').scrollLeft -= dx;
  normalizeRecentlyRatedScroll();
  event.preventDefault();
});
window.addEventListener('pointerup', () => {
  recentlyRatedDrag = null;
  recentlyRatedManualScroll = false;
  window.setTimeout(() => { recentlyRatedIgnoreClick = false; }, 0);
});
window.addEventListener('pointercancel', () => {
  recentlyRatedDrag = null;
  recentlyRatedManualScroll = false;
  recentlyRatedIgnoreClick = false;
});
window.addEventListener('blur', () => {
  recentlyRatedDrag = null;
  recentlyRatedManualScroll = false;
  recentlyRatedIgnoreClick = false;
});
window.addEventListener('pageshow', restartRecentlyRatedAnimation);
window.addEventListener('focus', restartRecentlyRatedAnimation);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  recentlyRatedDrag = null;
  recentlyRatedManualScroll = false;
  recentlyRatedIgnoreClick = false;
  normalizeRecentlyRatedScroll();
  restartRecentlyRatedAnimation();
});
$('#recently-rated-dialog-close').addEventListener('click', () => $('#recently-rated-dialog').close());
$('#recently-rated-dialog-done').addEventListener('click', () => $('#recently-rated-dialog').close());
$('#recently-rated-dialog').addEventListener('click', event => {
  if (event.target === $('#recently-rated-dialog')) $('#recently-rated-dialog').close();
});
$('#artist-back').addEventListener('click', () => setPage(artistReturnPage));
$('#artist-save-button').addEventListener('click', () => {
  if (currentArtist) toggleSavedArtist(currentArtist);
});
$('#artist-discography').addEventListener('click', event => {
  const button = event.target.closest('[data-add]');
  if (button) { addAlbum(button.dataset.add, button); return; }
  const openButton = event.target.closest('[data-open-catalog]');
  if (openButton) {
    const album = searchMatches.find(item => String(item.collectionId) === openButton.dataset.openCatalog);
    if (album) openSearchSuggestion({kind: 'album', item: album});
  }
});
document.addEventListener('click', event => {
  if (!coverAccentPickerActive) return;
  const image = event.target.closest('img.album-art, img.result-art, img.detail-art');
  if (!image) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  selectCoverAccent(image);
}, true);
$('#shelf-rows').addEventListener('click', event => {
  if (suppressShelfClick) { event.preventDefault(); event.stopPropagation(); return; }
  const coverAccentButton = event.target.closest('[data-use-cover-accent]');
  if (coverAccentButton) {
    event.preventDefault();
    event.stopPropagation();
    const image = coverAccentButton.closest('.album-art-wrap')?.querySelector('.album-art');
    selectCoverAccent(image, coverAccentButton);
    return;
  }
  const editFilter = event.target.closest('[data-edit-shelf-filter]');
  if (editFilter) { openShelfRowFilter(editFilter.dataset.editShelfFilter); return; }
  const removeRow = event.target.closest('[data-remove-shelf-row]');
  if (removeRow) { removeShelfRow(removeRow.dataset.removeShelfRow); return; }
  const song = event.target.closest('[data-open-song-record]');
  if (song) { openRecord(song.dataset.openSongRecord); return; }
  const record = event.target.closest('[data-open]');
  if (record) { openRecord(record.dataset.open); return; }
  const savedArtist = event.target.closest('[data-saved-artist-id]');
  if (savedArtist) {
    const artist = savedArtists.find(item => String(item.artistId) === savedArtist.dataset.savedArtistId);
    if (artist) openArtist(artist);
  }
});
document.addEventListener('pointerover', event => {
  const image = event.target.closest('img.album-art, img.result-art, img.detail-art, img.recent-release-art');
  if (!image || image.contains(event.relatedTarget)) return;
  void previewCoverAccent(image);
});
$('#shelf-row-filter-close').addEventListener('click', () => $('#shelf-row-filter-dialog').close());
$('#shelf-row-filter-clear').addEventListener('click', () => {
  $('#shelf-row-filter-dialog').querySelectorAll('input[type="checkbox"]').forEach(input => { input.checked = false; });
  $('#shelf-row-filter-dialog').querySelectorAll('.shelf-filter-picker').forEach(updateShelfFilterPicker);
});
$('#shelf-row-filter-dialog').addEventListener('click', event => {
  const toggle = event.target.closest('[data-shelf-filter-picker-toggle]');
  if (toggle) {
    const picker = toggle.closest('.shelf-filter-picker');
    const menu = picker.querySelector('[data-shelf-filter-picker-menu]');
    const shouldOpen = menu.hidden;
    closeShelfFilterPickers(picker);
    menu.hidden = !shouldOpen;
    toggle.setAttribute('aria-expanded', String(shouldOpen));
    picker.classList.toggle('is-open', shouldOpen);
    if (shouldOpen) picker.querySelector('[data-shelf-filter-search]').focus();
    return;
  }
  if (event.target === $('#shelf-row-filter-dialog')) $('#shelf-row-filter-dialog').close();
});
$('#shelf-row-filter-dialog').addEventListener('input', event => {
  const search = event.target.closest('[data-shelf-filter-search]');
  if (!search) return;
  const query = search.value.trim().toLocaleLowerCase();
  search.closest('.shelf-filter-picker-menu').querySelectorAll('.shelf-filter-option').forEach(option => {
    option.hidden = !option.textContent.toLocaleLowerCase().includes(query);
  });
});
$('#shelf-row-filter-dialog').addEventListener('change', event => {
  if (!event.target.matches('.shelf-filter-option input')) return;
  updateShelfFilterPicker(event.target.closest('.shelf-filter-picker'));
});
$('#shelf-row-filter-form').addEventListener('submit', event => {
  event.preventDefault();
  const row = shelfRows.find(item => item.id === activeShelfFilterRowId);
  if (!row) { $('#shelf-row-filter-dialog').close(); return; }
  row.filters = row.type === 'custom'
    ? {artistKeys: [], releaseIds: [], trackIds: [], itemRefs: [...$('#shelf-row-filter-dialog').querySelectorAll('[name="shelf-filter-custom-item"]:checked')].map(input => input.value)}
    : {
      artistKeys: [...$('#shelf-filter-artists').querySelectorAll('input:checked')].map(input => input.value),
      releaseIds: [...$('#shelf-filter-releases').querySelectorAll('input:checked')].map(input => input.value),
      releaseTypes: row.type === 'all' ? [...$('#shelf-filter-types').querySelectorAll('input:checked')].map(input => input.value) : [],
      trackIds: [...$('#shelf-filter-songs').querySelectorAll('input:checked')].map(input => input.value),
      itemRefs: []
    };
  saveShelfRows();
  $('#shelf-row-filter-dialog').close();
  renderLibrary();
});
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('.shelf-filter-picker')) closeShelfFilterPickers();
});
$('#shelf-rows').addEventListener('input', event => {
  const titleInput = event.target.closest('[data-shelf-row-title]');
  if (titleInput) titleInput.size = Math.min(Math.max(titleInput.value.length, 7), 28);
});
$('#shelf-rows').addEventListener('change', event => {
  const titleInput = event.target.closest('[data-shelf-row-title]');
  if (titleInput) {
    const section = titleInput.closest('[data-shelf-row]');
    const row = shelfRows.find(item => item.id === section.dataset.shelfRow);
    if (!row) return;
    row.title = titleInput.value.trim().slice(0, 60) || SHELF_ROW_TYPES[row.type].title;
    saveShelfRows();
    renderLibrary();
    return;
  }
  const select = event.target.closest('[data-shelf-row-sort]');
  if (!select) return;
  const row = shelfRows.find(item => item.id === select.closest('[data-shelf-row]').dataset.shelfRow);
  if (!row) return;
  if (select.value === 'custom' && row.sortBy !== 'custom') row.customOrder = visibleShelfItemIds(select.closest('[data-shelf-row]'));
  row.sortBy = select.value;
  saveShelfRows();
  renderLibrary();
});
$('#shelf-rows').addEventListener('keydown', event => {
  if (event.target.matches('[data-shelf-row-title]') && event.key === 'Enter') {
    event.preventDefault();
    event.target.blur();
    return;
  }
  const handle = event.target.closest('.shelf-row-drag-handle');
  if (handle && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault();
    const section = handle.closest('[data-shelf-row]');
    const index = shelfRows.findIndex(row => row.id === section.dataset.shelfRow);
    const nextIndex = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (nextIndex >= 0 && nextIndex < shelfRows.length) {
      const [row] = shelfRows.splice(index, 1);
      shelfRows.splice(nextIndex, 0, row);
      saveShelfRows();
      renderLibrary();
      $(`[data-shelf-row="${CSS.escape(row.id)}"] .shelf-row-drag-handle`).focus();
    }
    return;
  }
  const customItem = event.target.closest('[data-shelf-item-id]');
  const customSection = customItem?.closest('[data-shelf-row]');
  const customRow = customSection && shelfRows.find(row => row.id === customSection.dataset.shelfRow);
  const customSortKeys = customRow?.type === 'songs' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
  if (customItem && customRow?.sortBy === 'custom' && customSortKeys.includes(event.key)) {
    event.preventDefault();
    const visibleOrder = visibleShelfItemIds(customSection);
    const index = visibleOrder.indexOf(customItem.dataset.shelfItemId);
    const nextIndex = index + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
    if (index >= 0 && nextIndex >= 0 && nextIndex < visibleOrder.length) {
      [visibleOrder[index], visibleOrder[nextIndex]] = [visibleOrder[nextIndex], visibleOrder[index]];
      customRow.customOrder = mergeVisibleShelfOrder(customRow, visibleOrder);
      saveShelfRows();
      renderLibrary();
      $(`[data-shelf-row="${CSS.escape(customRow.id)}"] [data-shelf-item-id="${CSS.escape(customItem.dataset.shelfItemId)}"]`).focus();
    }
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open], [data-open-song-record]')) {
    event.preventDefault(); openRecord(event.target.dataset.open || event.target.dataset.openSongRecord);
  }
});
$('#shelf-rows').addEventListener('pointerdown', event => {
  if (event.button !== 0 || shelfPointerDrag) return;
  const handle = event.target.closest('.shelf-row-drag-handle');
  const item = event.target.closest('[data-shelf-item-id]');
  const section = (handle || item)?.closest('[data-shelf-row]');
  if (!section) return;
  const row = shelfRows.find(entry => entry.id === section.dataset.shelfRow);
  const kind = handle ? 'row' : 'item';
  if (kind === 'item' && row?.sortBy !== 'custom') return;
  const element = kind === 'row' ? section : item;
  shelfPointerDrag = {kind, rowId: row.id, section, element, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dragging: false};
  if (kind === 'row') event.preventDefault();
});
document.addEventListener('pointermove', event => {
  const drag = shelfPointerDrag;
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (!drag.dragging) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.dragging = true;
    drag.element.classList.add('is-dragging');
    drag.element.style.pointerEvents = 'none';
    document.body.classList.add('is-shelf-dragging');
  }
  event.preventDefault();
  const target = document.elementFromPoint(event.clientX, event.clientY);
  if (drag.kind === 'row') {
    const targetSection = target?.closest('[data-shelf-row]');
    if (!targetSection || targetSection === drag.element) return;
    const bounds = targetSection.getBoundingClientRect();
    targetSection.parentElement.insertBefore(drag.element, event.clientY > bounds.top + bounds.height / 2 ? targetSection.nextElementSibling : targetSection);
  } else {
    const targetItem = target?.closest('[data-shelf-item-id]');
    if (!targetItem) {
      const cards = drag.section.querySelector('.shelf-row-cards');
      const row = shelfRows.find(entry => entry.id === drag.rowId);
      const songList = row?.type === 'songs' && target?.closest('.shelf-song-release')?.querySelector('.shelf-song-track-list');
      if (songList) {
        const targetTracks = [...songList.querySelectorAll('[data-shelf-item-id]')];
        const before = targetTracks.find(item => event.clientY < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2);
        songList.insertBefore(drag.element, before || null);
        return;
      }
      const firstItem = cards?.querySelector('[data-shelf-item-id]:first-child');
      const lastItem = cards?.querySelector('[data-shelf-item-id]:last-child');
      if (cards && firstItem && lastItem && cards.contains(target)) {
        if (event.clientX < firstItem.getBoundingClientRect().left) cards.prepend(drag.element);
        else if (event.clientX > lastItem.getBoundingClientRect().right) cards.append(drag.element);
      }
      return;
    }
    if (targetItem === drag.element || !drag.section.contains(targetItem)) return;
    const bounds = targetItem.getBoundingClientRect();
    const row = shelfRows.find(entry => entry.id === drag.rowId);
    const afterTarget = row?.type === 'songs'
      ? event.clientY > bounds.top + bounds.height / 2
      : event.clientX > bounds.left + bounds.width / 2;
    targetItem.parentElement.insertBefore(drag.element, afterTarget ? targetItem.nextElementSibling : targetItem);
  }
}, {passive: false});
document.addEventListener('pointerup', event => {
  if (shelfPointerDrag?.pointerId === event.pointerId) finishShelfPointerDrag();
});
document.addEventListener('pointercancel', event => {
  if (shelfPointerDrag?.pointerId === event.pointerId) finishShelfPointerDrag(true);
});
$('#dialog-content').addEventListener('click', event => {
  const editionButton = event.target.closest('[data-edition-id]');
  if (editionButton) {
    currentEditionId = editionButton.dataset.editionId;
    renderDetail(currentRecordId);
    return;
  }
  const artistLink = event.target.closest('[data-detail-artist-id]');
  if (artistLink) { openDetailArtist(artistLink); return; }
  const shareButton = event.target.closest('[data-share-release]');
  if (shareButton) { void copyReleaseShareLink(); return; }
  const reorderToggle = event.target.closest('[data-track-reorder]');
  if (reorderToggle) {
    reorderMode = !reorderMode;
    renderDetail(currentRecordId);
    return;
  }
  const shelfToggle = event.target.closest('[data-shelf-toggle]');
  if (shelfToggle) toggleRecordShelf(shelfToggle.dataset.shelfToggle);
});
$('#dialog-content').addEventListener('pointerdown', event => {
  const handle = event.target.closest('.track-drag-handle');
  const list = handle?.closest('.track-list.is-reordering');
  const row = handle?.closest('[data-track-row-id]');
  if (!handle || handle.tabIndex < 0 || !list || !row) return;
  event.preventDefault();
  trackPointerDrag = {pointerId: event.pointerId, handle, list, row, startX: event.clientX, startY: event.clientY, active: false};
});
document.addEventListener('pointermove', event => {
  if (!trackPointerDrag || trackPointerDrag.pointerId !== event.pointerId) return;
  const drag = trackPointerDrag;
  if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
  event.preventDefault();
  drag.active = true;
  drag.row.classList.add('is-dragging');
  const targetRow = document.elementFromPoint(event.clientX, event.clientY)?.closest('.track-list.is-reordering [data-track-row-id]');
  if (!targetRow || targetRow === drag.row || targetRow.parentElement !== drag.list) return;
  const bounds = targetRow.getBoundingClientRect();
  drag.list.insertBefore(drag.row, event.clientY > bounds.top + bounds.height / 2 ? targetRow.nextElementSibling : targetRow);
}, {passive: false});
function finishTrackPointerDrag(event, cancelled = false) {
  if (!trackPointerDrag || trackPointerDrag.pointerId !== event.pointerId) return;
  const drag = trackPointerDrag;
  trackPointerDrag = null;
  drag.row.classList.remove('is-dragging');
  if (cancelled) {
    if (drag.active && currentRecordId) renderDetail(currentRecordId);
    return;
  }
  if (!drag.active) return;
  saveTrackOrder([...drag.list.querySelectorAll('[data-track-row-id]')].map(row => row.dataset.trackRowId));
}
document.addEventListener('pointerup', event => finishTrackPointerDrag(event));
document.addEventListener('pointercancel', event => finishTrackPointerDrag(event, true));
$('#dialog-content').addEventListener('change', event => {
  const input = event.target.closest('[data-rating-input]');
  if (!input) return;
  const value = input.value.trim();
  if (!value) { setRating(input.dataset.ratingInput, null); return; }
  const score = Number(value);
  const decimalPlaces = value.split('.')[1]?.length || 0;
  if (decimalPlaces > 2 || !Number.isFinite(score) || score < 1 || score > 10) {
    input.setCustomValidity('Enter a score from 1 to 10 with no more than two decimal places.');
    input.reportValidity();
    input.setCustomValidity('');
    input.value = input.defaultValue;
    return;
  }
  setRating(input.dataset.ratingInput, Math.round(score * 100) / 100);
});
$('#dialog-close').addEventListener('click', () => $('#album-dialog').close());
$('#album-dialog').addEventListener('click', event => {
  if (event.target === $('#album-dialog')) $('#album-dialog').close();
});
$('#album-dialog').addEventListener('close', () => { currentRecordId = null; currentPreviewRecord = null; currentSharedRelease = false; currentSharedBy = ''; currentEditionId = null; editionLookupRequestId++; reorderMode = false; });
$('#settings-sign-in-button').addEventListener('click', () => {
  setSettingsOpen(false);
  authMode = 'signin';
  authMessage('');
  updateAuthUI();
  $('#auth-dialog').showModal();
});
$('#sign-in-button').addEventListener('click', () => {
  authMode = 'signin';
  authMessage('');
  updateAuthUI();
  $('#auth-dialog').showModal();
});
$('#welcome-signin').addEventListener('click', () => {
  authMode = 'signin';
  authMessage('');
  updateAuthUI();
  $('#auth-dialog').showModal();
});
$('#welcome-signup').addEventListener('click', () => {
  authMode = 'signup';
  authMessage('');
  updateAuthUI();
  $('#auth-dialog').showModal();
});
$('#welcome-guest').addEventListener('click', () => {
  guestModeSelected = true;
  updateEntryScreen(false);
});
$('#send-confirmation-button').addEventListener('click', sendPendingConfirmation);
$('#retry-cloud-shelf').addEventListener('click', async () => {
  if (!currentUser) return;
  const button = $('#retry-cloud-shelf');
  button.disabled = true;
  button.textContent = 'Retrying…';
  await loadAccountShelf(currentUser, true);
  button.disabled = false;
  button.textContent = 'Retry';
});
$('#auth-close').addEventListener('click', () => $('#auth-dialog').close());
$('#auth-dialog').addEventListener('click', event => {
  if (event.target === $('#auth-dialog')) $('#auth-dialog').close();
});
$('#auth-form').addEventListener('submit', submitAuth);
$('#username-form').addEventListener('submit', saveUsername);
$('#playback-provider').addEventListener('change', savePlaybackProvider);
$('#password-reset-button').addEventListener('click', sendPasswordReset);
$('#resend-confirmation-link-button').addEventListener('click', resendConfirmationFromSignIn);
$('#recovery-form').addEventListener('submit', submitPasswordRecovery);
$('#password-change-form').addEventListener('submit', changePassword);
$('#delete-account-button').addEventListener('click', openDeleteAccountConfirmation);
$('#delete-account-cancel').addEventListener('click', cancelDeleteAccountConfirmation);
$('#delete-account-confirmation-input').addEventListener('input', event => {
  $('#delete-account-confirm').disabled = event.target.value.trim() !== DELETE_ACCOUNT_CONFIRMATION;
});
$('#delete-account-confirm').addEventListener('click', deleteAccount);
bindPasswordToggle('auth-password', 'password-toggle', 'password');
bindPasswordToggle('current-password', 'current-password-toggle', 'current password');
bindPasswordToggle('new-password', 'new-password-toggle', 'new password');
bindPasswordToggle('confirm-new-password', 'confirm-new-password-toggle', 'confirmed password');
bindPasswordToggle('recovery-new-password', 'recovery-new-password-toggle', 'new password');
bindPasswordToggle('recovery-confirm-password', 'recovery-confirm-password-toggle', 'confirmed password');
$('#auth-dialog').addEventListener('close', () => {
  resetPasswordVisibility();
  $('#recovery-form').reset();
  $('#password-change-form').reset();
  cancelDeleteAccountConfirmation();
  accountMessage('#password-change-message', '');
  accountMessage('#delete-account-message', '');
  accountMessage('#recovery-message', '');
});
$('#auth-switch').addEventListener('click', () => {
  resetPasswordVisibility();
  authMode = authMode === 'signin' ? 'signup' : 'signin';
  authMessage('');
  updateAuthUI();
});
$('#auth-signout').addEventListener('click', async () => {
  if (!supabaseClient) return;
  const button = $('#auth-signout');
  button.disabled = true;
  const {error} = await supabaseClient.auth.signOut();
  button.disabled = false;
  if (error) {
    setAccountSyncStatus(`Could not sign out: ${error.message}`);
  } else {
    if ($('#auth-dialog').open) $('#auth-dialog').close();
  }
});
$('#filter-select').addEventListener('change', event => {
  activeFilter = event.target.value;
  renderLibrary();
});
$('#stats-entity-search').addEventListener('change', event => {
  const {options} = statsOptionsMarkup();
  const selected = options.find(option => option.value === event.target.value);
  if (!selected) return;
  statsSelection = selected.value;
  renderStats();
});
$('#stats-compare-search').addEventListener('change', event => {
  const {options} = statsOptionsMarkup();
  const selected = options.find(option => option.value === event.target.value);
  if (!selected || selected.value === statsSelection || statsComparisons.includes(selected.value) || statsComparisons.length >= STATS_MAX_COMPARISONS) {
    event.target.value = '';
    syncSearchSelect(event.target);
    return;
  }
  statsComparisons.push(selected.value);
  renderStats();
});
$('#stats-comparisons').addEventListener('click', event => {
  const button = event.target.closest('[data-remove-stats-comparison]');
  if (!button) return;
  statsComparisons = statsComparisons.filter(value => value !== button.dataset.removeStatsComparison);
  renderStats();
});
$('#stats-chart-type').addEventListener('change', event => {
  statsChartType = ['bar', 'line', 'donut'].includes(event.target.value) ? event.target.value : 'bar';
  renderStats();
});
$('#add-shelf-row-toggle').addEventListener('click', () => {
  const menu = $('#add-shelf-row-menu');
  menu.hidden = !menu.hidden;
  $('#add-shelf-row-toggle').setAttribute('aria-expanded', String(!menu.hidden));
});
$('#add-shelf-row-menu').addEventListener('click', event => {
  const option = event.target.closest('[data-add-shelf-row]');
  if (option) addShelfRow(option.dataset.addShelfRow);
});
document.addEventListener('pointerdown', event => {
  const menu = $('#add-shelf-row-menu');
  if (!menu.hidden && !$('.shelf-row-manager').contains(event.target)) {
    menu.hidden = true;
    $('#add-shelf-row-toggle').setAttribute('aria-expanded', 'false');
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('#add-shelf-row-menu').hidden) {
    $('#add-shelf-row-menu').hidden = true;
    $('#add-shelf-row-toggle').setAttribute('aria-expanded', 'false');
    $('#add-shelf-row-toggle').focus();
  }
});
$('#settings-toggle').addEventListener('click', () => {
  setSettingsOpen(!$('#settings-panel').open);
});
$('#settings-close').addEventListener('click', () => setSettingsOpen(false, true));
$('#settings-panel').addEventListener('click', event => {
  if (event.target === $('#settings-panel')) {
    setSettingsOpen(false, true);
    return;
  }
  const settingsTab = event.target.closest('[data-settings-tab]');
  if (settingsTab) {
    setSettingsPage(settingsTab.dataset.settingsTab);
    return;
  }
  const modeButton = event.target.closest('[data-theme-mode]');
  if (modeButton) applyTheme(modeButton.dataset.themeMode);
  const artistRatingButton = event.target.closest('[data-artist-rating-mode]');
  if (artistRatingButton) applyArtistRatingMode(artistRatingButton.dataset.artistRatingMode);
});
$('#accent-color-hex').addEventListener('input', event => {
  if (/^#[\da-f]{6}$/i.test(event.target.value)) applyAccentColor(event.target.value);
});
$('#accent-color-hex').addEventListener('change', event => {
  if (!/^#[\da-f]{6}$/i.test(event.target.value)) event.target.value = accentColor.toUpperCase();
});
function chooseAccentFromWheel(event) {
  const wheel = $('#accent-wheel');
  const rect = wheel.getBoundingClientRect();
  const dx = event.clientX - rect.left - rect.width / 2;
  const dy = event.clientY - rect.top - rect.height / 2;
  const radius = Math.min(rect.width, rect.height) / 2;
  const distance = Math.min(1, Math.hypot(dx, dy) / radius);
  const hue = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  const lightness = Number($('#accent-lightness').value) / 100;
  applyAccentColor(accentHslToHex(hue, distance, lightness));
}
$('#accent-wheel').addEventListener('pointerdown', event => {
  event.preventDefault();
  $('#accent-wheel').setPointerCapture(event.pointerId);
  chooseAccentFromWheel(event);
});
$('#accent-wheel').addEventListener('pointermove', event => {
  if ($('#accent-wheel').hasPointerCapture(event.pointerId)) chooseAccentFromWheel(event);
});
$('#accent-wheel').addEventListener('keydown', event => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const {hue, saturation, lightness} = accentHexToHsl(accentColor);
  const nextHue = (hue + (event.key === 'ArrowRight' ? 2 : event.key === 'ArrowLeft' ? -2 : 0) + 360) % 360;
  const nextSaturation = Math.min(1, Math.max(0, saturation + (event.key === 'ArrowUp' ? .02 : event.key === 'ArrowDown' ? -.02 : 0)));
  applyAccentColor(accentHslToHex(nextHue, nextSaturation, lightness));
});
$('#accent-lightness').addEventListener('input', event => {
  const {hue, saturation} = accentHexToHsl(accentColor);
  applyAccentColor(accentHslToHex(hue, saturation, Number(event.target.value) / 100));
});
document.querySelector('.accent-palette').addEventListener('click', event => {
  const coverPicker = event.target.closest('#cover-accent-picker');
  if (coverPicker) {
    coverAccentPickerActive = !coverAccentPickerActive;
    updateCoverAccentPickerSwatch();
    return;
  }
  const swatch = event.target.closest('[data-accent-swatch]');
  if (swatch) applyAccentColor(swatch.dataset.accentSwatch);
});
$('#recent-accent-swatches').addEventListener('click', event => {
  const swatch = event.target.closest('[data-recent-accent-color]');
  if (swatch) applyAccentColor(swatch.dataset.recentAccentColor);
});
$('#accent-color-reset').addEventListener('click', () => applyAccentColor(DEFAULT_ACCENT_COLOR));
$('#cover-accent-clear').addEventListener('click', clearCoverAccent);
$('#dynamic-cover-accent').addEventListener('click', () => applyDynamicCoverAccent(!dynamicCoverAccent));
$('#border-thickness').addEventListener('input', event => applyBorderThickness(event.target.value));
$('#font-size').addEventListener('input', event => applyFontSize(event.target.value));
$('#reduce-motion').addEventListener('change', event => applyReduceMotion(event.target.checked));
$('#compact-shelf').addEventListener('change', event => applyCompactShelf(event.target.checked));
$('#show-username-in-shares').addEventListener('change', event => {
  showUsernameInSharedRatings = event.target.checked;
  applyUsernamePrivacy();
});
$('#show-username-in-recent').addEventListener('change', event => {
  void saveRecentPrivacySetting('show_username_in_recently_rated', event.target.checked);
});
$('#show-track-ratings-in-recent').addEventListener('change', event => {
  void saveRecentPrivacySetting('show_track_ratings_in_recently_rated', event.target.checked);
});
$('#show-releases-in-recent').addEventListener('change', event => {
  void saveRecentPrivacySetting('show_rated_releases_in_recently_rated', event.target.checked);
});
window.addEventListener('resize', updateRecentlyRatedScroll, {passive: true});
document.addEventListener('pointerdown', event => {
  if ($('#settings-panel').open && !$('.settings-wrap').contains(event.target)) setSettingsOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#settings-panel').open) {
    event.preventDefault();
    setSettingsOpen(false, true);
  }
});
$('#settings-panel').addEventListener('close', () => {
  $('#settings-toggle').setAttribute('aria-expanded', 'false');
  resetPasswordVisibility();
  $('#password-change-form').reset();
  cancelDeleteAccountConfirmation();
  accountMessage('#password-change-message', '');
  accountMessage('#delete-account-message', '');
});
document.querySelector('.page-nav').addEventListener('click', event => {
  const button = event.target.closest('[data-page]');
  if (!button) return;
  setPage(button.dataset.page);
});
$('#song-matchup').addEventListener('click', event => {
  const choice = event.target.closest('[data-song-matchup-choice]');
  if (choice) applySongMatchupChoice(Number(choice.dataset.songMatchupChoice));
});
$('#new-song-matchup').addEventListener('click', chooseSongMatchup);

$('#settings-account-slot').append($('#auth-signed-in'));
applyTheme(document.documentElement.dataset.theme || 'dark', false);
applyAccentColor(accentColor, false);
if (coverAccent) applyAccentColor(coverAccent.color, false);
applyDynamicCoverAccent(dynamicCoverAccent, false);
updateCoverAccentPickerSwatch();
$('#cover-accent-clear').disabled = !coverAccent;
renderRecentAccentColors();
applyBorderThickness(borderThickness, false);
applyFontSize(fontSizePercent, false);
applyReduceMotion(reduceMotion, false);
applyCompactShelf(compactShelf, false);
applyUsernamePrivacy(false);
applyArtistRatingMode(artistRatingMode, false);
if (syncAllSongRatings()) try { localStorage.setItem(activeStorageKey, JSON.stringify(records)); } catch {}
renderLibrary();
initializeSearchSelects();
new MutationObserver(() => initializeSearchSelects($('#shelf-rows'))).observe($('#shelf-rows'), {childList: true, subtree: true});
initializeAuth();
