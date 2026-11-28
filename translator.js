(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const input = $('bookFile');
  const translateBtn = $('translateBtn');
  const status = $('status');
  const progressArea = $('progressArea');
  const progressBar = $('progressBar');
  const progressLabel = $('progressLabel');
  const progressPercent = $('progressPercent');
  const resultCard = $('resultCard');
  const resultText = $('resultText');
  const resultMeta = $('resultMeta');
  let selectedFile = null;
  let translatedText = '';
  let translatedName = 'translated-book.txt';

  const MAX_FILE_BYTES = 100 * 1024 * 1024;
  const CHUNK_SIZE = 2200;
  const DB_NAME = 'mirror_info_translation';
  const DB_VERSION = 1;
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }

  function setProgress(done, total, label) {
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
    progressBar.style.width = pct + '%';
    progressPercent.textContent = pct + '%';
    progressLabel.textContent = label;
  }

  function cleanText(text) {
    return String(text || '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[\t\u00a0]+/g, ' ').replace(/\n{4,}/g, '\n\n\n').trim();
  }

  // Protect only actual personal and place names. Descriptive character labels
  // such as "толстый" and "тонкий" must be translated into the target language.
  const PROTECTED_NAMES = [
    'Антон Павлович Чехов', 'Антон Чехов', 'Чехов', 'Порфирий', 'Михаил',
    'Миша', 'Луиза', 'Ванзенбах', 'Натанаэль', 'Натанаил', 'Нафаня',
    'Герострат', 'Эфиальт', 'Николаевская', 'Станислав'
  ];

  function protectProperNames(text) {
    const replacements = [];
    const alternatives = PROTECTED_NAMES.slice().sort((a, b) => b.length - a.length);
    const pattern = new RegExp('(^|[^\\p{L}\\p{N}_])(' + alternatives.join('|') + ')(?=$|[^\\p{L}\\p{N}_])', 'giu');
    const protectedText = text.replace(pattern, (match, prefix, original) => {
      const token = 'ZXQNAME' + String(replacements.length).padStart(4, '0') + 'QXZ';
      replacements.push({ token, original });
      return prefix + token;
    });
    return {
      text: protectedText,
      restore(translated, targetLang) {
        let result = translated;
        // Keep character names intact for Cyrillic target languages, but use
        // established Latin-script forms in Turkish so Russian names do not
        // remain embedded in an otherwise Turkish translation.
        const turkishNames = {
          'Антон Павлович Чехов': 'Anton Pavloviç Çehov',
          'Антон Чехов': 'Anton Çehov',
          'Чехов': 'Çehov',
          'Порфирий': 'Porfiri',
          'Михаил': 'Mihail',
          'Миша': 'Mişa',
          'Луиза': 'Luiza',
          'Ванзенбах': 'Vanzenbah',
          'Натанаэль': 'Natanael',
          'Натанаил': 'Natanail',
          'Нафаня': 'Nafanya',
          'Герострат': 'Herostrat',
          'Эфиальт': 'Efialt',
          'Николаевская': 'Nikolayevskaya',
          'Станислав': 'Stanislav'
        };
        replacements.forEach(({ token, original }) => {
          const replacement = targetLang === 'tr'
            ? (turkishNames[original] || original)
            : original;
          result = result.replace(new RegExp(token, 'g'), replacement);
        });
        return result;
      }
    };
  }

  function normalizeTargetNames(text, targetLang) {
    if (targetLang !== 'tr') return text;
    const names = {
      'Антон Павлович Чехов': 'Anton Pavloviç Çehov',
      'Антон Чехов': 'Anton Çehov',
      'Чехов': 'Çehov',
      'Порфирий': 'Porfiri',
      'Михаил': 'Mihail',
      'Миша': 'Mişa',
      'Луиза': 'Luiza',
      'Ванзенбах': 'Vanzenbah',
      'Натанаэль': 'Natanael',
      'Натанаил': 'Natanail',
      'Нафаня': 'Nafanya',
      'Герострат': 'Herostrat',
      'Эфиальт': 'Efialt',
      'Николаевская': 'Nikolayevskaya',
      'Станислав': 'Stanislav'
    };
    let result = text;
    Object.entries(names).sort((a, b) => b[0].length - a[0].length).forEach(([source, target]) => {
      result = result.split(source).join(target);
    });
    return result;
  }

  // A script-level check can catch untranslated Cyrillic fragments in Latin-script
  // targets. It cannot judge meaning, grammar, or literary quality.
  function inspectTranslationScript(text, targetLang) {
    const latinTargets = new Set(['en', 'de', 'fr', 'es', 'it', 'tr', 'pl']);
    if (!latinTargets.has(targetLang)) {
      return { checked: false, count: 0, examples: [] };
    }
    const words = String(text || '').match(/[\\p{L}\\p{M}]+/gu) || [];
    const cyrillicWords = words.filter(word => /[\\u0400-\\u04FF]/u.test(word));
    const uniqueExamples = [...new Set(cyrillicWords)].slice(0, 8);
    return { checked: true, count: cyrillicWords.length, examples: uniqueExamples };
  }

  function splitLongText(text, max = CHUNK_SIZE) {
    const chunks = [];
    let rest = text;
    while (rest.length > max) {
      // Prefer a complete sentence boundary so translation chunks retain context.
      // Closing quotation marks and brackets stay with the sentence.
      const sentenceEnd = /[.!?…]["'»”’)]*\s/g;
      let match;
      let sentenceCut = -1;
      while ((match = sentenceEnd.exec(rest)) !== null) {
        const end = match.index + match[0].length;
        if (end > max) break;
        sentenceCut = end;
      }

      let cut = sentenceCut >= max * 0.55 ? sentenceCut : rest.lastIndexOf('\n', max);
      if (cut < max * 0.55) cut = rest.lastIndexOf(' ', max);
      if (cut < max * 0.55) cut = max;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  function makeTranslationParts(text) {
    const paragraphs = text.split(/(\n{2,})/);
    return paragraphs.flatMap((part, index) => {
      if (!part || /^\n+$/.test(part)) return [part];
      return splitLongText(part).map((chunk, chunkIndex) => ({ text: chunk, key: index + ':' + chunkIndex }));
    });
  }

  function openTranslationDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('В этом браузере недоступно локальное сохранение прогресса. Попробуйте Chrome.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Не удалось открыть хранилище прогресса.'));
    });
  }

  async function getSavedChunk(db, key) {
    return new Promise((resolve, reject) => {
      const request = db.transaction('chunks', 'readonly').objectStore('chunks').get(key);
      request.onsuccess = () => resolve(request.result?.text);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveChunk(db, key, text) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('chunks', 'readwrite');
      tx.objectStore('chunks').put({ key, text, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Не удалось сохранить часть перевода.'));
      tx.onabort = () => reject(tx.error || new Error('Сохранение перевода было прервано.'));
    });
  }

  async function makeJobId(file, text, source, target) {
    // Include the actual extracted text so a different book with the same filename,
    // size and timestamp can never reuse another book's saved translation.
    let fingerprint;
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    } catch (error) {
      // Small deterministic fallback for browsers without Web Crypto.
      let hash = 2166136261;
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      fingerprint = (hash >>> 0).toString(16);
    }
    return [file.name, file.size, file.lastModified, source, target, fingerprint, 'content-hash-v6'].join('|');
  }

  async function readBook(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf')) {
      if (!window.pdfjsLib) throw new Error('Не загрузилась библиотека PDF.js. Обновите страницу и попробуйте снова.');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        const line = content.items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
        if (line) pages.push(line);
        setProgress(n, pdf.numPages, 'Извлекаю текст PDF: страница ' + n + ' из ' + pdf.numPages);
      }
      if (!pages.length) throw new Error('В PDF нет текстового слоя. Вероятно, это скан — для него нужен OCR.');
      return { text: pages.join('\n\n'), title: file.name.replace(/\.pdf$/i, '') };
    }

    if (name.endsWith('.docx')) {
      if (!window.mammoth) throw new Error('Не загрузилась библиотека Word. Обновите страницу.');
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      if (!result.value.trim()) throw new Error('В документе DOCX не найден текст.');
      return { text: result.value, title: file.name.replace(/\.docx$/i, '') };
    }

    if (name.endsWith('.epub')) {
      if (!window.JSZip) throw new Error('Не загрузилась библиотека EPUB. Обновите страницу.');
      const zip = await JSZip.loadAsync(file);
      const container = zip.file('META-INF/container.xml');
      if (!container) throw new Error('EPUB повреждён: не найден META-INF/container.xml.');
      const containerDoc = new DOMParser().parseFromString(await container.async('string'), 'application/xml');
      const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path');
      if (!opfPath || !zip.file(opfPath)) throw new Error('EPUB повреждён: не найден файл книги OPF.');
      const opf = new DOMParser().parseFromString(await zip.file(opfPath).async('string'), 'application/xml');
      const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
      const title = opf.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim() || file.name.replace(/\.epub$/i, '');
      const manifest = {};
      Array.from(opf.getElementsByTagName('item')).forEach(item => {
        const id = item.getAttribute('id'), href = item.getAttribute('href');
        if (id && href) manifest[id] = href;
      });
      const spine = Array.from(opf.getElementsByTagName('itemref')).map(item => manifest[item.getAttribute('idref')]).filter(Boolean);
      const normalizePath = (path) => {
        const stack = [];
        path.split('/').forEach(part => {
          if (!part || part === '.') return;
          if (part === '..') stack.pop(); else stack.push(part);
        });
        return stack.join('/');
      };
      const chapters = [];
      for (let i = 0; i < spine.length; i++) {
        const path = normalizePath(opfDir + decodeURIComponent(spine[i].split('#')[0]));
        const entry = zip.file(path);
        if (!entry) continue;
        const doc = new DOMParser().parseFromString(await entry.async('string'), 'text/html');
        doc.querySelectorAll('script,style,nav').forEach(el => el.remove());
        const blocks = Array.from(doc.body?.querySelectorAll('h1,h2,h3,h4,p,li,blockquote') || [])
          .map(el => el.textContent.trim()).filter(Boolean);
        const chapterText = blocks.length ? blocks.join('\n\n') : (doc.body?.textContent || '').trim();
        if (chapterText) chapters.push(chapterText);
        setProgress(i + 1, spine.length, 'Читаю EPUB: раздел ' + (i + 1) + ' из ' + spine.length);
      }
      if (!chapters.length) throw new Error('Не удалось извлечь текст из EPUB: проверьте целостность файла.');
      return { text: chapters.join('\n\n'), title };
    }

    if (name.endsWith('.fb2')) {
      const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
      if (xml.querySelector('parsererror')) throw new Error('Файл FB2 содержит некорректный XML.');
      const title = xml.getElementsByTagName('book-title')[0]?.textContent?.trim() || file.name.replace(/\.fb2$/i, '');
      const paragraphs = Array.from(xml.querySelectorAll('body p, body title, body subtitle, body section > title'))
        .map(el => el.textContent.trim()).filter(Boolean);
      if (!paragraphs.length) throw new Error('В FB2 не найден текст книги.');
      return { text: paragraphs.join('\n\n'), title };
    }

    const text = await file.text();
    if (!text.trim()) throw new Error('Файл пустой или текст не найден.');
    return { text, title: file.name.replace(/\.(txt|md)$/i, '') };
  }

  async function translateChunk(text, source, target) {
    let lastError;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        if (!window.AppAPI || typeof AppAPI.translate !== 'function') throw new Error('Модуль Google Translate не загрузился.');
        const protectedText = protectProperNames(text);
        const translated = await AppAPI.translate(protectedText.text, source, target);
        return protectedText.restore(translated, target);
      } catch (error) {
        lastError = error;
        if (attempt === 5) break;
        const retryDelay = Math.min(30000, 1200 * Math.pow(2, attempt)) + Math.floor(Math.random() * 500);
        setStatus('Google временно не отвечает. Повторяю запрос через ' + Math.ceil(retryDelay / 1000) + ' сек. (' + (attempt + 1) + '/5)…');
        await sleep(retryDelay);
      }
    }
    throw lastError || new Error('Перевод не выполнен.');
  }

  input.addEventListener('change', () => {
    selectedFile = input.files?.[0] || null;
    resultCard.hidden = true;
    translatedText = '';
    if (!selectedFile) {
      $('fileMeta').textContent = 'Файл ещё не выбран';
      translateBtn.disabled = true;
      return;
    }
    if (selectedFile.size > MAX_FILE_BYTES) {
      setStatus('Файл больше 100 МБ. Пока выберите файл меньшего размера.', true);
      selectedFile = null;
      input.value = '';
      translateBtn.disabled = true;
      return;
    }
    $('fileMeta').textContent = selectedFile.name + ' · ' + (selectedFile.size / 1024 / 1024).toFixed(2) + ' МБ';
    translateBtn.disabled = false;
    setStatus('Файл выбран. Можно начинать перевод. Если перевод прервётся, выберите тот же файл и нажмите кнопку ещё раз — сохранённые части будут пропущены.');
  });

  const drop = document.querySelector('.drop');
  ['dragenter', 'dragover'].forEach(eventName => drop.addEventListener(eventName, event => {
    event.preventDefault();
    drop.style.borderColor = '#718f72';
    drop.style.background = '#edf4e9';
  }));
  ['dragleave', 'drop'].forEach(eventName => drop.addEventListener(eventName, event => {
    event.preventDefault();
    drop.style.borderColor = '';
    drop.style.background = '';
  }));
  drop.addEventListener('drop', event => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  translateBtn.addEventListener('click', async () => {
    if (!selectedFile) return;
    translateBtn.disabled = true;
    resultCard.hidden = true;
    progressArea.hidden = false;
    setStatus('Подготавливаю книгу…');
    let db;
    try {
      const source = $('sourceLang').value;
      const target = $('targetLang').value;
      db = await openTranslationDB();
      const book = await readBook(selectedFile);
      const text = cleanText(book.text);
      if (!text) throw new Error('Не удалось извлечь текст из выбранной книги.');
      const jobId = await makeJobId(selectedFile, text, source, target);
      const parts = makeTranslationParts(text);
      const translatable = parts.filter(part => typeof part === 'object');
      const total = translatable.length;
      let completed = 0;
      let output = '';
      let skipped = 0;

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (typeof part === 'string') {
          output += part;
          continue;
        }
        const key = jobId + ':' + i;
        let translated = await getSavedChunk(db, key);
        let wasTranslatedNow = false;
        if (typeof translated === 'string') {
          skipped++;
        } else {
          translated = await translateChunk(part.text, source, target);
          if (!translated || !translated.trim()) throw new Error('Google вернул пустой перевод для части ' + (completed + 1) + '. Повторите запуск — остальные части сохранятся.');
          await saveChunk(db, key, translated);
          wasTranslatedNow = true;
        }
        output += translated;
        completed++;
        setProgress(completed, total, 'Перевожу книгу: часть ' + completed + ' из ' + total + (skipped ? ' · восстановлено ' + skipped : ''));
        if (completed < total && wasTranslatedNow) await sleep(450);
      }

      // Apply target-script name normalization to both fresh and restored chunks.
      // This also prevents old cached fragments from bypassing the target-language rule.
      translatedText = normalizeTargetNames(output, target);
      translatedName = (book.title || 'book').replace(/[\\/:*?"<>|]+/g, '_') + '_' + target + '.txt';
      resultText.textContent = translatedText;
      resultMeta.textContent = 'Готово · ' + translatedText.length.toLocaleString('ru-RU') + ' символов · ' + total + ' частей' + (skipped ? ' · восстановлено из сохранения: ' + skipped : '');
      const scriptAudit = inspectTranslationScript(translatedText, target);
      const warning = $('resultWarning');
      if (scriptAudit.checked && scriptAudit.count > 0) {
        warning.hidden = false;
        warning.textContent = 'Проверка заметила ' + scriptAudit.count + ' слов с кириллицей в переводе на латинице. Возможно, часть текста осталась непереведённой. Примеры: ' + scriptAudit.examples.join(', ') + '. Это автоматическая проверка букв, а не оценка правильности смысла или грамматики.';
      } else if (scriptAudit.checked) {
        warning.hidden = false;
        warning.textContent = 'Проверка букв пройдена: кириллические фрагменты не обнаружены. Это не гарантирует правильность смысла и грамматики.';
      } else {
        warning.hidden = true;
        warning.textContent = '';
      }
      resultCard.hidden = false;
      setProgress(total, total, 'Перевод завершён');
      setStatus('Книга переведена. Проверьте результат и скачайте файл.');
    } catch (error) {
      console.error(error);
      setStatus((error.message || 'Произошла ошибка при обработке книги.') + ' Уже переведённые части сохранены: выберите тот же файл и повторите запуск.', true);
    } finally {
      if (db) db.close();
      translateBtn.disabled = !selectedFile;
    }
  });

  $('downloadBtn').addEventListener('click', () => {
    if (!translatedText) return;
    const blob = new Blob(['\uFEFF', translatedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = translatedName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();