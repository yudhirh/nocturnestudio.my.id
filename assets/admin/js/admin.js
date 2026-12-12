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
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeSidebar(); });

  const personaNames = { elegant: 'The Velvet Authority', sunshine: 'The Quiet Paradox', mysterious: 'The Mysterious One' };
  const categoryNames = { portrait: 'Portrait', fashion: 'Fashion', lifestyle: 'Lifestyle', editorial: 'Editorial', artwork: 'Artwork' };
  const toast = document.querySelector('#toast');
  let toastTimer;
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  // Media Library: filters, selection, detail editor and bulk actions.
  const grid = document.querySelector('#media-grid');
  if (grid?.dataset.backend === 'supabase') return;
  if (grid) {
    const search = document.querySelector('#media-search');
    const personaFilter = document.querySelector('#persona-filter');
    const categoryFilter = document.querySelector('#category-filter');
    const count = document.querySelector('#asset-count');
    const emptyFilter = document.querySelector('#empty-filter');
    const bulkToolbar = document.querySelector('#bulk-toolbar');
    const selectedCount = document.querySelector('#selected-count');
    const selectedIds = new Set();
    let activeCard = null;

    const cards = () => [...grid.querySelectorAll('.media-card')];
    const selectedCards = () => cards().filter(card => selectedIds.has(card.dataset.id));
    const updateCard = (card) => {
      const title = card.dataset.title || 'Untitled artwork';
      const persona = personaNames[card.dataset.persona] || 'Unassigned';
      const category = categoryNames[card.dataset.category] || 'Uncategorised';
      const titleNode = card.querySelector('.media-card-info strong');
      const metaNode = card.querySelector('.media-card-info > span');
      const statusNode = card.querySelector('.status-pill');
      const checkbox = card.querySelector('.media-select input');
      if (titleNode) titleNode.textContent = title;
      if (metaNode) metaNode.textContent = `${persona} · ${category}`;
      if (statusNode) {
        statusNode.textContent = card.dataset.status === 'published' ? 'Published' : 'Draft';
        statusNode.className = `status-pill status-${card.dataset.status}`;
      }
      if (checkbox) checkbox.checked = selectedIds.has(card.dataset.id);
      card.classList.toggle('is-selected', selectedIds.has(card.dataset.id));
      const openButton = card.querySelector('.media-open');
      if (openButton) openButton.setAttribute('aria-label', `View ${title} details`);
    };
    function updateBulkToolbar() {
      const total = selectedIds.size;
      bulkToolbar.hidden = total === 0;
      selectedCount.textContent = String(total);
      cards().forEach(updateCard);
    }
    function filterMedia() {
      const query = (search?.value || '').trim().toLowerCase();
      const persona = personaFilter?.value || 'all';
      const category = categoryFilter?.value || 'all';
      let visible = 0;
      cards().forEach(card => {
        const matches = (card.dataset.title || '').toLowerCase().includes(query)
          && (persona === 'all' || card.dataset.persona === persona)
          && (category === 'all' || card.dataset.category === category);
        card.hidden = !matches;
        if (matches) visible += 1;
      });
      count.textContent = `${visible} of ${cards().length} visual references`;
      emptyFilter.hidden = visible !== 0;
    }
    search?.addEventListener('input', filterMedia);
    personaFilter?.addEventListener('change', filterMedia);
    categoryFilter?.addEventListener('change', filterMedia);

    const detailDialog = document.querySelector('#asset-detail-dialog');
    const detailImage = document.querySelector('#detail-image');
    const detailForm = document.querySelector('#detail-form');
    const detailName = document.querySelector('#detail-name');
    const detailPersona = document.querySelector('#detail-persona');
    const detailCategory = document.querySelector('#detail-category');
    const detailStatus = document.querySelector('#detail-status');
    const detailDescription = document.querySelector('#detail-description');
    function openDetails(card) {
      activeCard = card;
      const image = card.querySelector('.media-thumb img');
      detailDialog.dataset.assetId = card.dataset.id;
      document.querySelector('#detail-title').textContent = card.dataset.title || 'Artwork details.';
      const detailPreview = document.querySelector('.detail-preview');
      detailImage.hidden = Boolean(image?.hidden);
      detailPreview.classList.toggle('is-image-missing', Boolean(image?.hidden));
      if (image && !image.hidden) detailImage.src = image.dataset.originalSrc || image.src;
      detailImage.alt = image?.alt || card.dataset.title || 'Artwork';
      document.querySelector('#detail-file-label').textContent = card.dataset.source || 'Existing visual reference';
      detailName.value = card.dataset.title || '';
      detailPersona.value = card.dataset.persona || 'elegant';
      detailCategory.value = card.dataset.category || 'portrait';
      detailStatus.value = card.dataset.status || 'draft';
      detailDescription.value = card.dataset.description || '';
      detailDialog.showModal();
    }
    grid.addEventListener('click', (event) => {
      const checkbox = event.target.closest('.media-select input');
      if (checkbox) {
        const card = checkbox.closest('.media-card');
        if (checkbox.checked) selectedIds.add(card.dataset.id); else selectedIds.delete(card.dataset.id);
        updateBulkToolbar();
        return;
      }
      const openButton = event.target.closest('.media-open');
      if (openButton) openDetails(openButton.closest('.media-card'));
    });
    detailImage?.addEventListener('error', () => {
      detailImage.hidden = true;
      document.querySelector('.detail-preview')?.classList.add('is-image-missing');
    }, { once: true });
    document.querySelector('#close-detail')?.addEventListener('click', () => detailDialog.close());
    detailForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeCard) return;
      activeCard.dataset.title = detailName.value.trim();
      activeCard.dataset.persona = detailPersona.value;
      activeCard.dataset.category = detailCategory.value;
      activeCard.dataset.status = detailStatus.value;
      activeCard.dataset.description = detailDescription.value.trim();
      updateCard(activeCard);
      filterMedia();
      detailDialog.close();
      showToast('Artwork details updated in this local prototype.');
    });
    document.querySelector('#detail-delete')?.addEventListener('click', () => {
      if (!activeCard || !window.confirm(`Delete “${activeCard.dataset.title}” from this local prototype?`)) return;
      selectedIds.delete(activeCard.dataset.id);
      activeCard.remove();
      activeCard = null;
      detailDialog.close();
      filterMedia();
      updateBulkToolbar();
      showToast('Artwork removed from the local prototype.');
    });

    document.querySelector('#clear-selected')?.addEventListener('click', () => {
      selectedIds.clear();
      updateBulkToolbar();
    });
    document.querySelector('#apply-bulk')?.addEventListener('click', () => {
      const targets = selectedCards();
      if (!targets.length) return;
      const persona = document.querySelector('#bulk-persona').value;
      const category = document.querySelector('#bulk-category').value;
      const status = document.querySelector('#bulk-status').value;
      if (!persona && !category && !status) { showToast('Choose at least one bulk change.'); return; }
      targets.forEach(card => {
        if (persona) card.dataset.persona = persona;
        if (category) card.dataset.category = category;
        if (status) card.dataset.status = status;
        updateCard(card);
      });
      document.querySelector('#bulk-persona').value = '';
      document.querySelector('#bulk-category').value = '';
      document.querySelector('#bulk-status').value = '';
      filterMedia();
      showToast(`${targets.length} selected asset(s) updated locally.`);
    });
    document.querySelector('#delete-selected')?.addEventListener('click', () => {
      const targets = selectedCards();
      if (!targets.length || !window.confirm(`Remove ${targets.length} selected asset(s) from this local prototype?`)) return;
      targets.forEach(card => card.remove());
      selectedIds.clear();
      filterMedia();
      updateBulkToolbar();
      showToast(`${targets.length} asset(s) removed from the local prototype.`);
    });
    cards().forEach(card => {
      const image = card.querySelector('.media-thumb img');
      if (image) {
        image.dataset.originalSrc = image.src;
        image.addEventListener('error', () => {
          image.hidden = true;
          image.closest('.media-thumb')?.classList.add('is-image-missing');
        }, { once: true });
      }
      updateCard(card);
    });
    filterMedia();
  }

  // Upload queue prototype: local previews and metadata assignment only.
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
  let selectedFiles = [];
  let nextId = 1;
  const formatBytes = (bytes) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  function makeSelect(label, value, options, onChange) {
    const wrapper = document.createElement('div'); wrapper.className = 'queue-assignment';
    const caption = document.createElement('label'); caption.textContent = label;
    const select = document.createElement('select'); select.setAttribute('aria-label', label);
    Object.entries(options).forEach(([key, text]) => { const option = document.createElement('option'); option.value = key; option.textContent = text; select.append(option); });
    select.value = value; select.addEventListener('change', () => onChange(select.value)); wrapper.append(caption, select); return wrapper;
  }
  function renderQueue() {
    queue.replaceChildren();
    queueCount.textContent = `${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}`;
    previewButton.disabled = selectedFiles.length === 0;
    applyDefaultsButton.disabled = selectedFiles.length === 0;
    if (!selectedFiles.length) { const empty = document.createElement('p'); empty.className = 'queue-empty'; empty.textContent = 'No files selected yet.'; queue.append(empty); return; }
    selectedFiles.forEach(item => {
      const row = document.createElement('div'); row.className = 'queue-item';
      const image = document.createElement('img'); image.alt = ''; image.src = item.previewUrl;
      const details = document.createElement('span'); details.className = 'queue-file';
      const name = document.createElement('strong'); name.textContent = item.file.name;
      const size = document.createElement('small'); size.textContent = formatBytes(item.file.size); details.append(name, size);
      const personaSelect = makeSelect('Persona', item.persona, personaNames, value => { item.persona = value; });
      const categorySelect = makeSelect('Category', item.category, categoryNames, value => { item.category = value; });
      const remove = document.createElement('button'); remove.className = 'queue-remove'; remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${item.file.name}`); remove.textContent = '×';
      remove.addEventListener('click', () => { URL.revokeObjectURL(item.previewUrl); selectedFiles = selectedFiles.filter(candidate => candidate.id !== item.id); renderQueue(); });
      row.append(image, details, personaSelect, categorySelect, remove); queue.append(row);
    });
  }
  function addFiles(fileList) {
    const incoming = [...fileList];
    const accepted = incoming.filter(file => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type));
    const rejected = incoming.length - accepted.length;
    const tooLarge = accepted.filter(file => file.size > 15 * 1024 * 1024);
    const valid = accepted.filter(file => file.size <= 15 * 1024 * 1024);
    const existingKeys = new Set(selectedFiles.map(item => `${item.file.name}:${item.file.size}:${item.file.lastModified}`));
    let duplicates = 0;
    valid.forEach(file => {
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      if (existingKeys.has(key)) { duplicates += 1; return; }
      existingKeys.add(key);
      selectedFiles.push({ id: nextId++, file, previewUrl: URL.createObjectURL(file), persona: personaDefault.value, category: categoryDefault.value });
    });
    renderQueue();
    const messages = [];
    if (rejected) messages.push(`${rejected} unsupported file(s) skipped`);
    if (tooLarge.length) messages.push(`${tooLarge.length} file(s) exceed the 15 MB prototype limit`);
    if (duplicates) messages.push(`${duplicates} duplicate selection(s) skipped`);
    feedback.textContent = messages.length ? `${messages.join('. ')}. Valid files inherit the current defaults.` : 'New files inherit the current defaults. You can override persona or category on each file.';
  }
  openUpload?.addEventListener('click', () => dialog.showModal());
  dropzone.addEventListener('click', event => { if (event.target !== fileInput) fileInput.click(); });
  dropzone.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
  ['dragenter', 'dragover'].forEach(name => dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.add('is-dragging'); }));
  ['dragleave', 'drop'].forEach(name => dropzone.addEventListener(name, event => { event.preventDefault(); dropzone.classList.remove('is-dragging'); }));
  dropzone.addEventListener('drop', event => addFiles(event.dataTransfer.files));
  applyDefaultsButton.addEventListener('click', () => {
    selectedFiles.forEach(item => { item.persona = personaDefault.value; item.category = categoryDefault.value; });
    renderQueue(); feedback.textContent = `Default persona and category applied to all ${selectedFiles.length} selected files. You can still customize individual files.`; showToast('Batch defaults applied to all selected files.');
  });
  clearButton.addEventListener('click', () => {
    selectedFiles.forEach(item => URL.revokeObjectURL(item.previewUrl)); selectedFiles = []; renderQueue(); feedback.textContent = 'Selection cleared. No files were uploaded.';
  });
  previewButton.addEventListener('click', () => {
    const summary = selectedFiles.reduce((groups, item) => { const key = `${personaNames[item.persona]} · ${categoryNames[item.category]}`; groups[key] = (groups[key] || 0) + 1; return groups; }, {});
    const breakdown = Object.entries(summary).map(([label, total]) => `${total} ${total === 1 ? 'file' : 'files'}: ${label}`).join(' | ');
    feedback.textContent = `Batch review: ${selectedFiles.length} file(s). ${breakdown}. Local preview only; nothing has been uploaded or published.`;
    showToast('Batch assignments reviewed. No files were uploaded to R2.');
  });
  dialog.addEventListener('close', () => { selectedFiles.forEach(item => URL.revokeObjectURL(item.previewUrl)); selectedFiles = []; renderQueue(); });
})();
