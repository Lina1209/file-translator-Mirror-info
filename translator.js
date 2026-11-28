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
  const CHUNK_SIZE = 3200;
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

  function splitLongText(text, max = CHUNK_SIZE) {
    const chunks = [];
    let rest = text;
    while (rest.length > max) {
      let cut = rest.lastIndexOf('\n', max);
      if (cut < max * 0.55) cut = rest.lastIndexOf(' ', max);
      if (cut < max * 0.55) cut = max;
      else cut += 1;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    if (rest) chunks.push(rest);
    return chunks;
  }

  function makeTranslationParts(text) {
    // Preserve paragraph breaks and join translated chunks in their original order.
    const parts = text.split(/(\n{2,})/);
    return parts.flatMap((part, index) => {
      if (!part || /^\n+$/.test(part)) return [part];
      return splitLongText(part).map((chunk, chunkIndex) => ({ text: chunk, key: index + ':' + chunkIndex }));
    });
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
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        if (!window.AppAPI || typeof AppAPI.translate !== 'function') throw new Error('Модуль Google Translate не загрузился.');
        return await AppAPI.translate(text, source, target);
      } catch (error) {
        lastError = error;
        if (attempt < 3) await sleep(700 * (attempt + 1));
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
    setStatus('Файл выбран. Можно начинать перевод.');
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
    try {
      const book = await readBook(selectedFile);
      const text = cleanText(book.text);
      if (!text) throw new Error('Не удалось извлечь текст из выбранной книги.');
      const parts = makeTranslationParts(text);
      const total = parts.filter(part => typeof part === 'object').length;
      let completed = 0;
      let output = '';
      const source = $('sourceLang').value;
      const target = $('targetLang').value;
      for (const part of parts) {
        if (typeof part === 'string') {
          output += part;
          continue;
        }
        const translated = await translateChunk(part.text, source, target);
        output += translated;
        completed++;
        setProgress(completed, total, 'Перевожу книгу: часть ' + completed + ' из ' + total);
        if (completed < total) await sleep(180);
      }
      translatedText = output;
      translatedName = (book.title || 'book').replace(/[\\/:*?"<>|]+/g, '_') + '_' + target + '.txt';
      resultText.textContent = translatedText;
      resultMeta.textContent = 'Готово · ' + translatedText.length.toLocaleString('ru-RU') + ' символов · ' + total + ' частей';
      resultCard.hidden = false;
      setProgress(total, total, 'Перевод завершён');
      setStatus('Книга переведена. Проверьте результат и скачайте файл.');
    } catch (error) {
      console.error(error);
      setStatus(error.message || 'Произошла ошибка при обработке книги.', true);
    } finally {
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