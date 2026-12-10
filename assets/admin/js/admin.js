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
  const feedback = document.querySelector('#upload-feedback');
  const toast = document.querySelector('#toast');
  let selectedFiles = [];
  let toastTimer;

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

  function renderQueue() {
    queue.replaceChildren();
    queueCount.textContent = `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}`;
    previewButton.disabled = selectedFiles.length === 0;
    if (!selectedFiles.length) {
      const empty = document.createElement('p');
      empty.className = 'queue-empty';
      empty.textContent = 'No files selected yet.';
      queue.append(empty);
      return;
    }
    selectedFiles.forEach((file, index) => {
      const row = document.createElement('div');
      row.className = 'queue-item';
      const image = document.createElement('img');
      image.alt = '';
      image.src = URL.createObjectURL(file);
      const details = document.createElement('span');
      details.className = 'queue-file';
      const name = document.createElement('strong');
      name.textContent = file.name;
      const size = document.createElement('small');
      size.textContent = formatBytes(file.size);
      details.append(name, size);
      const remove = document.createElement('button');
      remove.className = 'queue-remove';
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        URL.revokeObjectURL(image.src);
        selectedFiles.splice(index, 1);
        renderQueue();
      });
      row.append(image, details, remove);
      queue.append(row);
    });
  }

  function addFiles(fileList) {
    const accepted = [...fileList].filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));
    const rejected = fileList.length - accepted.length;
    const tooLarge = accepted.filter((file) => file.size > 15 * 1024 * 1024);
    const valid = accepted.filter((file) => file.size <= 15 * 1024 * 1024);
    selectedFiles = [...selectedFiles, ...valid];
    renderQueue();
    const messages = [];
    if (rejected) messages.push(`${rejected} unsupported file(s) skipped`);
    if (tooLarge.length) messages.push(`${tooLarge.length} file(s) exceed the 15 MB prototype limit`);
    feedback.textContent = messages.length ? messages.join('. ') + '.' : 'Files selected for local preview only. No upload has occurred.';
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
  clearButton.addEventListener('click', () => {
    selectedFiles = [];
    renderQueue();
    feedback.textContent = 'Selection cleared. No files were uploaded.';
  });
  previewButton.addEventListener('click', () => {
    const persona = document.querySelector('#upload-persona').selectedOptions[0].textContent;
    const category = document.querySelector('#upload-category').selectedOptions[0].textContent;
    feedback.textContent = `${selectedFiles.length} file(s) selected for ${persona} · ${category}. This is a local preview only; R2 upload and publishing are not connected.`;
    showToast('Local preview prepared. No files were uploaded to R2.');
  });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'cancel') closeSidebar();
  });
})();
