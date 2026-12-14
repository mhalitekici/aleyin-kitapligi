import './styles/site.css';
import './styles/app.css';
import { searchBooks, coverColor } from './books.js';

const STORAGE_KEY = 'folio-library-v1';
const MAX_SHELF = 120;
const STATUSES = { 'To read': 'Okunacak', Reading: 'Okunuyor', Finished: 'Okundu' };
const GENRES = { Fiction: 'Kurgu', 'Non-fiction': 'Kurgu dışı', Poetry: 'Şiir', History: 'Tarih',
  Philosophy: 'Felsefe', Science: 'Bilim', Biography: 'Biyografi', Essays: 'Deneme' };
const COLORS = ['#6b2a22', '#2f4a3a', '#1f2d44', '#8a6a3a', '#4a3a5a', '#2a2622', '#9b3b2f', '#3c5560'];

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const localDate = () => new Date().toLocaleDateString('sv-SE');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const bookColor = value => /^#[0-9a-f]{6}$/i.test(value) ? value : COLORS[0];
const bookStatus = value => Object.hasOwn(STATUSES, value) ? value : 'To read';
const statusLabel = value => STATUSES[bookStatus(value)];

function loadLibrary() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    const books = Object.fromEntries(Object.entries(saved.books || {})
      .filter(([id, book]) => /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && book && typeof book.title === 'string'));
    const goal = Number(saved.goal);
    return { goal: Number.isInteger(goal) && goal > 0 && goal <= MAX_SHELF ? goal : 0, books, day: Boolean(saved.day) };
  } catch {
    return { goal: 0, books: {}, day: false };
  }
}

let library = loadLibrary();
let scene;
let shelfCount = 0;
let editor;
let previewFrame = 0;
const goalDialog = $('goalDialog');
const bookDialog = $('modalRoot');

function persist(next, error) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    library = next;
    return true;
  } catch {
    error.textContent = 'Kitaplık bu tarayıcıya kaydedilemedi. Depolama alanını kontrol edip tekrar dene.';
    error.hidden = false;
    return false;
  }
}

function showPage(moveFocus = false) {
  const inside = location.hash === '#kitapligim';
  document.body.classList.toggle('in-library', inside);
  $('landing').hidden = inside;
  $('library').hidden = !inside;
  $('homeLink').setAttribute('aria-current', inside ? 'false' : 'page');
  $('libraryLink').setAttribute('aria-current', inside ? 'page' : 'false');
  if (scene) scene.paused = !inside;
  if (inside && !shelfLoad) shelfLoad = startShelf();
  if (!inside) showBooks(false);
  if (moveFocus) {
    $('icerik').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function renderLibrary() {
  const entries = Object.entries(library.books);
  const completed = entries.filter(([, book]) => bookStatus(book.status) === 'Finished').length;
  const goal = library.goal;
  $('goalSummary').textContent = goal ? `${completed} / ${goal} kitap okundu` : `${completed} kitap okundu`;
  const progress = $('goalProgress');
  progress.hidden = !goal;
  progress.max = goal || 1;
  progress.value = goal ? Math.min(completed, goal) : 0;
  $('changeGoalBtn').textContent = goal ? 'Hedefi düzenle' : 'Hedef belirle';

  const filter = $('statusFilter').value;
  const visible = entries.filter(([, book]) => filter === 'all' || bookStatus(book.status) === filter);
  const list = $('bookList');
  list.innerHTML = visible.map(([id, book]) => `
    <li><button class="book-row" type="button" data-book="${escape(id)}">
      <span class="book-thumb" style="--spine:${bookColor(book.color)}">
        ${book.cover ? `<img src="${escape(book.cover)}" alt="" loading="lazy">` : '<span aria-hidden="true">◇</span>'}
      </span>
      <span class="book-info"><strong>${escape(book.title)}</strong><small>${escape(book.author || 'Yazar belirtilmedi')}</small></span>
      <span class="book-status">${statusLabel(book.status)}</span>
      <span class="book-arrow" aria-hidden="true">→</span>
    </button></li>`).join('');
  list.querySelectorAll('img').forEach(image => image.addEventListener('error', () => image.remove(), { once: true }));
  list.hidden = !visible.length;
  $('emptyShelf').hidden = Boolean(visible.length);
  $('emptyTitle').textContent = filter === 'all' ? 'İlk kitabını ekle' : 'Bu durumda kitap yok';
  $('emptyText').textContent = filter === 'all' ? 'Bir kitap adı ara veya bilgilerini kendin yaz.' : 'Kitaplarını görmek için durum filtresini değiştir.';
  $('emptyAddBtn').hidden = filter !== 'all';
}

$('bookList').addEventListener('click', event => {
  const button = event.target.closest('[data-book]');
  if (button) openBook(Number(button.dataset.book));
});
$('statusFilter').addEventListener('change', renderLibrary);
window.addEventListener('hashchange', () => showPage(true));
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  $('icerik').focus();
});

function addBook() {
  let slot = 0;
  while (Object.hasOwn(library.books, slot)) slot++;
  openBook(slot);
}
$('addBookBtn').addEventListener('click', addBook);
$('emptyAddBtn').addEventListener('click', addBook);

$('changeGoalBtn').addEventListener('click', () => {
  $('goalInput').value = library.goal || 12;
  $('goalError').hidden = true;
  goalDialog.showModal();
  $('goalInput').select();
});
$('closeGoalBtn').addEventListener('click', () => goalDialog.close());
goalDialog.querySelectorAll('[data-goal]').forEach(button => button.addEventListener('click', () => {
  $('goalInput').value = button.dataset.goal;
}));
$('goalForm').addEventListener('submit', event => {
  event.preventDefault();
  const goal = $('goalInput').valueAsNumber;
  if (!persist({ ...library, goal }, $('goalError'))) return;
  syncShelf();
  renderLibrary();
  goalDialog.close();
});

function targetShelfCount() {
  const lastSlot = Math.max(-1, ...Object.keys(library.books).filter(id => Number(id) < MAX_SHELF).map(Number));
  return Math.max(library.goal || 12, lastSlot + 1);
}

function syncShelf() {
  if (!scene) return false;
  scene.setBooks(library.books);
  const count = targetShelfCount();
  if (count === shelfCount) return false;
  shelfCount = count;
  scene.reserve(count);
  if (!scene.wide) scene.focusZone(motion.matches ? 0.01 : 1.2);
  return true;
}

function renderShelfControls(slot = scene?.hover) {
  if (!scene) return;
  $('hint').textContent = scene.wide ? 'Salonda gezinmek için sürükle.'
    : slot == null ? 'Kitapları açmak için rafa dokun veya tıkla.'
      : library.books[slot]?.title || `Boş yer ${slot + 1}`;
  $('viewBtn').textContent = scene.wide ? 'Rafa dön' : 'Geniş açı';
  $('timeToggle').textContent = scene.day ? 'Akşam ışığı' : 'Gün ışığı';
}

async function startShelf() {
  $('loading').textContent = 'Kitaplık açılıyor…';
  let room;
  try {
    const { LibraryScene } = await import('./scene.js');
    room = new LibraryScene($('stage'), {
      onHover: renderShelfControls,
      onPick: openBook,
      onWideChange: () => renderShelfControls(),
    });
    room.day = library.day;
    const count = targetShelfCount();
    const startingBooks = library.books;
    await room.init({ goalN: count, books: startingBooks });
    room.paused = $('library').hidden;
    scene = room;
    shelfCount = startingBooks === library.books ? count : 0;
    syncShelf();
    renderShelfControls();
    $('loading').hidden = true;
    $('shelfControls').hidden = false;
  } catch (error) {
    room?.dispose();
    $('loading').textContent = '3B raf açılamadı. Kitaplarını üstteki Kitaplar düğmesinden açabilirsin.';
    console.warn('3B raf açılamadı.', error);
  }
}

let shelfLoad;
function showBooks(open) {
  $('listView').hidden = !open;
  $('booksBtn').setAttribute('aria-expanded', String(open));
}

function closeBooks() {
  showBooks(false);
  $('booksBtn').focus({ preventScroll: true });
}

$('booksBtn').addEventListener('click', () => {
  if (!$('listView').hidden) return closeBooks();
  showBooks(true);
  $('closeBooksBtn').focus({ preventScroll: true });
});
$('closeBooksBtn').addEventListener('click', closeBooks);
$('listView').addEventListener('keydown', event => {
  if (event.key === 'Escape') closeBooks();
});
$('viewBtn').addEventListener('click', () => scene.setWide(!scene.wide));
$('timeToggle').addEventListener('click', () => {
  const day = !scene.day;
  scene.setDay(day);
  const next = { ...library, day };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  library = next;
  renderShelfControls();
});

function openBook(slot) {
  if (bookDialog.open) return;
  const saved = library.books[slot];
  const book = { title: '', author: '', status: 'To read', start: '', end: '', pages: '',
    current: '', rating: 0, notes: '', tags: [], color: COLORS[slot % COLORS.length], cover: '', ...saved };
  book.status = bookStatus(book.status);
  book.tags = Array.isArray(book.tags) ? [...book.tags] : [];
  const active = document.activeElement;
  const focus = $('listView').contains(active) ? $('booksBtn') : active;
  editor = { slot, book, existing: Boolean(saved), focus };
  showBooks(false);
  if (scene) {
    scene.modalOpen = true;
    scene.pickSlot(slot);
  }
  renderEditor();
  bookDialog.showModal();
  if (saved) $('bookDialogTitle').focus();
}

function resetEditor() {
  if (!editor) return;
  const { slot, focus } = editor;
  clearSearch();
  cancelAnimationFrame(previewFrame);
  previewFrame = 0;
  editor = null;
  bookDialog.replaceChildren();
  if (scene) {
    if (scene.modalOpen) scene.restoreSlot(slot);
    scene.modalOpen = false;
    scene.returnSlot(slot);
  }
  const fallback = $('addBookBtn');
  (focus?.isConnected && focus !== document.body ? focus : fallback).focus({ preventScroll: true });
}

function updateBooks(books) {
  if (!persist({ ...library, books }, $('bookError'))) return;
  const { slot } = editor;
  const filter = $('statusFilter');
  if (books[slot] && filter.value !== 'all' && filter.value !== bookStatus(books[slot].status)) filter.value = 'all';
  const rebuilt = syncShelf();
  if (scene && !rebuilt && !scene.modalOpen) {
    if (books[slot]) scene.fillSlot(slot, books[slot]);
    else scene.emptySlot(slot);
  }
  renderLibrary();
  renderShelfControls();
  bookDialog.close();
}

function saveBook(event) {
  event.preventDefault();
  const { book, slot } = editor;
  const title = book.title.trim();
  if (!title) {
    $('fTitle').setCustomValidity('Kitabın adını yaz.');
    $('fTitle').reportValidity();
    return;
  }
  updateBooks({ ...library.books, [slot]: { ...book, title, author: book.author.trim() } });
}

function removeBook() {
  if (!confirm('Bu kitabı kitaplığından kaldırmak istiyor musun?')) return;
  const books = { ...library.books };
  delete books[editor.slot];
  updateBooks(books);
}

function renderEditor() {
  const { book, existing } = editor;
  const genres = [...Object.keys(GENRES), ...book.tags.filter(tag => !Object.hasOwn(GENRES, tag))];
  bookDialog.innerHTML = `
    <form class="card-c" id="bookForm">
      <header class="card-head">
        <h2 tabindex="-1" id="bookDialogTitle">${existing ? 'Kitabı düzenle' : 'Kitap ekle'}</h2>
        <button type="button" class="icon-close" data-act="close" aria-label="Kapat">×</button>
      </header>
      <div class="card-body">
        <div class="card-cover-col">
          <div class="cover-plate" id="coverPlate"></div>
          <label class="cover-upload" for="coverFile">Kapak yükle</label>
          <input type="file" accept="image/*" id="coverFile">
        </div>
        <div class="card-fields">
          <div class="title-wrap">
            <label for="fTitle">Kitap adı</label>
            <input id="fTitle" name="title" value="${escape(book.title)}" placeholder="Bir kitap ara veya adını yaz" required autofocus
              autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="suggest">
            <span class="search-spin" id="spin" hidden></span>
            <div class="suggest" id="suggest" role="listbox" aria-label="Kitap arama sonuçları" hidden></div>
          </div>
          <label for="fAuthor">Yazar</label>
          <input id="fAuthor" name="author" value="${escape(book.author)}" placeholder="Yazar adı">
          <label for="fStatus">Okuma durumu</label>
          <select id="fStatus" name="status">
            ${Object.entries(STATUSES).map(([key, label]) => `<option value="${key}" ${book.status === key ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
          <details class="book-details">
            <summary>Sayfalar, tarihler ve notlar</summary>
            <div class="detail-grid">
              <label>Okunan sayfa<input type="number" min="0" name="current" value="${escape(book.current)}"></label>
              <label>Toplam sayfa<input type="number" min="0" name="pages" value="${escape(book.pages)}" id="fPages"></label>
              <label>Başlangıç tarihi<input type="date" name="start" value="${escape(book.start)}" id="fStart"></label>
              <label>Bitiş tarihi<input type="date" name="end" value="${escape(book.end)}" id="fEnd"></label>
            </div>
            <label for="bookNotes">Notlar</label>
            <textarea name="notes" id="bookNotes" rows="3" placeholder="Altını çizdiğin bir satır…">${escape(book.notes)}</textarea>
            <label for="bookRating">Puan</label>
            <select id="bookRating" name="rating">
              <option value="0">Puan yok</option>
              ${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${Number(book.rating) === n ? 'selected' : ''}>${n} / 5</option>`).join('')}
            </select>
            <fieldset class="genres">
              <legend>Türler</legend>
              ${genres.map(key => `<button type="button" data-genre="${escape(key)}" aria-pressed="${book.tags.includes(key)}">${escape(Object.hasOwn(GENRES, key) ? GENRES[key] : key)}</button>`).join('')}
            </fieldset>
            <fieldset class="swatches">
              <legend>Kapak rengi</legend>
              ${COLORS.map((color, i) => `<button type="button" data-color="${color}" style="--swatch:${color}" aria-label="Renk ${i + 1}" aria-pressed="${book.color === color}"></button>`).join('')}
            </fieldset>
          </details>
        </div>
      </div>
      <p class="form-error" id="bookError" role="alert" hidden></p>
      <footer class="card-actions">
        ${existing ? '<button type="button" class="action action-link" data-act="remove">Kitabı kaldır</button>' : ''}
        <button type="button" class="action action-outline" data-act="close">Vazgeç</button>
        <button class="action action-primary" type="submit">Kaydet</button>
      </footer>
    </form>`;
  $('bookForm').addEventListener('submit', saveBook);
  renderCover();
}

function renderCover() {
  const { book, slot } = editor;
  const plate = $('coverPlate');
  plate.style.backgroundColor = bookColor(book.color);
  plate.innerHTML = `<strong>${escape(book.title || 'Kitap adı')}</strong><small>${escape(book.author || '')}</small>`;
  if (book.cover) {
    const image = new Image();
    image.alt = '';
    image.onerror = () => image.remove();
    image.src = book.cover;
    plate.append(image);
  }
  bookDialog.querySelectorAll('[data-color]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.color === book.color)));
  if (!scene?.modalOpen || previewFrame) return;
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0;
    if (editor) scene.previewSlot(slot, { ...editor.book });
  });
}

bookDialog.addEventListener('close', resetEditor);
bookDialog.addEventListener('invalid', event => {
  const details = event.target.closest('details');
  if (details) details.open = true;
}, true);
bookDialog.addEventListener('click', event => {
  if (event.target === bookDialog) return bookDialog.close();
  const button = event.target.closest('button');
  if (!button || !editor) return;
  const { book } = editor;
  const { act, genre, color, pick } = button.dataset;
  if (act === 'close') return bookDialog.close();
  if (act === 'remove') return removeBook();
  if (pick != null) return selectResult(Number(pick));
  if (color) {
    book.color = color;
    renderCover();
  }
  if (genre) {
    book.tags = book.tags.includes(genre) ? book.tags.filter(tag => tag !== genre) : [...book.tags, genre];
    button.setAttribute('aria-pressed', String(book.tags.includes(genre)));
  }
});
bookDialog.addEventListener('input', event => {
  const { name, value } = event.target;
  if (!name || !editor) return;
  const { book } = editor;
  book[name] = name === 'rating' ? Number(value) : value;
  if (name === 'status') {
    if (value === 'Reading' && !book.start) $('fStart').value = book.start = localDate();
    if (value === 'Finished' && !book.end) $('fEnd').value = book.end = localDate();
    if (value !== 'Finished') $('fEnd').value = book.end = '';
  }
  if (name === 'title' || name === 'author') renderCover();
  if (name === 'title') {
    $('fTitle').setCustomValidity('');
    queueSearch(value.trim());
  }
});
bookDialog.addEventListener('change', async event => {
  if (event.target.id !== 'coverFile') return;
  const file = event.target.files[0];
  if (!file) return;
  const session = editor;
  const blobUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = blobUrl;
    await image.decode();
    const scale = Math.min(1, 620 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    if (editor === session) setCover(canvas.toDataURL('image/jpeg', 0.83));
  } catch {
    if (editor === session) {
      $('bookError').textContent = 'Bu görsel açılamadı. Başka bir kapak dosyası seç.';
      $('bookError').hidden = false;
    }
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
});

function setCover(src) {
  const session = editor;
  session.book.cover = src;
  $('bookError').hidden = true;
  renderCover();
  coverColor(src).then(color => {
    if (color && editor === session && session.book.cover === src) {
      session.book.color = color;
      renderCover();
    }
  });
}

let searchTimer;
let request;
let results = [];
let activeResult = -1;

function clearSearch() {
  clearTimeout(searchTimer);
  request?.abort();
  request = null;
  results = [];
  activeResult = -1;
  if (!$('suggest')) return;
  $('suggest').hidden = true;
  $('suggest').replaceChildren();
  $('spin').hidden = true;
  $('fTitle').setAttribute('aria-expanded', 'false');
  $('fTitle').removeAttribute('aria-activedescendant');
}

function queueSearch(query) {
  clearSearch();
  if (query.length < 3) return;
  searchTimer = setTimeout(async () => {
    const controller = new AbortController();
    request = controller;
    $('spin').hidden = false;
    try {
      const matches = await searchBooks(query, { signal: controller.signal });
      if (request !== controller) return;
      results = matches;
      renderResults(matches.length ? '' : 'Sonuç bulunamadı. Kitabı elle ekleyebilirsin.');
    } catch (error) {
      if (request === controller && error.name !== 'AbortError') {
        renderResults('Open Library’ye ulaşılamadı. Bilgileri elle girebilirsin.');
      }
    } finally {
      if (request === controller) $('spin').hidden = true;
    }
  }, 350);
}

function renderResults(message) {
  $('suggest').innerHTML = message ? `<p class="s-empty" role="status">${escape(message)}</p>` : results.map((item, index) => `
    <button type="button" id="result-${index}" tabindex="-1" role="option" aria-selected="false" data-pick="${index}">
      ${item.thumb ? `<img src="${escape(item.thumb)}" alt="">` : '<span aria-hidden="true">◇</span>'}
      <span><strong>${escape(item.title)}</strong><small>${escape(item.author || 'Yazar belirtilmedi')}</small></span>
      <small>${escape(item.year)}</small>
    </button>`).join('');
  $('suggest').hidden = false;
  $('fTitle').setAttribute('aria-expanded', 'true');
}

function selectResult(index) {
  const match = results[index];
  if (!match || !editor) return;
  const { book } = editor;
  Object.assign(book, { title: match.title, author: match.author, olKey: match.key });
  if (match.pages) book.pages = String(match.pages);
  book.tags = [...new Set([...book.tags, ...match.genres])];
  book.cover = match.cover;
  clearSearch();
  renderEditor();
  if (book.cover) setCover(book.cover);
  $('fTitle').focus({ preventScroll: true });
}

bookDialog.addEventListener('pointerdown', event => {
  if (event.target.closest('[data-pick]')) event.preventDefault();
});
bookDialog.addEventListener('focusout', event => {
  if (event.target.id === 'fTitle' && event.relatedTarget && !event.relatedTarget.closest('.title-wrap')) clearSearch();
});
bookDialog.addEventListener('keydown', event => {
  if (event.target.id !== 'fTitle' || $('suggest').hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    clearSearch();
    return;
  }
  if (event.key === 'Enter' && activeResult >= 0) {
    event.preventDefault();
    selectResult(activeResult);
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !results.length) return;
  event.preventDefault();
  $('result-' + activeResult)?.setAttribute('aria-selected', 'false');
  const step = event.key === 'ArrowDown' ? 1 : -1;
  activeResult = activeResult < 0 && step < 0 ? results.length - 1 : (activeResult + step + results.length) % results.length;
  const option = $('result-' + activeResult);
  option.setAttribute('aria-selected', 'true');
  $('fTitle').setAttribute('aria-activedescendant', option.id);
  option.scrollIntoView({ block: 'nearest' });
});

renderLibrary();
showPage();
