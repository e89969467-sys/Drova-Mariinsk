(() => {
  'use strict';

  const phone = '+79617096565';
  const bucket = 'product-images';
  const config = window.DROVA_SUPABASE || {};
  const configured = Boolean(config.url && config.anonKey && !config.url.includes('YOUR_') && !config.anonKey.includes('YOUR_'));
  const supabase = configured && window.supabase?.createClient
    ? window.supabase.createClient(config.url, config.anonKey)
    : null;
  const defaults = [
    { id: 'kamaz-bereza', name: 'КамАЗ берёзовых дров', tag: 'БЕРЁЗА · БОЛЬШОЙ ОБЪЁМ', description: 'Берёзовые дрова с доставкой по Мариинску. Удобно запастись на сезон.', price: 19000, images: ['https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=900&q=82'] },
    { id: 'gazel-bereza', name: 'Газель берёзовых дров', tag: 'БЕРЁЗА · ПО ГОРОДУ', description: 'Компактная доставка берёзовых дров для дома, дачи или бани.', price: 8000, images: ['https://images.unsplash.com/photo-1504851149312-7a075b496cc7?auto=format&fit=crop&w=900&q=82'] },
    { id: 'gazel-hvoya', name: 'Хвойные дрова', tag: 'ХВОЙНЫЕ · ПО ГОРОДУ', description: 'Хвойные дрова с доставкой. Позвоните, чтобы уточнить удобный объём.', price: 6000, images: ['assets/drova-hvoya-1.jpg', 'assets/drova-hvoya-2.jpg', 'assets/drova-hvoya-3.jpg'] }
  ];

  const grid = document.querySelector('#product-grid');
  const dialog = document.querySelector('#admin-dialog');
  const authDialog = document.querySelector('#auth-dialog');
  const authForm = document.querySelector('#auth-form');
  const adminProducts = document.querySelector('#admin-products');
  const status = document.querySelector('#save-status');
  const authError = document.querySelector('#auth-error');
  const currentPassword = document.querySelector('#current-password');
  const newPassword = document.querySelector('#new-password');
  const confirmPassword = document.querySelector('#confirm-password');
  let products = defaults.map((product, sort_order) => ({ ...product, sort_order }));
  let draft = [];
  let session = null;
  let realtimeChannel = null;
  let authMode = 'login';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function showStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('status-error', isError);
  }

  function renderCatalog() {
    grid.innerHTML = products.map((product) => {
      const images = Array.isArray(product.images) && product.images.length ? product.images : [''];
      return `<article class="product-card">
        <div class="product-photo">
          <img src="${escapeHtml(images[0])}" alt="${escapeHtml(product.name)} — фото 1" loading="lazy" />
          ${images.length > 1 ? `<button class="gallery-arrow gallery-prev" type="button" data-gallery="-1" aria-label="Предыдущее фото">‹</button><span class="gallery-count">1 / ${images.length}</span><button class="gallery-arrow gallery-next" type="button" data-gallery="1" aria-label="Следующее фото">›</button>` : ''}
          <span class="product-tag">${escapeHtml(product.tag || 'ДРОВА С ДОСТАВКОЙ')}</span>
        </div>
        <div class="product-body"><h3>${escapeHtml(product.name)}</h3>
          <p class="product-description">${escapeHtml(product.description || '')}</p>
          <div class="product-bottom"><div class="price">${Number(product.price || 0).toLocaleString('ru-RU')} ₽<small>доставка по Мариинску</small></div>
            <a class="order-link" href="tel:${phone}" aria-label="Заказать: ${escapeHtml(product.name)}">Позвонить ↗</a>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  async function refreshCatalog() {
    if (!supabase) return;
    const { data, error } = await supabase.from('products').select('*').order('sort_order');
    if (error) {
      console.error('Не удалось загрузить каталог:', error.message);
      return;
    }
    products = data.map((product) => ({ ...product, images: Array.isArray(product.images) ? product.images : [] }));
    renderCatalog();
    if (dialog.open) renderAdmin();
  }

  async function isAllowedAdmin(currentSession) {
    if (!currentSession?.user?.id) return false;
    const { data, error } = await supabase.from('site_admins')
      .select('user_id').eq('user_id', currentSession.user.id).maybeSingle();
    return !error && Boolean(data);
  }

  function renderAdmin() {
    adminProducts.innerHTML = draft.map((product, index) => `
      <section class="admin-item" data-index="${index}">
        <h3>Позиция ${index + 1}</h3>
        <label>Название<input data-field="name" value="${escapeHtml(product.name)}" maxlength="80" /></label>
        <label>Цена, руб.<input data-field="price" type="number" min="0" step="100" value="${Number(product.price) || 0}" /></label>
        <label>Короткая плашка<input data-field="tag" value="${escapeHtml(product.tag || '')}" maxlength="48" /></label>
        <label>Описание<input data-field="description" value="${escapeHtml(product.description || '')}" maxlength="150" /></label>
        <label class="file-field">Фотографии (ссылки, каждая с новой строки)<textarea data-field="images" rows="3">${escapeHtml((product.images || []).join('\n'))}</textarea></label>
        <label class="file-field">Добавить фото в облачное хранилище<input data-image-file type="file" accept="image/*" multiple /></label>
        <button class="remove-product" type="button" data-remove="${index}">Удалить позицию</button>
      </section>`).join('');
  }

  function readDraftFields() {
    adminProducts.querySelectorAll('.admin-item').forEach((card) => {
      const product = draft[Number(card.dataset.index)];
      if (!product) return;
      card.querySelectorAll('[data-field]').forEach((input) => {
        const field = input.dataset.field;
        if (field === 'price') product.price = Math.max(0, Number(input.value) || 0);
        else if (field === 'images') product.images = input.value.split('\n').map((url) => url.trim()).filter(Boolean);
        else product[field] = input.value.trim();
      });
    });
  }

  function openAuth(mode = 'login') {
    if (!supabase) {
      authError.textContent = 'Сначала подключите Supabase: заполните config.js и выполните supabase-setup.sql. Инструкция — в README.md.';
      authDialog.showModal();
      authForm.querySelectorAll('label, .auth-actions').forEach((element) => { element.hidden = true; });
      return;
    }
    authMode = mode;
    authError.textContent = '';
    authForm.querySelectorAll('label, .auth-actions').forEach((element) => { element.hidden = false; });
    document.querySelector('#email-wrap').hidden = mode !== 'login';
    document.querySelector('#current-password-wrap').hidden = mode !== 'login';
    document.querySelector('#new-password-wrap').hidden = mode !== 'change';
    document.querySelector('#confirm-password-wrap').hidden = mode !== 'change';
    document.querySelector('#auth-title').textContent = mode === 'login' ? 'Вход администратора' : 'Изменение пароля';
    document.querySelector('#auth-hint').textContent = mode === 'login' ? 'Войдите по учётной записи администратора.' : 'Введите новый пароль не короче 8 символов.';
    document.querySelector('#auth-submit').textContent = mode === 'login' ? 'Войти' : 'Сменить пароль';
    authForm.reset();
    authDialog.showModal();
    (mode === 'login' ? document.querySelector('#auth-email') : newPassword).focus();
  }

  async function uploadImages(files, product) {
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      if (file.size > 8 * 1024 * 1024) throw new Error('Максимальный размер одной фотографии — 8 МБ.');
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
      const path = `${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      const { data } = supabase.storage.from(bucket).getPublicUrl(path);
      product.images.push(data.publicUrl);
    }
  }

  grid.addEventListener('click', (event) => {
    const button = event.target.closest('[data-gallery]');
    if (!button) return;
    const card = button.closest('.product-card');
    const product = products[Array.from(grid.children).indexOf(card)];
    if (!product?.images?.length) return;
    const image = card.querySelector('.product-photo img');
    const count = card.querySelector('.gallery-count');
    const index = (Number(card.dataset.imageIndex || 0) + Number(button.dataset.gallery) + product.images.length) % product.images.length;
    card.dataset.imageIndex = String(index);
    image.src = product.images[index];
    image.alt = `${product.name} — фото ${index + 1}`;
    count.textContent = `${index + 1} / ${product.images.length}`;
  });

  document.querySelector('#admin-open').addEventListener('click', async () => {
    if (!supabase) return openAuth();
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    if (!currentSession) return openAuth();
    if (!(await isAllowedAdmin(currentSession))) {
      openAuth();
      authError.textContent = 'У этой учётной записи нет прав администратора.';
      return;
    }
    session = currentSession;
    await openAdmin();
  });

  async function openAdmin() {
    if (!configured) return;
    await refreshCatalog();
    draft = products.map((product) => ({ ...product, images: [...(product.images || [])] }));
    document.querySelector('#admin-user').textContent = `Вошли: ${session?.user?.email || ''}`;
    renderAdmin();
    showStatus('');
    dialog.showModal();
  }

  authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabase) return;
    authError.textContent = '';
    const submit = document.querySelector('#auth-submit');
    submit.disabled = true;
    try {
      if (authMode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: document.querySelector('#auth-email').value.trim(),
          password: currentPassword.value
        });
        if (error) throw error;
        if (!(await isAllowedAdmin(data.session))) {
          await supabase.auth.signOut();
          throw new Error('У этой учётной записи нет прав администратора.');
        }
        session = data.session;
        authDialog.close();
        await openAdmin();
      } else {
        if (newPassword.value.length < 8 || newPassword.value !== confirmPassword.value) {
          throw new Error(newPassword.value.length < 8 ? 'Пароль должен содержать минимум 8 символов.' : 'Пароли не совпадают.');
        }
        const { error } = await supabase.auth.updateUser({ password: newPassword.value });
        if (error) throw error;
        authDialog.close();
        if (!dialog.open) await openAdmin();
        showStatus('Пароль изменён.');
      }
    } catch (error) {
      authError.textContent = error.message || 'Не удалось выполнить вход.';
    } finally {
      submit.disabled = false;
    }
  });

  adminProducts.addEventListener('input', (event) => {
    const card = event.target.closest('.admin-item');
    const product = card && draft[Number(card.dataset.index)];
    const field = event.target.dataset.field;
    if (!product || !field) return;
    if (field === 'price') product.price = Math.max(0, Number(event.target.value) || 0);
    else if (field === 'images') product.images = event.target.value.split('\n').map((url) => url.trim()).filter(Boolean);
    else product[field] = event.target.value;
  });

  adminProducts.addEventListener('change', async (event) => {
    if (!event.target.matches('[data-image-file]') || !event.target.files.length) return;
    const card = event.target.closest('.admin-item');
    const product = draft[Number(card.dataset.index)];
    try {
      showStatus('Загружаю фотографии…');
      await uploadImages(Array.from(event.target.files), product);
      card.querySelector('[data-field="images"]').value = product.images.join('\n');
      showStatus('Фото загружены. Сохраните изменения, чтобы показать их посетителям.');
    } catch (error) {
      showStatus(error.message || 'Не удалось загрузить фотографии.', true);
    }
  });

  adminProducts.addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove]');
    if (!button) return;
    readDraftFields();
    draft.splice(Number(button.dataset.remove), 1);
    renderAdmin();
  });

  document.querySelector('#add-product').addEventListener('click', () => {
    readDraftFields();
    draft.push({ id: crypto.randomUUID(), name: 'Новые дрова', tag: 'ДРОВА С ДОСТАВКОЙ', description: 'Добавьте описание товара.', price: 0, images: [], sort_order: draft.length });
    renderAdmin();
    adminProducts.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  document.querySelector('#save-products').addEventListener('click', async () => {
    readDraftFields();
    if (draft.some((product) => !product.name.trim())) return showStatus('У каждой позиции должно быть название.', true);
    const saveButton = document.querySelector('#save-products');
    saveButton.disabled = true;
    try {
      showStatus('Сохраняю каталог…');
      const rows = draft.map((product, sort_order) => ({
        id: product.id,
        name: product.name.trim(),
        tag: product.tag.trim(),
        description: product.description.trim(),
        price: Math.max(0, Math.round(Number(product.price) || 0)),
        images: product.images.filter(Boolean),
        sort_order
      }));
      if (rows.length) {
        const { error } = await supabase.from('products').upsert(rows, { onConflict: 'id' });
        if (error) throw error;
      }
      const deleteQuery = supabase.from('products').delete();
      const { error: deleteError } = rows.length
        ? await deleteQuery.not('id', 'in', `(${rows.map((row) => `"${row.id}"`).join(',')})`)
        : await deleteQuery.neq('id', '');
      if (deleteError) throw deleteError;
      await refreshCatalog();
      draft = products.map((product) => ({ ...product, images: [...product.images] }));
      renderAdmin();
      showStatus('Сохранено. Обновлённый каталог уже виден всем посетителям.');
    } catch (error) {
      showStatus(`${error.message || 'Не удалось сохранить каталог.'} Проверьте SQL-настройку и права администратора.`, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  document.querySelector('#change-password').addEventListener('click', () => openAuth('change'));
  document.querySelector('#admin-logout').addEventListener('click', async () => {
    await supabase?.auth.signOut();
    session = null;
    dialog.close();
  });
  document.querySelector('#auth-cancel').addEventListener('click', () => authDialog.close());
  document.querySelector('.auth-dialog .dialog-close-row .icon-button').addEventListener('click', () => authDialog.close());
  document.querySelector('.admin-dialog:not(.auth-dialog) .dialog-close-row .icon-button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  authDialog.addEventListener('click', (event) => { if (event.target === authDialog) authDialog.close(); });

  if (supabase) {
    refreshCatalog();
    realtimeChannel = supabase.channel('public-products')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, refreshCatalog)
      .subscribe();
    supabase.auth.onAuthStateChange((_event, nextSession) => { session = nextSession; });
  }

  renderCatalog();
})();
