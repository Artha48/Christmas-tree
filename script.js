const photoInput = document.querySelector('#photo-input');
const photoTree = document.querySelector('#photo-tree');
const treeStage = document.querySelector('#tree-stage');
const treeCarousel = document.querySelector('#tree-carousel');
const toast = document.querySelector('#toast');
const storageStatus = document.querySelector('#storage-status');
const backgroundAudio = document.querySelector('#background-audio');
const musicToggle = document.querySelector('#music-toggle');
const rotateToggle = document.querySelector('#rotate-toggle');
const photoPreview = document.querySelector('#photo-preview');
const previewImage = document.querySelector('#preview-image');
backgroundAudio.loop = true;
const userPausedAudioKey = 'christmas-tree-audio-paused';
let userPausedAudio = false;
try {
  userPausedAudio = localStorage.getItem(userPausedAudioKey) === 'true';
} catch {
  // Storage may be disabled; playback controls still work for this visit.
}

function syncMusicButton() {
  const isPlaying = !backgroundAudio.paused;
  musicToggle.setAttribute('aria-pressed', String(isPlaying));
  musicToggle.setAttribute('aria-label', isPlaying ? 'Matikan backsound' : 'Nyalakan backsound');
  musicToggle.classList.toggle('is-muted', !isPlaying);
}

syncMusicButton();

async function tryStartBackgroundAudio() {
  if (userPausedAudio || !backgroundAudio.paused) return;
  try {
    await backgroundAudio.play();
  } catch {
    // Browsers may block audible autoplay until the visitor interacts with the page.
  }
  syncMusicButton();
}

if (!userPausedAudio) void tryStartBackgroundAudio();

function getCurrentUserId() {
  const storageKey = 'christmas-tree-user-id';
  try {
    let userId = localStorage.getItem(storageKey);
    if (!userId) {
      userId = typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `user-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(storageKey, userId);
    }
    return userId;
  } catch {
    return `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

const currentUserId = getCurrentUserId();
let photoDatabasePromise;
let cloudClient = null;
let cloudUserId = null;
let cachedLocalPhotos = [];

function setStorageStatus(message, mode = 'local') {
  storageStatus.textContent = message;
  storageStatus.dataset.mode = mode;
}

function openPhotoDatabase() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB is unavailable'));
  if (!photoDatabasePromise) {
    photoDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('christmas-memory-tree', 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('photos')) {
          database.createObjectStore('photos', { keyPath: 'slotIndex' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open photo database'));
      request.onblocked = () => reject(new Error('Photo database upgrade is blocked'));
    });
  }
  return photoDatabasePromise;
}

async function localPhotoRequest(mode, operation) {
  const database = await openPhotoDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('photos', mode);
    const request = operation(transaction.objectStore('photos'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Photo storage request failed'));
    transaction.onabort = () => reject(transaction.error || new Error('Photo storage transaction failed'));
  });
}

function getLocalPhotos() {
  return localPhotoRequest('readonly', (store) => store.getAll());
}

function saveLocalPhoto(slotIndex, blob, fileName) {
  return localPhotoRequest('readwrite', (store) => store.put({
    slotIndex,
    blob,
    fileName,
    ownerId: currentUserId,
    savedAt: Date.now()
  }));
}

function deleteLocalPhoto(slotIndex) {
  return localPhotoRequest('readwrite', (store) => store.delete(slotIndex));
}

function hasSupabaseConfig() {
  const config = window.APP_CONFIG;
  return Boolean(
    window.supabase?.createClient
    && config?.supabaseUrl?.startsWith('https://')
    && config?.supabaseAnonKey
  );
}

const rings = [
  { count: 4, radius: 30, top: 88, size: 48 },
  { count: 6, radius: 46, top: 158, size: 52 },
  { count: 8, radius: 68, top: 228, size: 56 },
  { count: 10, radius: 98, top: 298, size: 60 },
  { count: 12, radius: 134, top: 368, size: 64 },
  { count: 14, radius: 176, top: 438, size: 68 },
  { count: 16, radius: 220, top: 508, size: 72 },
  { count: 18, radius: 266, top: 578, size: 76 }
];
const placeholderCount = rings.reduce((total, ring) => total + ring.count, 0);
const photos = Array(placeholderCount).fill(null);
let selectedIndex = null;
let rotation = 0;
let pointerId = null;
let pointerStartX = 0;
let rotationStart = 0;
let rotationSensitivity = 0.55;
let pointerMoved = false;
let suppressCardClick = false;
let autoRotate = false;
let autoRotateFrame = null;
let previousAutoRotateTime = 0;
let heicConverterPromise;
const scenes = [
  'linear-gradient(180deg, #182f3a 0%, #758d8c 51%, #d29d6e 52%, #633b38 100%)',
  'linear-gradient(180deg, #514454 0%, #d99a76 53%, #593b3d 54%, #211e2c 100%)',
  'linear-gradient(180deg, #283c37 0%, #a28a62 48%, #383932 49%, #171f1c 100%)',
  'linear-gradient(180deg, #5b4755 0%, #e1b58a 52%, #835543 53%, #35242c 100%)',
  'linear-gradient(180deg, #283a4b 0%, #c28c76 55%, #64504a 56%, #242632 100%)',
  'linear-gradient(180deg, #34473d 0%, #abb58d 49%, #745d47 50%, #282923 100%)',
  'linear-gradient(180deg, #3c374f 0%, #dbad83 50%, #794d4a 51%, #292233 100%)',
  'linear-gradient(180deg, #273c49 0%, #d3a078 48%, #76634f 49%, #252b2b 100%)',
  'linear-gradient(180deg, #3c4540 0%, #a69b83 54%, #6f5750 55%, #2d272c 100%)',
  'linear-gradient(180deg, #4c3945 0%, #d2a580 51%, #69483f 52%, #302328 100%)',
  'linear-gradient(180deg, #273c43 0%, #c79576 48%, #615446 49%, #26252b 100%)',
  'linear-gradient(180deg, #484257 0%, #ddb18c 54%, #6c5551 55%, #292431 100%)',
  'linear-gradient(180deg, #32463d 0%, #c3a57d 50%, #78624a 51%, #292b24 100%)',
  'linear-gradient(180deg, #493c4b 0%, #d5a180 48%, #705345 49%, #30272e 100%)',
  'linear-gradient(180deg, #2e4149 0%, #b98d77 50%, #78634c 51%, #252a2c 100%)'
];
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2600);
}

function makeCloudPhoto(row) {
  const { data } = cloudClient.storage.from('tree-photos').getPublicUrl(row.file_path);
  return {
    id: row.id,
    name: row.file_name,
    url: data.publicUrl,
    ownerId: row.owner_id,
    storagePath: row.file_path,
    source: 'cloud'
  };
}

async function loadCloudPhotos(localItems = []) {
  const { data, error } = await cloudClient
    .from('tree_photos')
    .select('id, owner_id, slot_index, file_name, file_path, mime_type')
    .order('created_at', { ascending: true });
  if (error) throw error;

  photos.fill(null);
  data.forEach((row) => {
    if (row.slot_index >= 0 && row.slot_index < photos.length) {
      photos[row.slot_index] = makeCloudPhoto(row);
    }
  });

  localItems.forEach((item) => {
    if (photos[item.slotIndex] === null) {
      photos[item.slotIndex] = {
        name: item.fileName,
        url: URL.createObjectURL(item.blob),
        ownerId: currentUserId,
        source: 'local',
        localSlotIndex: item.slotIndex
      };
    }
  });
}

async function uploadCloudPhoto(blob, fileName, preferredSlot) {
  const extension = blob.type === 'image/png' ? 'png'
    : blob.type === 'image/webp' ? 'webp'
      : blob.type === 'image/gif' ? 'gif' : 'jpg';
  const mimeType = blob.type || 'image/jpeg';

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data: existingSlots, error: slotsError } = await cloudClient
      .from('tree_photos')
      .select('slot_index');
    if (slotsError) throw slotsError;
    const usedSlots = new Set(existingSlots.map((row) => row.slot_index));
    let slotIndex = attempt === 0 && !usedSlots.has(preferredSlot) ? preferredSlot : -1;
    if (slotIndex < 0) slotIndex = photos.findIndex((photo, index) => !usedSlots.has(index) && photo === null);
    if (slotIndex < 0) slotIndex = Array.from({ length: photos.length }, (_, index) => index).find((index) => !usedSlots.has(index)) ?? -1;
    if (slotIndex < 0) throw new Error('Semua bingkai telah terisi.');

    const filePath = `${cloudUserId}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await cloudClient.storage
      .from('tree-photos')
      .upload(filePath, blob, { contentType: mimeType, upsert: false });
    if (uploadError) throw uploadError;

    const { data: row, error: insertError } = await cloudClient
      .from('tree_photos')
      .insert({
        owner_id: cloudUserId,
        slot_index: slotIndex,
        file_name: fileName,
        file_path: filePath,
        mime_type: mimeType
      })
      .select('id, owner_id, slot_index, file_name, file_path, mime_type')
      .single();

    if (!insertError) return { slotIndex, photo: makeCloudPhoto(row) };

    await cloudClient.storage.from('tree-photos').remove([filePath]);
    if (!/unique|duplicate/i.test(insertError.message || '')) throw insertError;
  }

  throw new Error('Gagal mendapatkan bingkai foto yang kosong. Coba lagi.');
}

async function initializePhotoStorage() {
  let localItems = [];
  try {
    localItems = await getLocalPhotos();
    cachedLocalPhotos = localItems;
    localItems.forEach((item) => {
      if (item.slotIndex >= 0 && item.slotIndex < photos.length) {
        photos[item.slotIndex] = {
          name: item.fileName,
          url: URL.createObjectURL(item.blob),
          ownerId: currentUserId,
          source: 'local',
          localSlotIndex: item.slotIndex
        };
      }
    });
  } catch {
    setStorageStatus('Penyimpanan lokal tidak tersedia di browser ini.', 'warning');
  }

  if (!hasSupabaseConfig()) {
    setStorageStatus('Tersimpan di perangkat ini', 'local');
    renderTree();
    return;
  }

  setStorageStatus('Menghubungkan database foto…', 'syncing');
  try {
    cloudClient = window.supabase.createClient(
      window.APP_CONFIG.supabaseUrl,
      window.APP_CONFIG.supabaseAnonKey,
      { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true } }
    );

    const { data: sessionData, error: sessionError } = await cloudClient.auth.getSession();
    if (sessionError) throw sessionError;
    let user = sessionData.session?.user;
    if (!user) {
      const { data, error } = await cloudClient.auth.signInAnonymously();
      if (error) throw error;
      user = data.user;
    }
    if (!user) throw new Error('Supabase tidak memberikan identitas perangkat.');
    cloudUserId = user.id;

    const remainingLocalItems = [];
    for (const item of localItems) {
      try {
        const uploaded = await uploadCloudPhoto(item.blob, item.fileName, item.slotIndex);
        photos[uploaded.slotIndex] = uploaded.photo;
        await deleteLocalPhoto(item.slotIndex);
      } catch {
        remainingLocalItems.push(item);
      }
    }

    await loadCloudPhotos(remainingLocalItems);
    setStorageStatus('Foto tersinkron dan terlindungi per perangkat', 'cloud');
    cloudClient
      .channel('tree-photos-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tree_photos' }, () => {
        void getLocalPhotos()
          .then((items) => {
            cachedLocalPhotos = items;
            return loadCloudPhotos(cachedLocalPhotos);
          })
          .then(renderTree)
          .catch(() => {});
      })
      .subscribe();
  } catch (error) {
    console.error('Supabase photo database connection failed:', error);
    cloudClient = null;
    cloudUserId = null;
    const errorMessage = error?.message || '';
    if (/anonymous sign-ins are disabled/i.test(errorMessage)) {
      setStorageStatus('Aktifkan Anonymous Sign-Ins di Supabase', 'warning');
      showToast('Supabase: aktifkan Anonymous Sign-Ins di Authentication → Providers.');
    } else if (/permission denied|42501|row-level security|schema cache/i.test(errorMessage)) {
      setStorageStatus('Jalankan database.sql di Supabase SQL Editor', 'warning');
      showToast('Supabase belum memiliki tabel/izin. Jalankan database.sql di SQL Editor.');
    } else {
      setStorageStatus('Mode perangkat: database belum terhubung', 'warning');
      if (localItems.length === 0) showToast(`Database belum siap: ${errorMessage || 'periksa konfigurasi Supabase'}. Foto disimpan di perangkat ini.`);
    }
  }

  renderTree();
}

function renderTree() {
  photoTree.replaceChildren();
  let photoIndex = 0;

  rings.forEach((ring, ringIndex) => {
    for (let slot = 0; slot < ring.count; slot += 1) {
      const photo = photos[photoIndex];
      const card = document.createElement('div');
      card.className = `photo-card${photo ? ' has-photo' : ''}${photoIndex === selectedIndex ? ' is-selected' : ''}`;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      const offset = ringIndex % 2 ? 180 / ring.count : 0;
      const angle = (slot * 360) / ring.count + offset;
      card.style.setProperty('--angle', `${angle}deg`);
      card.style.setProperty('--radius', `${ring.radius}px`);
      card.style.setProperty('--top', `${ring.top}px`);
      card.style.setProperty('--card-size', `${ring.size}px`);
      card.style.setProperty('--delay', `${Math.min(photoIndex * 9, 500)}ms`);
      card.setAttribute('aria-label', photo ? `Lihat foto ${photo.name} pada bingkai ${photoIndex + 1}` : `Pilih bingkai ${photoIndex + 1} untuk menambahkan foto`);
      card.dataset.index = String(photoIndex);

      const photoWindow = document.createElement('span');
      photoWindow.className = 'photo-window';

      if (photo) {
        const image = document.createElement('img');
        image.src = photo.url;
        image.alt = photo.name ? `Kenangan: ${photo.name}` : 'Foto kenangan';
        photoWindow.append(image);

        if (isPhotoOwnedByCurrentUser(photo)) {
          const removeButton = document.createElement('button');
          removeButton.type = 'button';
          removeButton.className = 'remove-photo';
          removeButton.setAttribute('aria-label', `Hapus foto saya: ${photo.name}`);
          removeButton.textContent = '×';
          card.append(removeButton);
        }
      } else {
        const scene = document.createElement('span');
        scene.className = 'placeholder-scene';
        scene.style.setProperty('--scene', scenes[photoIndex % scenes.length]);
        scene.setAttribute('aria-hidden', 'true');
        photoWindow.append(scene);
      }

      card.append(photoWindow);
      photoTree.append(card);
      photoIndex += 1;
    }
  });
}

function isPhotoOwnedByCurrentUser(photo) {
  if (!photo) return false;
  return photo.source === 'cloud'
    ? Boolean(cloudUserId && photo.ownerId === cloudUserId)
    : photo.ownerId === currentUserId;
}

async function deletePhotoAt(index) {
  const photo = photos[index];
  if (!photo || !isPhotoOwnedByCurrentUser(photo)) {
    showToast('Foto dari perangkat lain tidak bisa dihapus di perangkat ini.');
    return;
  }

  try {
    if (photo.source === 'cloud') {
      const { error: rowError } = await cloudClient
        .from('tree_photos')
        .delete()
        .eq('id', photo.id)
        .eq('owner_id', cloudUserId);
      if (rowError) throw rowError;
      const { error: storageError } = await cloudClient.storage
        .from('tree-photos')
        .remove([photo.storagePath]);
      if (storageError) console.warn('Photo record removed; storage cleanup needs retry.', storageError);
    } else {
      await deleteLocalPhoto(photo.localSlotIndex ?? index);
    }
  } catch {
    showToast('Foto gagal dihapus. Periksa koneksi, lalu coba lagi.');
    return;
  }

  if (photo.url.startsWith('blob:')) URL.revokeObjectURL(photo.url);
  photos[index] = null;
  selectedIndex = index;
  renderTree();
  showToast('Foto milik perangkat ini sudah dihapus.');
}

function isHeicFile(file) {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf](?:-sequence)?$/i.test(file.type);
}

function loadHeicConverter() {
  if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
  if (!heicConverterPromise) {
    heicConverterPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
      script.onload = () => resolve(window.heic2any);
      script.onerror = () => reject(new Error('HEIC converter could not be loaded'));
      document.head.append(script);
    });
  }
  return heicConverterPromise;
}

async function addFile(fileList) {
  const selectedFiles = Array.from(fileList);
  const file = selectedFiles.find((selectedFile) => selectedFile.type.startsWith('image/') || isHeicFile(selectedFile));
  if (!file) {
    if (selectedFiles.length) showToast('Pilih satu file gambar untuk bingkai ini.');
    photoInput.value = '';
    return;
  }

  if (selectedIndex === null) {
    selectedIndex = photos.findIndex((photo) => photo === null);
    if (selectedIndex === -1) {
      showToast('Semua bingkai sudah terisi. Pilih polaroid untuk mengganti fotonya.');
      photoInput.value = '';
      return;
    }
  }

  let previewBlob = file;
  if (isHeicFile(file)) {
    try {
      const convertHeic = await loadHeicConverter();
      const converted = await convertHeic({ blob: file, toType: 'image/jpeg', quality: 0.9 });
      previewBlob = Array.isArray(converted) ? converted[0] : converted;
    } catch {
      showToast('Foto HEIC gagal diproses. Pastikan koneksi internet tersedia, lalu coba lagi.');
      photoInput.value = '';
      return;
    }
  }

  let photo;
  if (cloudClient && cloudUserId) {
    try {
      const uploaded = await uploadCloudPhoto(previewBlob, file.name, selectedIndex);
      selectedIndex = uploaded.slotIndex;
      photo = uploaded.photo;
      setStorageStatus('Foto tersinkron dan terlindungi per perangkat', 'cloud');
    } catch (error) {
      try {
        await saveLocalPhoto(selectedIndex, previewBlob, file.name);
        cachedLocalPhotos = await getLocalPhotos();
        photo = {
          name: file.name,
          url: URL.createObjectURL(previewBlob),
          ownerId: currentUserId,
          source: 'local',
          localSlotIndex: selectedIndex
        };
        setStorageStatus('Foto tersimpan di perangkat; sinkronisasi akan dicoba lagi', 'warning');
      } catch {
        showToast(error.message || 'Foto gagal disimpan. Coba lagi.');
        photoInput.value = '';
        return;
      }
    }
  } else {
    try {
      await saveLocalPhoto(selectedIndex, previewBlob, file.name);
      cachedLocalPhotos = await getLocalPhotos();
      photo = {
        name: file.name,
        url: URL.createObjectURL(previewBlob),
        ownerId: currentUserId,
        source: 'local',
        localSlotIndex: selectedIndex
      };
      setStorageStatus('Tersimpan di perangkat ini', 'local');
    } catch {
      showToast('Foto gagal disimpan di browser. Periksa ruang penyimpanan perangkat.');
      photoInput.value = '';
      return;
    }
  }

  if (photos[selectedIndex]?.url?.startsWith('blob:')) URL.revokeObjectURL(photos[selectedIndex].url);
  photos[selectedIndex] = photo;
  const frameNumber = selectedIndex + 1;

  renderTree();
  showToast(`Foto disimpan di bingkai ${frameNumber}.`);
  photoInput.value = '';
}

photoInput.addEventListener('change', (event) => { void addFile(event.target.files); });

photoTree.addEventListener('click', (event) => {
  if (suppressCardClick) {
    suppressCardClick = false;
    return;
  }

  const card = event.target.closest('.photo-card');
  if (!card) return;

  const index = Number(card.dataset.index);
  if (event.target.closest('.remove-photo')) {
    void deletePhotoAt(index);
    return;
  }

  if (photos[index]) {
    openPhotoPreview(index);
    return;
  }

  selectedIndex = index;
  renderTree();
  photoInput.click();
});

function openPhotoPreview(index) {
  const photo = photos[index];
  if (!photo) return;
  previewImage.src = photo.url;
  previewImage.alt = `Pratinjau foto: ${photo.name}`;
  if (!photoPreview.open) {
    photoPreview.showModal();
    photoPreview.focus();
  }
}

photoPreview.addEventListener('click', (event) => {
  if (event.target === photoPreview) photoPreview.close();
});
photoPreview.addEventListener('cancel', (event) => {
  event.preventDefault();
  photoPreview.close();
});
photoPreview.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') photoPreview.close();
});

photoTree.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.photo-card')) {
    event.preventDefault();
    event.target.click();
  }
});

musicToggle.addEventListener('click', async () => {
  if (backgroundAudio.paused) {
    userPausedAudio = false;
    try {
      localStorage.removeItem(userPausedAudioKey);
    } catch {
      // The in-memory preference still applies for this visit.
    }
    try {
      await backgroundAudio.play();
    } catch {
      showToast('File backsound belum bisa diputar. Periksa file we_wish.m4a.');
    }
    syncMusicButton();
    return;
  }

  userPausedAudio = true;
  try {
    localStorage.setItem(userPausedAudioKey, 'true');
  } catch {
    // The in-memory preference still prevents autoplay for this visit.
  }
  backgroundAudio.pause();
  syncMusicButton();
});

function autoRotateFrameStep(timestamp) {
  if (!autoRotate) return;
  if (previousAutoRotateTime && pointerId === null) {
    const elapsed = Math.min(timestamp - previousAutoRotateTime, 80);
    updateRotation(rotation + elapsed * 0.012);
  }
  previousAutoRotateTime = timestamp;
  autoRotateFrame = window.requestAnimationFrame(autoRotateFrameStep);
}

rotateToggle.addEventListener('click', () => {
  autoRotate = !autoRotate;
  rotateToggle.setAttribute('aria-pressed', String(autoRotate));
  rotateToggle.textContent = autoRotate ? 'Stop Rotation' : 'Rotate Tree';
  treeCarousel.classList.toggle('is-auto-rotating', autoRotate);
  if (autoRotate) {
    previousAutoRotateTime = 0;
    autoRotateFrame = window.requestAnimationFrame(autoRotateFrameStep);
  } else {
    window.cancelAnimationFrame(autoRotateFrame);
    autoRotateFrame = null;
    previousAutoRotateTime = 0;
  }
});

backgroundAudio.addEventListener('play', syncMusicButton);
backgroundAudio.addEventListener('pause', syncMusicButton);

document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('#music-toggle')) void tryStartBackgroundAudio();
}, { once: true });
document.addEventListener('keydown', (event) => {
  if (!event.target.closest('#music-toggle')) void tryStartBackgroundAudio();
}, { once: true });

window.addEventListener('storage', (event) => {
  if (event.key !== userPausedAudioKey) return;
  userPausedAudio = event.newValue === 'true';
  if (userPausedAudio) backgroundAudio.pause();
  else void tryStartBackgroundAudio();
});

function updateRotation(nextRotation) {
  rotation = nextRotation;
  treeCarousel.style.setProperty('--rotation', `${rotation}deg`);
}

treeStage.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
  pointerId = event.pointerId;
  pointerStartX = event.clientX;
  rotationStart = rotation;
  rotationSensitivity = 360 / Math.max((treeStage.clientWidth - 24) * 0.9, 280);
  pointerMoved = false;
  treeStage.classList.add('is-rotating');
  treeCarousel.classList.add('is-rotating');
  if (event.target.setPointerCapture) event.target.setPointerCapture(event.pointerId);
});

treeStage.addEventListener('pointermove', (event) => {
  if (event.pointerId !== pointerId) return;
  const distance = event.clientX - pointerStartX;
  if (Math.abs(distance) > 4) pointerMoved = true;
  if (pointerMoved) {
    updateRotation(rotationStart + distance * rotationSensitivity);
    event.preventDefault();
  }
});

function finishRotation(event) {
  if (event.pointerId !== pointerId) return;
  if (pointerMoved) {
    suppressCardClick = true;
    window.setTimeout(() => { suppressCardClick = false; }, 0);
  }
  pointerId = null;
  pointerMoved = false;
  treeStage.classList.remove('is-rotating');
  treeCarousel.classList.remove('is-rotating');
}

treeStage.addEventListener('pointerup', finishRotation);
treeStage.addEventListener('pointercancel', finishRotation);

treeCarousel.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    updateRotation(rotation + (event.key === 'ArrowLeft' ? -18 : 18));
  } else if (event.key === 'Home') {
    event.preventDefault();
    updateRotation(0);
  }
});

treeStage.addEventListener('dragover', (event) => {
  event.preventDefault();
  treeStage.classList.add('is-dragging');
});
treeStage.addEventListener('dragleave', (event) => {
  if (!treeStage.contains(event.relatedTarget)) treeStage.classList.remove('is-dragging');
});
treeStage.addEventListener('drop', (event) => {
  event.preventDefault();
  treeStage.classList.remove('is-dragging');
  void addFile(event.dataTransfer.files);
});

const snowfall = document.querySelector('.snowfall');
for (let index = 0; index < 28; index += 1) {
  const flake = document.createElement('span');
  flake.className = 'snowflake';
  flake.style.left = `${Math.random() * 100}%`;
  flake.style.setProperty('--size', `${Math.random() * 3 + 1}px`);
  flake.style.setProperty('--opacity', `${Math.random() * 0.38 + 0.12}`);
  flake.style.setProperty('--duration', `${Math.random() * 12 + 11}s`);
  flake.style.setProperty('--delay', `${Math.random() * -22}s`);
  snowfall.append(flake);
}

renderTree();
void initializePhotoStorage();
