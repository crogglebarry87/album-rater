const STORAGE_KEY = 'side-a-records-v1';
const API = 'https://itunes.apple.com';
let records = loadRecords();
let activeFilter = 'all';
let currentRecordId = null;
let searchMatches = [];

const $ = (selector, root = document) => root.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const artwork = (url, size = 600) => url ? url.replace(/\d+x\d+bb\./, `${size}x${size}bb.`) : '';

function requestCatalog(url) {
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
    script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${encodeURIComponent(callback)}`;
    document.head.appendChild(script);
  });
}

function loadRecords() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  renderLibrary();
  if (currentRecordId) renderDetail(currentRecordId);
}

function scoreInfo(record) {
  const scores = (record.tracks || []).map(track => Number(track.rating)).filter(score => score >= 1 && score <= 10);
  return {count: scores.length, total: (record.tracks || []).length, average: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null};
}

function formatAverage(value) { return value == null ? '—' : value.toFixed(1); }

function escapeAttr(value) { return escapeHTML(value).replace(/`/g, '&#96;'); }

async function lookupTracks(collectionId) {
  const url = `${API}/lookup?id=${encodeURIComponent(collectionId)}&entity=song&limit=200`;
  const data = await requestCatalog(url);
  return (data.results || []).filter(item => item.wrapperType === 'track' && item.kind === 'song').map(item => ({id: item.trackId, name: item.trackName, artist: item.artistName, rating: null, number: item.trackNumber || 0}));
}

async function searchAlbums(query) {
  const params = new URLSearchParams({term: query, entity: 'album', media: 'music', limit: '24', country: 'us'});
  const data = await requestCatalog(`${API}/search?${params}`);
  return (data.results || []).filter(item => item.collectionId && item.collectionName && (!item.trackCount || item.trackCount > 1));
}

function resultMarkup(album) {
  const alreadySaved = records.some(record => record.id === album.collectionId);
  return `<article class="search-result">
    <img class="result-art" src="${escapeAttr(artwork(album.artworkUrl100, 160))}" alt="" loading="lazy">
    <div class="result-info"><div class="result-title">${escapeHTML(album.collectionName)}</div><div class="result-meta">${escapeHTML(album.artistName)} · ${escapeHTML(album.releaseDate?.slice(0, 4) || 'Album')}</div></div>
    <button class="result-add" data-add="${album.collectionId}" ${alreadySaved ? 'disabled' : ''}>${alreadySaved ? 'On shelf' : '+ Add'}</button>
  </article>`;
}

function showMessage(text, kind = '') {
  const node = $('#search-message');
  node.textContent = text;
  node.className = `search-message ${kind}`;
}

async function onSearch(event) {
  event.preventDefault();
  const query = $('#search-input').value.trim();
  if (!query) { showMessage('Type an album or artist to get started.'); return; }
  const button = $('#search-button');
  button.disabled = true;
  button.querySelector('span').textContent = 'Searching…';
  $('#search-results').innerHTML = '';
  showMessage('Looking through the catalog…');
  try {
    const albums = await searchAlbums(query);
    showMessage(albums.length ? `${albums.length} records found` : 'No records found. Try another album or artist.');
    $('#search-results').innerHTML = albums.slice(0, 12).map(resultMarkup).join('');
  } catch (error) {
    showMessage(`${error.message} Check your connection or try again later.`, 'error');
  } finally {
    button.disabled = false;
    button.querySelector('span').textContent = 'Search';
  }
}

async function addAlbum(collectionId) {
  if (records.some(record => String(record.id) === String(collectionId))) return;
  const album = searchMatches.find(item => String(item.collectionId) === String(collectionId));
  if (!album) return;
  const button = $(`[data-add="${collectionId}"]`);
  if (button) { button.disabled = true; button.textContent = 'Adding…'; }
  try {
    const tracks = await lookupTracks(collectionId);
    const record = {
      id: album.collectionId,
      title: album.collectionName,
      artist: album.artistName,
      artwork: artwork(album.artworkUrl100, 600),
      year: album.releaseDate?.slice(0, 4) || '',
      type: Number(album.trackCount) <= 6 ? 'EP' : 'ALBUM',
      addedAt: Date.now(),
      tracks
    };
    records.unshift(record);
    saveRecords();
    showMessage(`Added “${record.title}” to your shelf.`);
    const resultButton = $(`[data-add="${collectionId}"]`);
    if (resultButton) { resultButton.disabled = true; resultButton.textContent = 'On shelf'; }
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = '+ Add'; }
    showMessage(`Couldn't load this record's tracks. ${error.message}`, 'error');
  }
}

function recordMarkup(record) {
  const info = scoreInfo(record);
  const progress = info.total ? Math.round(info.count / info.total * 100) : 0;
  return `<article class="album-card" tabindex="0" role="button" aria-label="Rate ${escapeAttr(record.title)} by ${escapeAttr(record.artist)}" data-open="${record.id}">
    <div class="album-art-wrap">${record.artwork ? `<img class="album-art" src="${escapeAttr(artwork(record.artwork, 480))}" alt="${escapeAttr(record.title)} cover" loading="lazy">` : '<div class="album-fallback">A</div>'}
    <span class="rating-badge">${info.average == null ? '—' : `${formatAverage(info.average)} <small>/ 10</small>`}</span><span class="card-type">${escapeHTML(record.type || 'ALBUM / EP')}</span></div>
    <h3>${escapeHTML(record.title)}</h3><div class="album-artist">${escapeHTML(record.artist)}${record.year ? ` · ${escapeHTML(record.year)}` : ''}</div>
    <div class="card-progress"><span style="width:${progress}%"></span></div><div class="card-progress-label">${info.count} / ${info.total} TRACKS RATED</div>
  </article>`;
}

function renderLibrary() {
  const grid = $('#album-grid');
  $('#all-count').textContent = records.length;
  const names = {all: 'All records', rated: 'Rated', unrated: 'In progress'};
  $('#view-name').textContent = names[activeFilter];
  $('#library-title').childNodes[0].textContent = activeFilter === 'all' ? 'On your shelf ' : names[activeFilter] + ' ';
  let visible = records.filter(record => {
    const info = scoreInfo(record);
    if (activeFilter === 'rated') return info.count > 0;
    if (activeFilter === 'unrated') return info.count === 0 || info.count < info.total;
    return true;
  });
  const sort = $('#sort-select').value;
  visible = [...visible].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'artist') return a.artist.localeCompare(b.artist);
    if (sort === 'rating') return (scoreInfo(b).average ?? -1) - (scoreInfo(a).average ?? -1);
    return b.addedAt - a.addedAt;
  });
  $('#shelf-count').textContent = visible.length;
  grid.innerHTML = visible.map(recordMarkup).join('');
  const empty = $('#empty-state');
  empty.classList.toggle('visible', visible.length === 0);
  if (visible.length === 0 && records.length && activeFilter !== 'all') {
    $('h3', empty).textContent = activeFilter === 'rated' ? 'No rated records yet.' : 'All caught up.';
    $('p', empty).textContent = activeFilter === 'rated' ? 'Rate a song to see the record here.' : 'You’ve finished rating every track on your shelf.';
  } else {
    $('h3', empty).textContent = 'Your shelf is waiting.';
    $('p', empty).textContent = 'Search for a favorite record above to start building your collection.';
  }
}

function detailMarkup(record) {
  const info = scoreInfo(record);
  const tracks = [...(record.tracks || [])].sort((a, b) => a.number - b.number);
  return `<div class="detail-head">${record.artwork ? `<img class="detail-art" src="${escapeAttr(artwork(record.artwork, 320))}" alt="${escapeAttr(record.title)} cover">` : '<div class="detail-art album-fallback">A</div>'}
    <div class="detail-copy"><div class="detail-kicker">${escapeHTML(record.type || 'ALBUM / EP')} ${record.year ? `· ${escapeHTML(record.year)}` : ''}</div><h2>${escapeHTML(record.title)}</h2><p>${escapeHTML(record.artist)} · ${tracks.length} tracks</p><div class="detail-score"><strong>${formatAverage(info.average)}</strong><span>/ 10${info.count ? ` · ${info.count} of ${info.total} rated` : ' · no tracks rated yet'}</span></div></div></div>
    ${tracks.length ? `<div class="track-heading"><span>TRACKLIST</span><span>YOUR SCORE · 1–10</span></div><div class="track-list">${tracks.map((track, index) => `<div class="track-row"><span class="track-num">${String(index + 1).padStart(2, '0')}</span><span class="track-name" title="${escapeAttr(track.name)}">${escapeHTML(track.name)}</span><div class="track-rating" aria-label="Rate ${escapeAttr(track.name)}">${Array.from({length:10}, (_, i) => i + 1).map(score => `<button class="score-button ${Number(track.rating) === score ? 'selected' : ''}" data-track="${track.id}" data-score="${score}" aria-label="Rate ${escapeAttr(track.name)} ${score} out of 10" aria-pressed="${Number(track.rating) === score}">${score}</button>`).join('')}</div></div>`).join('')}</div>` : '<div class="no-tracks">No track list was returned for this record.</div>'}
    <div class="detail-actions"><span>AVERAGE USES TRACKS YOU’VE RATED</span><button class="remove-button" data-remove="${record.id}">Remove from shelf</button></div>`;
}

function renderDetail(id) {
  const record = records.find(item => String(item.id) === String(id));
  if (!record) return;
  currentRecordId = record.id;
  $('#dialog-content').innerHTML = detailMarkup(record);
}

function openRecord(id) {
  renderDetail(id);
  $('#album-dialog').showModal();
}

function setRating(trackId, rating) {
  const record = records.find(item => String(item.id) === String(currentRecordId));
  if (!record) return;
  const track = record.tracks.find(item => String(item.id) === String(trackId));
  if (!track) return;
  track.rating = Number(track.rating) === rating ? null : rating;
  saveRecords();
}

function removeRecord(id) {
  const record = records.find(item => String(item.id) === String(id));
  if (!record) return;
  records = records.filter(item => String(item.id) !== String(id));
  currentRecordId = null;
  $('#album-dialog').close();
  saveRecords();
}

$('#search-form').addEventListener('submit', onSearch);
$('#search-results').addEventListener('click', event => {
  const button = event.target.closest('[data-add]');
  if (button) addAlbum(button.dataset.add);
});
$('#album-grid').addEventListener('click', event => {
  const card = event.target.closest('[data-open]');
  if (card) openRecord(card.dataset.open);
});
$('#album-grid').addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open]')) {
    event.preventDefault(); openRecord(event.target.dataset.open);
  }
});
$('#dialog-content').addEventListener('click', event => {
  const score = event.target.closest('[data-score]');
  const remove = event.target.closest('[data-remove]');
  if (score) setRating(score.dataset.track, Number(score.dataset.score));
  if (remove) removeRecord(remove.dataset.remove);
});
$('#dialog-close').addEventListener('click', () => $('#album-dialog').close());
$('#album-dialog').addEventListener('close', () => { currentRecordId = null; });
$('#sort-select').addEventListener('change', renderLibrary);
document.querySelector('.nav-list').addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  activeFilter = button.dataset.filter;
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item === button));
  renderLibrary();
});

const originalSearchAlbums = searchAlbums;
searchAlbums = async query => {
  const results = await originalSearchAlbums(query);
  searchMatches.splice(0, searchMatches.length, ...results);
  return results;
};

$('#today-label').textContent = new Intl.DateTimeFormat('en', {month: 'short', year: 'numeric'}).toUpperCase();
renderLibrary();
