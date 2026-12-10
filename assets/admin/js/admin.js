(() => {
  const sidebar = document.querySelector('#sidebar');
  const menuToggle = document.querySelector('#menu-toggle');
  const scrim = document.querySelector('#sidebar-scrim');

  function closeSidebar() {
    sidebar?.classList.remove('is-open');
    scrim?.classList.remove('is-visible');
    menuToggle?.setAttribute('aria-expanded', 'false');
  }

  menuToggle?.addEventListener('click', () => {
    const open = !sidebar.classList.contains('is-open');
    sidebar.classList.toggle('is-open', open);
    scrim?.classList.toggle('is-visible', open);
    menuToggle.setAttribute('aria-expanded', String(open));
  });
  scrim?.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSidebar();
  });

  const search = document.querySelector('#media-search');
  const personaFilter = document.querySelector('#persona-filter');
  const categoryFilter = document.querySelector('#category-filter');
  const mediaCards = [...document.querySelectorAll('.media-card')];
  const count = document.querySelector('#asset-count');
  const emptyFilter = document.querySelector('#empty-filter');

  function filterMedia() {
    if (!mediaCards.length) return;
    const query = (search?.value || '').trim().toLowerCase();
    const persona = personaFilter?.value || 'all';
    const category = categoryFilter?.value || 'all';
    let visible = 0;
    mediaCards.forEach((card) => {
      const matches = card.dataset.title.toLowerCase().includes(query)
        && (persona === 'all' || card.dataset.persona === persona)
        && (category === 'all' || card.dataset.category === category);
      card.hidden = !matches;
      if (matches) visible += 1;
    });
    count.textContent = `${visible} of ${mediaCards.length} visual references`;
    emptyFilter.hidden = visible !== 0;
  }
  search?.addEventListener('input', filterMedia);
  personaFilter?.addEventListener('change', filterMedia);
  categoryFilter?.addEventListener('change', filterMedia);

  const dialog = document.querySelector('#upload-dialog');
  if (!dialog) return;
  const openUpload = document.querySelector('#open-upload');
  const dropzone = document.querySelector('#dropzone');
  const fileInput = document.querySelector('#file-input');
  const queue = document.querySelector('#upload-queue');
  const queueCount = document.querySelector('#queue-count');
  const previewButton = document.querySelector('#preview-files');
  const clearButton = document.querySelector('#clear-files');
  const applyDefaultsButton = document.querySelector('#apply-defaults');
  const personaDefault = document.querySelector('#upload-persona');
  const categoryDefault = document.querySelector('#upload-category');
  const feedback = document.querySelector('#upload-feedback');
  const toast = document.querySelector('#toast');
  let selectedFiles = [];
  let nextId = 1;
  let toastTimer;

  const personaNames = {
    elegant: 'The Elegant One',
    sunshine: 'The Sunshine Girl',
    mysterious: 'The Mysterious One'
  };
  const categoryNames = {
    portrait: 'Portrait', fashion: 'Fashion', lifestyle: 'Lifestyle',
    editorial: 'Editorial', artwork: 'Artwork'
  };

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  function formatBytes(bytes) {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function makeSelect(label, value, options, onChange) {
    const wrapper = document.createElement('div');
    wrapper.className = 'queue-assignment';
    const caption = document.createElement('label');
    caption.textContent = label;
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    Object.entries(options).forEach(([key, text]) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = text;
      select.append(option);
    });
    select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    wrapper.append(caption, select);
    return wrapper;
  }

  function renderQueue() {
    queue.replaceChildren();
    queueCount.textContent = `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}`;
    previewButton.disabled = selectedFiles.length === 0;
    applyDefaultsButton.disabled = selectedFiles.length === 0;

    if (!selectedFiles.length) {
      const empty = document.createElement('p');
      empty.className = 'queue-empty';
      empty.textContent = 'No files selected yet.';
      queue.append(empty);
      return;
    }

    selectedFiles.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'queue-item';
      const image = document.createElement('img');
      image.alt = '';
      image.src = item.previewUrl;
      image.dataset.previewUrl = item.previewUrl;

      const details = document.createElement('span');
      details.className = 'queue-file';
      const name = document.createElement('strong');
      name.textContent = item.file.name;
      const size = document.createElement('small');
      size.textContent = formatBytes(item.file.size);
      details.append(name, size);

      const personaSelect = makeSelect('Persona', item.persona, personaNames, (value) => {
        item.persona = value;
      });
      const categorySelect = makeSelect('Category', item.category, categoryNames, (value) => {
        item.category = value;
      });

      const remove = document.createElement('button');
      remove.className = 'queue-remove';
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${item.file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        URL.revokeObjectURL(item.previewUrl);
        selectedFiles = selectedFiles.filter((candidate) => candidate.id !== item.id);
        renderQueue();
      });
      row.append(image, details, personaSelect, categorySelect, remove);
      queue.append(row);
    });
  }

  function addFiles(fileList) {
    const incoming = [...fileList];
    const accepted = incoming.filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));
    const rejected = incoming.length - accepted.length;
    const tooLarge = accepted.filter((file) => file.size > 15 * 1024 * 1024);
    const valid = accepted.filter((file) => file.size <= 15 * 1024 * 1024);
    const existingKeys = new Set(selectedFiles.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`));
    let duplicates = 0;

    valid.forEach((file) => {
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existingKeys.has(key)) {
        duplicates += 1;
        return;
      }
      existingKeys.add(key);
      selectedFiles.push({
        id: nextId++,
        file,
        previewUrl: URL.createObjectURL(file),
        persona: personaDefault.value,
        category: categoryDefault.value
      });
    });

    renderQueue();
    const messages = [];
    if (rejected) messages.push(`${rejected} unsupported file(s) skipped`);
    if (tooLarge.length) messages.push(`${tooLarge.length} file(s) exceed the 15 MB prototype limit`);
    if (duplicates) messages.push(`${duplicates} duplicate selection(s) skipped`);
    feedback.textContent = messages.length
      ? `${messages.join('. ')}. Valid files inherit the current default persona and category.`
      : 'New files inherit the current defaults. You can override persona or category on each file.';
  }

  openUpload?.addEventListener('click', () => dialog.showModal());
  dropzone.addEventListener('click', (event) => {
    if (event.target !== fileInput) fileInput.click();
  });
  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', () => {
    addFiles(fileInput.files);
    fileInput.value = '';
  });
  ['dragenter', 'dragover'].forEach((name) => dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.add('is-dragging');
  }));
  ['dragleave', 'drop'].forEach((name) => dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-dragging');
  }));
  dropzone.addEventListener('drop', (event) => addFiles(event.dataTransfer.files));

  applyDefaultsButton.addEventListener('click', () => {
    selectedFiles.forEach((item) => {
      item.persona = personaDefault.value;
      item.category = categoryDefault.value;
    });
    renderQueue();
    feedback.textContent = `Default persona and category applied to all ${selectedFiles.length} selected files. You can still customize individual files.`;
    showToast('Batch defaults applied to all selected files.');
  });

  clearButton.addEventListener('click', () => {
    selectedFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    selectedFiles = [];
    renderQueue();
    feedback.textContent = 'Selection cleared. No files were uploaded.';
  });

  previewButton.addEventListener('click', () => {
    const summary = selectedFiles.reduce((groups, item) => {
      const key = `${personaNames[item.persona]} · ${categoryNames[item.category]}`;
      groups[key] = (groups[key] || 0) + 1;
      return groups;
    }, {});
    const breakdown = Object.entries(summary).map(([label, total]) => `${total} ${total === 1 ? 'file' : 'files'}: ${label}`).join(' | ');
    feedback.textContent = `Batch review: ${selectedFiles.length} file(s). ${breakdown}. Local preview only; nothing has been uploaded or published.`;
    showToast('Batch assignments reviewed. No files were uploaded to R2.');
  });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'cancel') closeSidebar();
  });
})();
