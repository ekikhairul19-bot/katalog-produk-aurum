/* ==========================================================================
   AURUM PROJECT — CLIENT & ADMIN INTERACTIVE CONTROLLER (v8.3 Device-Friendly)
   File: app.js
   Deskripsi: Logika frontend statis (HTML/CSS/JS murni) yang terhubung ke
              REST API Google Apps Script (code.gs) via fetch(). Seluruh data
              produk, harga, paket berjenjang (Tiered Packages), rincian
              "Yang Didapat dalam Pembelian" (Include_Paket), serta daftar
              Partner Bisnis & Testimoni Klien (KLIEN_TESTIMONI) dibaca 100%
              dinamis dari Google Sheets.
              Pembaruan v8.3:
              1. Perbaikan bug simpan edit produk/partner di Admin agar tetap
                 berada di dalam Panel Admin (tidak mental keluar ke tampilan
                 katalog klien akibat pemicu popstate pada history.back).
              2. Sinkronisasi tombol kontrol musik latar (Mute / Play) di 4
                 layar sekaligus: Beranda, Detail Karya, Live Demo, dan Admin.
              3. Dukungan tombol Back bawaan HP, indikator loading Live Demo,
                 hapus cepat pencarian (×), dan penghitung item Tersimpan.
   ========================================================================== */

// URL Web App (/exec) dari Google Apps Script
var AURUM_API_URL = 'https://script.google.com/macros/s/AKfycbwGnutP8sGHGfvIlw5VOJle5Wr75egfwMd6IOFvIoEUg6sKNuDE4r8V3KS73S8-3DM/exec';

// URL publik cadangan untuk fitur salin tautan produk (aman di browser & Median.co WebView)
var AURUM_PUBLIC_CATALOG_URL = 'https://katalog-produk-aurum.vercel.app/';

// Nonaktifkan pemulihan posisi scroll otomatis browser agar halaman selalu mulai dari atas
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

// State global aplikasi (100% dinamis dari Google Sheets, tanpa data produk tertanam)
var appState = {
  settings: {
    nama_studio: 'AURUM PROJECT',
    tagline_studio: 'Web App Operasional Bisnis, Website Profesional & Undangan Digital',
    url_form_request: 'https://script.google.com/macros/s/AKfycbwqsmh-nsNlqvhHPJNcgRd9xn13Za3zvUWfw8UHBLN2HDVmitdFlJxT2l2WOj1T1TU/exec',
    url_lynk_utama: 'https://lynk.id/aurum__',
    nomor_wa_cs: '6282237998997',
    username_ig: '_aurumproject__',
    hero_badge: 'AURUM SHOWCASE',
    hero_judul: 'Sistem Digital, Website & Undangan Eksklusif',
    hero_subjudul: 'Coba langsung live demo karya AURUM sebelum memesan.',
    hero_cta_teks: 'Ajukan Request',
    hero_slide_2: 'WEB APP FINANSIAL|Ultimate Money Map v2.0|Atur gaji & pantau kekayaan bersih otomatis tanpa langganan.|Lihat Produk|moneymap',
    hero_slide_3: 'UNDANGAN DIGITAL|Desain Clean Luxury & Botanical|Undangan digital responsif lengkap dengan RSVP & Google Maps.|Pilih Tema|undangan',
    tema_warna: 'organic_lime',
    tampil_hero: 'YA',
    tampil_callout: 'YA',
    tampil_partner: 'YA',
    musik_latar: 'AKTIF',
    musik_preset: 'luxury_lounge',
    musik_volume: '65',
    musik_custom_url: ''
  },
  settingsLoadedFromServer: false,
  items: [],
  partners: [],
  totalItems: 0,
  hasMore: false,
  offset: 0,
  limit: 12,
  activeCategory: 'Semua',
  searchQuery: '',
  activeTab: 'home',
  wishlist: [],
  currentDetailItem: null,
  selectedVariantObj: null,
  selectedVariantIndex: 0,
  selectedColorObj: null,
  galleryImages: [],
  galleryIndex: 0,
  gallerySwipeBound: false,
  heroSwipeBound: false,
  partnerSwipeBound: false,
  partnerSpotIndex: 0,
  partnerSpotTimer: null,
  currentSpotlightPartner: null,
  heroSlideIndex: 0,
  heroTimer: null,
  demoViewportMode: 'mobile',
  previewLoaderTimer: null,
  catalogCache: {},
  catalogRequestSeq: 0,
  adminSessionPin: '',
  adminFilterCategory: 'Semua',
  adminData: {
    products: [],
    partners: [],
    settings: {},
    analytics: { totalDemo: 0, totalOrder: 0, totalWa: 0, topProducts: [], recentLogs: [] }
  },
  pendingDeleteId: '',
  pendingDeleteType: 'product',
  logoTapCount: 0,
  logoTapTimer: null,
  pendingDeepLinkProductId: '',
  navHistoryDepth: 0,
  ignoreNextPopCount: 0,
  isHandlingPopState: false
};

// State mesin musik latar studio (3 Preset Melodis Web Audio + Custom URL / Drive Stream)
var ambientAudioState = {
  ctx: null,
  masterGain: null,
  isPlaying: false,
  userManuallyPaused: false,
  wasPlayingBeforePreview: false,
  wasPlayingBeforeAppHidden: false,
  gestureUnlocked: false,
  lifecycleBound: false,
  activePlayingSignature: '',
  stepTimer: null,
  stepIndex: 0,
  autoUnlockBound: false,
  isAdminTesting: false,
  activePresetOverride: null,
  activeVolumeOverride: null,
  activeCustomUrlOverride: null,
  customAudioSourceKey: '',
  customAudioResolvedUrl: '',
  customAudioResolving: false
};

// State Splash Screen Preloader
var splashScreenState = {
  startedAt: Date.now(),
  dismissed: false,
  safetyTimer: null
};

// ==========================================================================
// 0. HELPER KOMUNIKASI REST API, RIWAYAT BACK HP & PEMFORMATAN HARGA
// ==========================================================================
function isApiConfigured() {
  var url = String(AURUM_API_URL || '').trim();
  return (url !== '' && url.indexOf('https://') === 0 && url.indexOf('TEMPEL_URL') === -1);
}

function apiGetRequest(paramsObj) {
  var baseUrl = String(AURUM_API_URL || '').trim();
  var queryParts = [];
  for (var key in paramsObj) {
    if (paramsObj.hasOwnProperty(key) && typeof paramsObj[key] !== 'undefined') {
      queryParts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(paramsObj[key])));
    }
  }
  var separator = baseUrl.indexOf('?') === -1 ? '?' : '&';
  var fullUrl = baseUrl + (queryParts.length > 0 ? (separator + queryParts.join('&')) : '');

  return fetch(fullUrl, {
    method: 'GET',
    redirect: 'follow'
  }).then(function(response) {
    return response.json();
  });
}

function apiPostRequest(payloadObj) {
  var baseUrl = String(AURUM_API_URL || '').trim();
  return fetch(baseUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payloadObj || {})
  }).then(function(response) {
    return response.json();
  });
}

function pushOverlayHistoryState(layerName) {
  try {
    appState.navHistoryDepth = (appState.navHistoryDepth || 0) + 1;
    history.pushState({ aurumLayer: layerName, depth: appState.navHistoryDepth }, '');
  } catch (e) {}
}

function popOverlayHistoryIfNeeded() {
  if (appState.isHandlingPopState) {
    return;
  }
  if ((appState.navHistoryDepth || 0) > 0) {
    appState.navHistoryDepth--;
    appState.ignoreNextPopCount = (appState.ignoreNextPopCount || 0) + 1;
    try {
      history.back();
    } catch (e) {
      appState.ignoreNextPopCount = Math.max(0, (appState.ignoreNextPopCount || 1) - 1);
    }
  }
}

function initHardwareBackButtonHandler() {
  window.addEventListener('popstate', function() {
    // Abaikan event popstate yang dipicu oleh history.back() internal saat menutup editor/modal
    if ((appState.ignoreNextPopCount || 0) > 0) {
      appState.ignoreNextPopCount--;
      return;
    }

    if ((appState.navHistoryDepth || 0) > 0) {
      appState.navHistoryDepth--;
    }

    appState.isHandlingPopState = true;
    try {
      // Tutup lapisan paling atas terlebih dahulu secara berurutan
      var pinModal = document.getElementById('adminPinModal');
      var delModal = document.getElementById('deleteConfirmModal');
      if (pinModal && pinModal.classList.contains('open')) {
        pinModal.classList.remove('open');
        return;
      }
      if (delModal && delModal.classList.contains('open')) {
        delModal.classList.remove('open');
        return;
      }

      var demoSheet = document.getElementById('demoSheetBackdrop');
      var partnerSheet = document.getElementById('partnerSheetBackdrop');
      var studioSheet = document.getElementById('studioSheetBackdrop');
      if ((demoSheet && demoSheet.classList.contains('open')) ||
          (partnerSheet && partnerSheet.classList.contains('open')) ||
          (studioSheet && studioSheet.classList.contains('open'))) {
        if (demoSheet) { demoSheet.classList.remove('open'); }
        if (partnerSheet) { partnerSheet.classList.remove('open'); }
        if (studioSheet) { studioSheet.classList.remove('open'); }
        return;
      }

      var previewScreen = document.getElementById('devicePreviewScreen');
      if (previewScreen && previewScreen.classList.contains('open')) {
        closeInAppDevicePreview();
        return;
      }

      var partnerEdScreen = document.getElementById('adminPartnerEditorScreen');
      if (partnerEdScreen && partnerEdScreen.classList.contains('open')) {
        closeAdminPartnerEditor();
        return;
      }

      var prodEdScreen = document.getElementById('adminEditorScreen');
      if (prodEdScreen && prodEdScreen.classList.contains('open')) {
        closeAdminProductEditor();
        return;
      }

      var adminScreen = document.getElementById('adminScreen');
      if (adminScreen && adminScreen.classList.contains('open')) {
        exitAdminPanel();
        return;
      }

      var detailScreen = document.getElementById('detailScreen');
      if (detailScreen && detailScreen.classList.contains('open')) {
        closeDetail();
        return;
      }
    } finally {
      appState.isHandlingPopState = false;
    }
  });
}

function isFreeOrBonusVariant(rawPrice) {
  var p = String(rawPrice || '').trim().toLowerCase();
  if (!p) {
    return false;
  }
  if (
    p === 'free' ||
    p === 'gratis' ||
    p === '0' ||
    p === 'rp 0' ||
    p === 'rp0' ||
    p === 'bonus' ||
    p === 'included' ||
    p === 'termasuk'
  ) {
    return true;
  }
  var cleanNoRp = p.replace(/rp/gi, '').trim();
  var digitsOnly = cleanNoRp.replace(/[^\d]/g, '');
  if (digitsOnly !== '' && parseInt(digitsOnly, 10) === 0) {
    return true;
  }
  return false;
}

function formatRupiahDisplay(rawVal) {
  var str = String(rawVal || '').trim();
  if (!str) {
    return '';
  }

  var prefix = '';
  var bodyStr = str;
  var mulaiMatch = bodyStr.match(/^(mulai\s*(?:dari\s*)?)/i);
  if (mulaiMatch) {
    prefix = 'Mulai ';
    bodyStr = bodyStr.substring(mulaiMatch[0].length).trim();
  }

  var noRpStr = bodyStr.replace(/^rp\.?\s*/i, '').trim();
  var digitsOnly = noRpStr.replace(/[^\d]/g, '');
  var hasNonCurrencyLetters = /[a-zA-Z]/.test(noRpStr);

  if (digitsOnly !== '' && !hasNonCurrencyLetters) {
    var numVal = parseInt(digitsOnly, 10);
    if (!isNaN(numVal)) {
      var formattedNum = numVal.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return prefix + 'Rp ' + formattedNum;
    }
  }

  return str;
}

function extractNumericDigits(rawVal) {
  return String(rawVal || '').replace(/[^\d]/g, '');
}

function resolveProductPrimaryImage(item) {
  if (item && item.urlGambar && String(item.urlGambar).trim() !== '') {
    return String(item.urlGambar).trim();
  }
  if (item && item.id && String(item.id).trim() !== '') {
    return 'assets/products/' + encodeURIComponent(String(item.id).trim()) + '.png';
  }
  return 'https://placehold.co/600x600/e8efe9/0d2b1d?text=AURUM+PROJECT';
}

function getBusinessMonogram(businessName) {
  var clean = String(businessName || 'AU').trim().replace(/[^a-zA-Z0-9\s]/g, '');
  var words = clean.split(/\s+/);
  if (words.length >= 2 && words[0] && words[1]) {
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }
  return clean.substring(0, 2).toUpperCase() || 'AU';
}

// ==========================================================================
// 1. SPLASH SCREEN PRELOADER, INISIALISASI HALAMAN & PEMUATAN API
// ==========================================================================
document.addEventListener('DOMContentLoaded', function() {
  initAurumSplashPreloader();
  initHardwareBackButtonHandler();
  loadWishlistFromStorage();
  loadCachedAudioSettings();
  resetAllScrollPositions();
  detectUrlParameters();
  initHeroBannerSwipe();
  initDetailGallerySwipe();
  initPartnerSpotlightSwipe();
  initAmbientMusicController();
  initInitialData();
  startHeroAutoSlider();
  startPartnerSpotlightAutoSlider();
});

window.addEventListener('load', function() {
  resetAllScrollPositions();
});

window.addEventListener('wheel', function(e) {
  var detailOpen = document.getElementById('detailScreen') && document.getElementById('detailScreen').classList.contains('open');
  var previewOpen = document.getElementById('devicePreviewScreen') && document.getElementById('devicePreviewScreen').classList.contains('open');
  var adminOpen = document.getElementById('adminScreen') && document.getElementById('adminScreen').classList.contains('open');
  var editorOpen = document.getElementById('adminEditorScreen') && document.getElementById('adminEditorScreen').classList.contains('open');
  var partnerEdOpen = document.getElementById('adminPartnerEditorScreen') && document.getElementById('adminPartnerEditorScreen').classList.contains('open');
  var demoSheetOpen = document.getElementById('demoSheetBackdrop') && document.getElementById('demoSheetBackdrop').classList.contains('open');
  var partnerSheetOpen = document.getElementById('partnerSheetBackdrop') && document.getElementById('partnerSheetBackdrop').classList.contains('open');
  var studioSheetOpen = document.getElementById('studioSheetBackdrop') && document.getElementById('studioSheetBackdrop').classList.contains('open');

  if (detailOpen || previewOpen || adminOpen || editorOpen || partnerEdOpen || demoSheetOpen || partnerSheetOpen || studioSheetOpen) {
    return;
  }

  var homeEl = document.getElementById('homeView');
  if (homeEl && !homeEl.contains(e.target)) {
    homeEl.scrollTop += e.deltaY;
  }
}, { passive: true });

window.addEventListener('resize', function() {
  updateHomeScrollState();
});

function initAurumSplashPreloader() {
  splashScreenState.startedAt = Date.now();
  var overlay = document.getElementById('aurumSplashOverlay');
  var lottieContainer = document.getElementById('aurumSplashLottie');
  var fallbackSvg = document.getElementById('aurumSplashFallbackSvg');

  if (!overlay) {
    return;
  }

  splashScreenState.safetyTimer = setTimeout(function() {
    hideAurumSplashPreloader();
  }, 2600);

  if (lottieContainer && typeof window.lottie !== 'undefined' && typeof window.lottie.loadAnimation === 'function') {
    fetch('assets/aurum-splash.json')
      .then(function(response) {
        if (!response.ok) {
          throw new Error('Splash JSON not found');
        }
        return response.json();
      })
      .then(function(animData) {
        if (splashScreenState.dismissed) {
          return;
        }
        window.lottie.loadAnimation({
          container: lottieContainer,
          renderer: 'svg',
          loop: false,
          autoplay: true,
          animationData: animData
        });
        lottieContainer.classList.add('active');
        if (fallbackSvg) {
          fallbackSvg.classList.add('hidden');
        }
      })
      .catch(function() {
        lottieContainer.classList.remove('active');
        if (fallbackSvg) {
          fallbackSvg.classList.remove('hidden');
        }
      });
  }
}

function hideAurumSplashPreloader() {
  if (splashScreenState.dismissed) {
    return;
  }
  var elapsed = Date.now() - splashScreenState.startedAt;
  var minVisibleMs = 650;
  var waitMs = Math.max(0, minVisibleMs - elapsed);

  setTimeout(function() {
    if (splashScreenState.dismissed) {
      return;
    }
    splashScreenState.dismissed = true;
    clearTimeout(splashScreenState.safetyTimer);
    var overlay = document.getElementById('aurumSplashOverlay');
    if (overlay) {
      overlay.classList.add('hidden');
    }
  }, waitMs);
}

function loadCachedAudioSettings() {
  try {
    var raw = localStorage.getItem('aurum_katalog_audio_cfg');
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.musik_latar) {
          appState.settings.musik_latar = parsed.musik_latar;
        }
        if (parsed.musik_preset) {
          appState.settings.musik_preset = parsed.musik_preset;
        }
        if (parsed.musik_volume) {
          appState.settings.musik_volume = parsed.musik_volume;
        }
        if (typeof parsed.musik_custom_url !== 'undefined') {
          appState.settings.musik_custom_url = parsed.musik_custom_url;
        }
      }
    }
  } catch (e) {}
}

function saveCachedAudioSettings() {
  try {
    localStorage.setItem('aurum_katalog_audio_cfg', JSON.stringify({
      musik_latar: appState.settings.musik_latar,
      musik_preset: appState.settings.musik_preset,
      musik_volume: appState.settings.musik_volume,
      musik_custom_url: appState.settings.musik_custom_url
    }));
  } catch (e) {}
}

function resetAllScrollPositions() {
  window.scrollTo(0, 0);
  var homeEl = document.getElementById('homeView');
  if (homeEl) {
    homeEl.scrollTop = 0;
  }
  var detailEl = document.getElementById('detailScrollBody');
  if (detailEl) {
    detailEl.scrollTop = 0;
  }
}

function updateHomeScrollState() {
  var homeEl = document.getElementById('homeView');
  if (homeEl) {
    homeEl.classList.remove('no-scroll-needed');
  }
}

function detectUrlParameters() {
  try {
    var rawSearch = window.location.search || '';
    parseQueryStringParams(rawSearch);
  } catch (e) {}
}

function parseQueryStringParams(searchStr) {
  if (!searchStr || searchStr.length < 2) {
    return;
  }
  var clean = searchStr.charAt(0) === '?' ? searchStr.substring(1) : searchStr;
  var pairs = clean.split('&');
  for (var i = 0; i < pairs.length; i++) {
    var kv = pairs[i].split('=');
    var key = decodeURIComponent(kv[0] || '');
    var val = decodeURIComponent(kv[1] || '');
    if (key === 'admin' && val === 'aurum') {
      openAdminPinPrompt();
    } else if (key === 'produk' && val) {
      appState.pendingDeepLinkProductId = String(val).trim();
    }
  }
}

function tryOpenPendingDeepLink() {
  var targetId = appState.pendingDeepLinkProductId;
  if (!targetId) {
    return;
  }

  var allKnown = collectAllKnownItems();
  for (var i = 0; i < allKnown.length; i++) {
    if (String(allKnown[i].id).toUpperCase() === targetId.toUpperCase()) {
      appState.pendingDeepLinkProductId = '';
      openItemDetail(allKnown[i].id, allKnown[i]);
      return;
    }
  }

  if (isApiConfigured()) {
    apiGetRequest({
      action: 'items',
      category: 'Semua',
      search: '',
      offset: 0,
      limit: 500
    })
      .then(function(res) {
        if (res && res.status === 'success' && res.catalog && res.catalog.items) {
          var list = res.catalog.items;
          appState.catalogCache['Semua|'] = {
            items: list.slice(),
            total: res.catalog.total || list.length,
            hasMore: false
          };
          for (var j = 0; j < list.length; j++) {
            if (String(list[j].id).toUpperCase() === targetId.toUpperCase()) {
              appState.pendingDeepLinkProductId = '';
              openItemDetail(list[j].id, list[j]);
              break;
            }
          }
        }
      })
      .catch(function() {});
  }
}

function initInitialData() {
  renderSkeletonCards();

  if (!isApiConfigured()) {
    handleEmptyOrUnconfiguredCatalog('URL API Google Apps Script (/exec) belum ditempelkan pada baris ke-20 di app.js.');
    hideAurumSplashPreloader();
    return;
  }

  apiGetRequest({ action: 'init' })
    .then(function(res) {
      if (res && res.status === 'success') {
        appState.settingsLoadedFromServer = true;
        appState.partners = Array.isArray(res.partners) ? res.partners : [];
        applyPublicSettings(res.settings);
        var catData = res.catalog || { items: [], total: 0, hasMore: false };
        appState.items = catData.items || [];
        appState.totalItems = catData.total || 0;
        appState.hasMore = Boolean(catData.hasMore);
        appState.offset = appState.items.length;
        appState.catalogCache['Semua|'] = {
          items: appState.items.slice(),
          total: appState.totalItems,
          hasMore: appState.hasMore
        };
        renderCatalogGrid();
        renderPartnerShowcaseSection();
        resetAllScrollPositions();
        tryOpenPendingDeepLink();
      } else {
        handleEmptyOrUnconfiguredCatalog('Gagal memuat data katalog dari Google Sheets.');
      }
      hideAurumSplashPreloader();
    })
    .catch(function() {
      handleEmptyOrUnconfiguredCatalog('Koneksi ke server katalog terganggu. Periksa jaringan atau URL /exec Anda.');
      hideAurumSplashPreloader();
    });
}

function handleEmptyOrUnconfiguredCatalog(infoMessage) {
  appState.settingsLoadedFromServer = true;
  applyPublicSettings(appState.settings);
  appState.items = [];
  appState.partners = [];
  appState.totalItems = 0;
  appState.hasMore = false;
  appState.offset = 0;
  renderCatalogGrid();
  renderPartnerShowcaseSection();
  if (infoMessage) {
    showToast(infoMessage);
  }
}

function applyPublicSettings(settingsObj) {
  if (!settingsObj) {
    return;
  }
  for (var key in settingsObj) {
    if (settingsObj.hasOwnProperty(key) && (settingsObj[key] !== '' || key === 'musik_custom_url')) {
      appState.settings[key] = settingsObj[key];
    }
  }

  saveCachedAudioSettings();

  var latestCustomUrl = String(appState.settings.musik_custom_url || '').trim();
  if (ambientAudioState.customAudioSourceKey !== latestCustomUrl) {
    ambientAudioState.customAudioSourceKey = latestCustomUrl;
    ambientAudioState.customAudioResolvedUrl = '';
    ambientAudioState.customAudioResolving = false;
  }

  var themeVal = appState.settings.tema_warna || 'organic_lime';
  document.body.setAttribute('data-theme', themeVal);
  try {
    localStorage.setItem('aurum_katalog_theme', themeVal);
  } catch (e) {}

  var heroSec = document.getElementById('heroBannerSection');
  if (heroSec) {
    heroSec.style.display = (String(appState.settings.tampil_hero).toUpperCase() === 'TIDAK') ? 'none' : 'flex';
  }

  var calloutSec = document.getElementById('customCalloutSection');
  if (calloutSec) {
    calloutSec.style.display = (String(appState.settings.tampil_callout).toUpperCase() === 'TIDAK') ? 'none' : 'flex';
  }

  renderPartnerShowcaseSection();

  var studioName = appState.settings.nama_studio || 'AURUM PROJECT';
  var shortBrand = studioName.split(' ')[0] || 'AURUM';
  var headerNameEl = document.getElementById('headerStudioName');
  if (headerNameEl) {
    headerNameEl.textContent = shortBrand.toUpperCase();
  }

  var taglineEl = document.getElementById('studioTaglineText');
  if (taglineEl) {
    taglineEl.textContent = appState.settings.tagline_studio;
  }

  var isMusicEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
  var musicBtnIds = ['musicToggleBtn', 'detailMusicToggleBtn', 'previewMusicToggleBtn', 'adminMusicToggleBtn'];
  for (var mIdx = 0; mIdx < musicBtnIds.length; mIdx++) {
    var mBtn = document.getElementById(musicBtnIds[mIdx]);
    if (mBtn) {
      mBtn.style.display = isMusicEnabled ? 'inline-flex' : 'none';
    }
  }

  if (!isMusicEnabled) {
    if (ambientAudioState.isPlaying) {
      pauseAmbientMusic(true);
    }
  } else if (appState.settingsLoadedFromServer && !ambientAudioState.userManuallyPaused && !document.hidden) {
    var previewScreen = document.getElementById('devicePreviewScreen');
    var isPreviewOpen = previewScreen && previewScreen.classList.contains('open');
    if (!isPreviewOpen) {
      var cfg = getEffectiveAudioConfig();
      var desiredSig = cfg.preset + '|' + cfg.rawCustomUrl + '|' + cfg.htmlAudioVol;
      if (!ambientAudioState.isPlaying || ambientAudioState.activePlayingSignature !== desiredSig) {
        if (ambientAudioState.gestureUnlocked) {
          startAmbientMusic();
        } else {
          tryStartAmbientAuto();
        }
      }
    }
  }

  renderHeroSlideContent(appState.heroSlideIndex);
  updateHomeScrollState();
}

// ==========================================================================
// 2. MESIN MUSIK LATAR STUDIO (KONTROL UNIVERSAL DI SEMUA LAYAR + AUTO-STOP)
// ==========================================================================
function initAmbientMusicController() {
  if (!ambientAudioState.autoUnlockBound) {
    ambientAudioState.autoUnlockBound = true;
    var unlockEvents = ['pointerdown', 'touchstart', 'click', 'keydown'];
    var onFirstGesture = function() {
      ambientAudioState.gestureUnlocked = true;
      var previewScreen = document.getElementById('devicePreviewScreen');
      var isPreviewOpen = previewScreen && previewScreen.classList.contains('open');
      if (appState.settingsLoadedFromServer && !document.hidden && !isPreviewOpen && !ambientAudioState.userManuallyPaused && !ambientAudioState.isPlaying) {
        var stillEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
        if (stillEnabled) {
          startAmbientMusic();
        }
      }
      for (var e = 0; e < unlockEvents.length; e++) {
        document.removeEventListener(unlockEvents[e], onFirstGesture, true);
      }
    };

    for (var i = 0; i < unlockEvents.length; i++) {
      document.addEventListener(unlockEvents[i], onFirstGesture, true);
    }
  }

  if (!ambientAudioState.lifecycleBound) {
    ambientAudioState.lifecycleBound = true;

    document.addEventListener('visibilitychange', function() {
      if (document.hidden) {
        ambientAudioState.wasPlayingBeforeAppHidden = ambientAudioState.isPlaying;
        stopAmbientAudioImmediately(true);
      } else {
        var previewScreen = document.getElementById('devicePreviewScreen');
        var isPreviewOpen = previewScreen && previewScreen.classList.contains('open');
        var isMusicEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
        if (ambientAudioState.wasPlayingBeforeAppHidden && isMusicEnabled && !ambientAudioState.userManuallyPaused && !isPreviewOpen) {
          ambientAudioState.wasPlayingBeforeAppHidden = false;
          startAmbientMusic();
        }
      }
    });

    window.addEventListener('pagehide', function() {
      ambientAudioState.wasPlayingBeforeAppHidden = false;
      stopAmbientAudioImmediately(false);
    });

    window.addEventListener('beforeunload', function() {
      ambientAudioState.wasPlayingBeforeAppHidden = false;
      stopAmbientAudioImmediately(false);
    });
  }
}

function stopAmbientAudioImmediately(keepContextSuspended) {
  ambientAudioState.isPlaying = false;
  updateMusicToggleVisual(false);
  stopSynthTimerOnly();

  var audioEl = document.getElementById('customBgAudioPlayer');
  if (audioEl && !audioEl.paused) {
    try {
      audioEl.pause();
    } catch (e) {}
  }

  try {
    if (ambientAudioState.ctx) {
      if (ambientAudioState.masterGain) {
        var now = ambientAudioState.ctx.currentTime;
        ambientAudioState.masterGain.gain.cancelScheduledValues(now);
        ambientAudioState.masterGain.gain.setValueAtTime(0.0001, now);
      }
      if (keepContextSuspended) {
        if (ambientAudioState.ctx.state === 'running') {
          ambientAudioState.ctx.suspend().catch(function() {});
        }
      } else {
        ambientAudioState.ctx.close().catch(function() {});
        ambientAudioState.ctx = null;
        ambientAudioState.masterGain = null;
      }
    }
  } catch (e) {}
}

function getEffectiveAudioConfig() {
  var preset = ambientAudioState.activePresetOverride || appState.settings.musik_preset || 'luxury_lounge';
  var volRaw = ambientAudioState.activeVolumeOverride || appState.settings.musik_volume || '65';
  var rawCustomUrl = (ambientAudioState.activeCustomUrlOverride !== null)
    ? String(ambientAudioState.activeCustomUrlOverride || '').trim()
    : String(appState.settings.musik_custom_url || '').trim();

  var volNum = parseInt(volRaw, 10) || 65;
  var synthGain = 0.24;
  var htmlAudioVol = 0.65;

  if (volNum <= 40) {
    synthGain = 0.14;
    htmlAudioVol = 0.35;
  } else if (volNum >= 80) {
    synthGain = 0.34;
    htmlAudioVol = 0.90;
  }

  return {
    preset: preset,
    synthGain: synthGain,
    htmlAudioVol: htmlAudioVol,
    rawCustomUrl: rawCustomUrl,
    customUrl: convertDriveAudioUrlClient(rawCustomUrl)
  };
}

function convertDriveAudioUrlClient(rawUrl) {
  var url = String(rawUrl || '').trim();
  if (!url) {
    return '';
  }
  var fileIdMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileIdMatch && fileIdMatch[1]) {
    return 'https://docs.google.com/uc?export=open&id=' + fileIdMatch[1];
  }
  var openIdMatch = url.match(/(?:drive|docs)\.google\.com\/(?:open|uc)\?.*id=([a-zA-Z0-9_-]+)/);
  if (openIdMatch && openIdMatch[1]) {
    return 'https://docs.google.com/uc?export=open&id=' + openIdMatch[1];
  }
  return url;
}

function isGoogleDriveUrl(rawUrl) {
  var url = String(rawUrl || '').toLowerCase();
  return (url.indexOf('drive.google.com') !== -1 || url.indexOf('docs.google.com/uc') !== -1);
}

function prefetchCustomAudioStream(rawUrl, onDone) {
  var cleanKey = String(rawUrl || '').trim();
  if (!cleanKey) {
    if (typeof onDone === 'function') {
      onDone('');
    }
    return;
  }

  if (ambientAudioState.customAudioSourceKey === cleanKey && ambientAudioState.customAudioResolvedUrl) {
    if (typeof onDone === 'function') {
      onDone(ambientAudioState.customAudioResolvedUrl);
    }
    return;
  }

  if (!isGoogleDriveUrl(cleanKey)) {
    ambientAudioState.customAudioSourceKey = cleanKey;
    ambientAudioState.customAudioResolvedUrl = cleanKey;
    if (typeof onDone === 'function') {
      onDone(cleanKey);
    }
    return;
  }

  if (isApiConfigured()) {
    if (ambientAudioState.customAudioResolving) {
      return;
    }
    ambientAudioState.customAudioResolving = true;
    apiGetRequest({ action: 'audio', url: cleanKey })
      .then(function(res) {
        ambientAudioState.customAudioResolving = false;
        ambientAudioState.customAudioSourceKey = cleanKey;
        var resolved = '';
        if (res && res.status === 'success' && res.dataUrl) {
          resolved = res.dataUrl;
        } else if (res && res.url) {
          resolved = res.url;
        } else {
          resolved = convertDriveAudioUrlClient(cleanKey);
        }
        ambientAudioState.customAudioResolvedUrl = resolved;
        if (typeof onDone === 'function') {
          onDone(resolved);
        }
      })
      .catch(function() {
        ambientAudioState.customAudioResolving = false;
        var fallbackDirect = convertDriveAudioUrlClient(cleanKey);
        ambientAudioState.customAudioSourceKey = cleanKey;
        ambientAudioState.customAudioResolvedUrl = fallbackDirect;
        if (typeof onDone === 'function') {
          onDone(fallbackDirect);
        }
      });
  } else {
    var directUrl = convertDriveAudioUrlClient(cleanKey);
    ambientAudioState.customAudioSourceKey = cleanKey;
    ambientAudioState.customAudioResolvedUrl = directUrl;
    if (typeof onDone === 'function') {
      onDone(directUrl);
    }
  }
}

function tryStartAmbientAuto() {
  if (!appState.settingsLoadedFromServer || document.hidden) {
    return;
  }
  var cfg = getEffectiveAudioConfig();
  if (cfg.preset === 'custom_url' && cfg.rawCustomUrl) {
    startCustomHtmlAudio(cfg, true);
    return;
  }

  try {
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!ambientAudioState.ctx) {
      ambientAudioState.ctx = new AudioCtx();
    }
    if (ambientAudioState.ctx.state === 'running') {
      startAmbientMusic();
    } else {
      ambientAudioState.ctx.resume().then(function() {
        if (ambientAudioState.ctx && ambientAudioState.ctx.state === 'running' && !ambientAudioState.userManuallyPaused && !document.hidden) {
          startAmbientMusic();
        }
      }).catch(function() {});
    }
  } catch (e) {}
}

function startCustomHtmlAudio(cfg, isAutoAttempt) {
  var audioEl = document.getElementById('customBgAudioPlayer');
  if (!audioEl || !cfg.rawCustomUrl) {
    startSynthAmbientEngine(cfg);
    return;
  }

  stopSynthTimerOnly();
  muteSynthGainOnly();

  var playResolvedSource = function(playableSrc) {
    if (!playableSrc || document.hidden) {
      return;
    }
    if (ambientAudioState.userManuallyPaused && !ambientAudioState.isAdminTesting) {
      return;
    }

    if (audioEl.src !== playableSrc) {
      audioEl.src = playableSrc;
    }
    audioEl.volume = cfg.htmlAudioVol;

    var playPromise = audioEl.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(function() {
        ambientAudioState.isPlaying = true;
        ambientAudioState.activePlayingSignature = cfg.preset + '|' + cfg.rawCustomUrl + '|' + cfg.htmlAudioVol;
        updateMusicToggleVisual(true);
      }).catch(function(err) {
        if (err && err.name === 'NotAllowedError') {
          ambientAudioState.isPlaying = false;
          updateMusicToggleVisual(false);
          return;
        }
        if (!isAutoAttempt) {
          showToast('Audio kustom gagal dimuat, memutar musik cadangan');
        }
        startSynthAmbientEngine({
          preset: 'luxury_lounge',
          synthGain: cfg.synthGain
        });
      });
    } else {
      ambientAudioState.isPlaying = true;
      ambientAudioState.activePlayingSignature = cfg.preset + '|' + cfg.rawCustomUrl + '|' + cfg.htmlAudioVol;
      updateMusicToggleVisual(true);
    }
  };

  if (ambientAudioState.customAudioSourceKey === cfg.rawCustomUrl && ambientAudioState.customAudioResolvedUrl) {
    playResolvedSource(ambientAudioState.customAudioResolvedUrl);
  } else {
    prefetchCustomAudioStream(cfg.rawCustomUrl, function(resolvedUrl) {
      playResolvedSource(resolvedUrl);
    });
  }
}

function startAmbientMusic() {
  if (document.hidden && !ambientAudioState.isAdminTesting) {
    return;
  }
  var cfg = getEffectiveAudioConfig();
  if (cfg.preset === 'custom_url' && cfg.rawCustomUrl) {
    startCustomHtmlAudio(cfg, false);
  } else {
    var audioEl = document.getElementById('customBgAudioPlayer');
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
    }
    startSynthAmbientEngine(cfg);
  }
}

function muteSynthGainOnly() {
  try {
    if (ambientAudioState.ctx && ambientAudioState.masterGain) {
      var now = ambientAudioState.ctx.currentTime;
      ambientAudioState.masterGain.gain.cancelScheduledValues(now);
      ambientAudioState.masterGain.gain.setValueAtTime(0.0001, now);
    }
  } catch (e) {}
}

function startSynthAmbientEngine(cfg) {
  try {
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!ambientAudioState.ctx) {
      ambientAudioState.ctx = new AudioCtx();
    }
    var ctx = ambientAudioState.ctx;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    if (!ambientAudioState.masterGain) {
      var gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
      gainNode.connect(ctx.destination);
      ambientAudioState.masterGain = gainNode;
    }

    var now = ctx.currentTime;
    ambientAudioState.masterGain.gain.cancelScheduledValues(now);
    ambientAudioState.masterGain.gain.setValueAtTime(Math.max(0.0001, ambientAudioState.masterGain.gain.value), now);
    ambientAudioState.masterGain.gain.linearRampToValueAtTime(cfg.synthGain, now + 0.9);

    ambientAudioState.isPlaying = true;
    ambientAudioState.activePlayingSignature = cfg.preset + '||' + cfg.htmlAudioVol;
    updateMusicToggleVisual(true);

    stopSynthTimerOnly();

    var intervalMs = 2800;
    if (cfg.preset === 'fintech_pulse') {
      intervalMs = 2400;
    } else if (cfg.preset === 'serene_botanical') {
      intervalMs = 3200;
    }

    playStudioMusicPhrase();
    ambientAudioState.stepTimer = setInterval(function() {
      if (ambientAudioState.isPlaying && !document.hidden) {
        playStudioMusicPhrase();
      }
    }, intervalMs);
  } catch (e) {}
}

function stopSynthTimerOnly() {
  if (ambientAudioState.stepTimer) {
    clearInterval(ambientAudioState.stepTimer);
    ambientAudioState.stepTimer = null;
  }
}

function pauseAmbientMusic(silentMode) {
  ambientAudioState.isPlaying = false;
  if (!silentMode) {
    ambientAudioState.userManuallyPaused = true;
    ambientAudioState.wasPlayingBeforePreview = false;
  }
  updateMusicToggleVisual(false);
  stopSynthTimerOnly();

  var audioEl = document.getElementById('customBgAudioPlayer');
  if (audioEl && !audioEl.paused) {
    audioEl.pause();
  }

  try {
    if (ambientAudioState.ctx && ambientAudioState.masterGain) {
      var now = ambientAudioState.ctx.currentTime;
      ambientAudioState.masterGain.gain.cancelScheduledValues(now);
      ambientAudioState.masterGain.gain.setValueAtTime(ambientAudioState.masterGain.gain.value, now);
      ambientAudioState.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
    }
  } catch (e) {}
}

function toggleAmbientMusic() {
  if (ambientAudioState.isPlaying) {
    pauseAmbientMusic(false);
    showToast('Musik latar dimatikan');
  } else {
    ambientAudioState.userManuallyPaused = false;
    var previewScreen = document.getElementById('devicePreviewScreen');
    if (previewScreen && previewScreen.classList.contains('open')) {
      ambientAudioState.wasPlayingBeforePreview = true;
    }
    startAmbientMusic();
    showToast('Musik latar dinyalakan');
  }
}

function updateMusicToggleVisual(isPlaying) {
  var musicBtnIds = ['musicToggleBtn', 'detailMusicToggleBtn', 'previewMusicToggleBtn', 'adminMusicToggleBtn'];
  for (var i = 0; i < musicBtnIds.length; i++) {
    var btn = document.getElementById(musicBtnIds[i]);
    if (!btn) {
      continue;
    }
    if (isPlaying) {
      btn.classList.add('playing');
      btn.title = 'Matikan / Jeda Musik Latar';
    } else {
      btn.classList.remove('playing');
      btn.title = 'Putar Musik Latar';
    }
  }
}

function playStudioMusicPhrase() {
  try {
    var ctx = ambientAudioState.ctx;
    var master = ambientAudioState.masterGain;
    if (!ctx || !master || !ambientAudioState.isPlaying) {
      return;
    }

    var cfg = getEffectiveAudioConfig();
    var preset = cfg.preset || 'luxury_lounge';
    var step = ambientAudioState.stepIndex++;
    var now = ctx.currentTime;

    if (preset === 'fintech_pulse') {
      var techChords = [
        { bass: 146.83, arp: [293.66, 369.99, 440.00, 554.37, 659.25] },
        { bass: 123.47, arp: [246.94, 293.66, 369.99, 440.00, 587.33] },
        { bass: 98.00,  arp: [196.00, 246.94, 293.66, 369.99, 493.88] },
        { bass: 110.00, arp: [220.00, 277.18, 329.63, 369.99, 440.00] }
      ];
      var tCur = techChords[step % techChords.length];
      triggerWarmPadNote(ctx, master, tCur.bass, now, 2.5, 0.28, 720);
      for (var a = 0; a < tCur.arp.length; a++) {
        triggerPluckNote(ctx, master, tCur.arp[a], now + (a * 0.42), 1.35, 0.24, 'triangle', 1650);
      }
    } else if (preset === 'serene_botanical') {
      var botChords = [
        { bass: 130.81, notes: [261.63, 329.63, 392.00, 493.88, 523.25] },
        { bass: 110.00, notes: [220.00, 261.63, 329.63, 392.00, 493.88] },
        { bass: 174.61, notes: [261.63, 349.23, 440.00, 523.25, 659.25] },
        { bass: 196.00, notes: [246.94, 293.66, 392.00, 493.88, 587.33] }
      ];
      var bCur = botChords[step % botChords.length];
      triggerWarmPadNote(ctx, master, bCur.bass, now, 3.3, 0.25, 650);
      for (var b = 0; b < bCur.notes.length; b++) {
        triggerPluckNote(ctx, master, bCur.notes[b], now + (b * 0.55), 1.9, 0.22, 'sine', 1900);
      }
    } else {
      var loungeChords = [
        { bass: 174.61, pad: [220.00, 261.63, 329.63], melody: [392.00, 440.00, 523.25, 659.25] },
        { bass: 164.81, pad: [196.00, 246.94, 293.66], melody: [392.00, 493.88, 587.33, 493.88] },
        { bass: 146.83, pad: [174.61, 220.00, 261.63], melody: [329.63, 392.00, 440.00, 523.25] },
        { bass: 130.81, pad: [196.00, 246.94, 293.66], melody: [329.63, 392.00, 493.88, 587.33] }
      ];
      var lCur = loungeChords[step % loungeChords.length];
      triggerWarmPadNote(ctx, master, lCur.bass, now, 2.9, 0.26, 680);
      for (var p = 0; p < lCur.pad.length; p++) {
        triggerWarmPadNote(ctx, master, lCur.pad[p], now + 0.06, 2.8, 0.14, 920);
      }
      for (var m = 0; m < lCur.melody.length; m++) {
        triggerPluckNote(ctx, master, lCur.melody[m], now + 0.25 + (m * 0.58), 1.6, 0.25, 'triangle', 1450);
      }
    }
  } catch (e) {}
}

function triggerWarmPadNote(ctx, dest, freq, startTime, duration, peakGain, cutoffHz) {
  var osc = ctx.createOscillator();
  var filter = ctx.createBiquadFilter();
  var gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz || 750, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.45);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.05);
}

function triggerPluckNote(ctx, dest, freq, startTime, duration, peakGain, waveType, cutoffHz) {
  var osc = ctx.createOscillator();
  var filter = ctx.createBiquadFilter();
  var gain = ctx.createGain();

  osc.type = waveType || 'triangle';
  osc.frequency.setValueAtTime(freq, startTime);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz || 1500, startTime);
  filter.frequency.exponentialRampToValueAtTime(520, startTime + duration);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.05);
}

// ==========================================================================
// 3. HERO BANNER AUTO-SLIDER + GESTUR SWIPE KIRI/KANAN
// ==========================================================================
function initHeroBannerSwipe() {
  var heroEl = document.getElementById('heroBannerSection');
  if (!heroEl || appState.heroSwipeBound) {
    return;
  }
  appState.heroSwipeBound = true;

  var startX = 0;
  var startY = 0;
  var isTracking = false;

  heroEl.addEventListener('touchstart', function(e) {
    if (!e.touches || e.touches.length !== 1) {
      return;
    }
    if (e.target && (e.target.closest('.hero-cta-pill') || e.target.closest('.hero-dot'))) {
      return;
    }
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    isTracking = true;
  }, { passive: true });

  heroEl.addEventListener('touchend', function(e) {
    if (!isTracking || !e.changedTouches || e.changedTouches.length === 0) {
      return;
    }
    isTracking = false;
    var diffX = e.changedTouches[0].clientX - startX;
    var diffY = e.changedTouches[0].clientY - startY;

    if (Math.abs(diffX) > 36 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        manualSetHeroSlide((appState.heroSlideIndex + 1) % 3);
      } else {
        manualSetHeroSlide((appState.heroSlideIndex - 1 + 3) % 3);
      }
    }
  }, { passive: true });

  var ptrDown = false;
  var ptrX = 0;
  var ptrY = 0;

  heroEl.addEventListener('pointerdown', function(e) {
    if (e.pointerType === 'touch') {
      return;
    }
    if (e.target && (e.target.closest('.hero-cta-pill') || e.target.closest('.hero-dot'))) {
      return;
    }
    ptrDown = true;
    ptrX = e.clientX;
    ptrY = e.clientY;
  });

  heroEl.addEventListener('pointerup', function(e) {
    if (!ptrDown || e.pointerType === 'touch') {
      return;
    }
    ptrDown = false;
    var diffX = e.clientX - ptrX;
    var diffY = e.clientY - ptrY;
    if (Math.abs(diffX) > 36 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        manualSetHeroSlide((appState.heroSlideIndex + 1) % 3);
      } else {
        manualSetHeroSlide((appState.heroSlideIndex - 1 + 3) % 3);
      }
    }
  });

  heroEl.addEventListener('pointercancel', function() {
    ptrDown = false;
  });
}

function getHeroSlidesArray() {
  var s = appState.settings;
  var slide1 = {
    badge: s.hero_badge || 'AURUM SHOWCASE',
    title: s.hero_judul || 'Sistem Digital, Website & Undangan Eksklusif',
    sub: s.hero_subjudul || 'Coba langsung live demo karya AURUM sebelum memesan.',
    cta: s.hero_cta_teks || 'Ajukan Request',
    action: 'request'
  };

  var p2 = String(s.hero_slide_2 || '').split('|');
  var slide2 = {
    badge: p2[0] || 'WEB APP FINANSIAL',
    title: p2[1] || 'Ultimate Money Map v2.0',
    sub: p2[2] || 'Atur gaji & pantau kekayaan bersih otomatis tanpa langganan.',
    cta: p2[3] || 'Lihat Produk',
    action: p2[4] || 'moneymap'
  };

  var p3 = String(s.hero_slide_3 || '').split('|');
  var slide3 = {
    badge: p3[0] || 'UNDANGAN DIGITAL',
    title: p3[1] || 'Desain Clean Luxury & Botanical',
    sub: p3[2] || 'Undangan digital responsif lengkap dengan RSVP & Google Maps.',
    cta: p3[3] || 'Pilih Tema',
    action: p3[4] || 'undangan'
  };

  return [slide1, slide2, slide3];
}

function renderHeroSlideContent(idx) {
  var slides = getHeroSlidesArray();
  var safeIdx = idx % slides.length;
  appState.heroSlideIndex = safeIdx;
  var cur = slides[safeIdx];

  document.getElementById('heroBadge').textContent = cur.badge;
  document.getElementById('heroTitle').textContent = cur.title;
  document.getElementById('heroSub').textContent = cur.sub;
  document.getElementById('heroCtaText').textContent = cur.cta;

  var dots = document.querySelectorAll('.hero-dot');
  for (var i = 0; i < dots.length; i++) {
    if (i === safeIdx) {
      dots[i].classList.add('active');
    } else {
      dots[i].classList.remove('active');
    }
  }
}

function startHeroAutoSlider() {
  if (appState.heroTimer) {
    clearInterval(appState.heroTimer);
  }
  appState.heroTimer = setInterval(function() {
    if (appState.activeTab === 'home' && !document.hidden) {
      var nextIdx = (appState.heroSlideIndex + 1) % 3;
      renderHeroSlideContent(nextIdx);
    }
  }, 5200);
}

function manualSetHeroSlide(idx) {
  renderHeroSlideContent(idx);
  startHeroAutoSlider();
}

function handleHeroCta() {
  var slides = getHeroSlidesArray();
  var cur = slides[appState.heroSlideIndex] || slides[0];
  if (cur.action === 'moneymap') {
    var found = findItemByKeyword('money map');
    if (found) {
      openItemDetail(found.id, found);
    } else {
      selectCategory('Produk Siap Pakai');
    }
  } else if (cur.action === 'undangan') {
    selectCategory('Undangan Digital');
  } else {
    openDirectRequest();
  }
}

function findItemByKeyword(keyword) {
  var kw = String(keyword || '').toLowerCase();
  var allKnown = collectAllKnownItems();
  for (var i = 0; i < allKnown.length; i++) {
    if (String(allKnown[i].nama || '').toLowerCase().indexOf(kw) !== -1) {
      return allKnown[i];
    }
  }
  return null;
}

function collectAllKnownItems() {
  var map = {};
  var result = [];
  for (var cKey in appState.catalogCache) {
    if (appState.catalogCache.hasOwnProperty(cKey) && appState.catalogCache[cKey] && appState.catalogCache[cKey].items) {
      var cachedList = appState.catalogCache[cKey].items;
      for (var i = 0; i < cachedList.length; i++) {
        if (cachedList[i] && cachedList[i].id && !map[cachedList[i].id]) {
          map[cachedList[i].id] = true;
          result.push(cachedList[i]);
        }
      }
    }
  }
  for (var j = 0; j < appState.items.length; j++) {
    if (appState.items[j] && appState.items[j].id && !map[appState.items[j].id]) {
      map[appState.items[j].id] = true;
      result.push(appState.items[j]);
    }
  }
  return result;
}

// ==========================================================================
// 4. PENYARINGAN, PENCARIAN (+ TOMBOL HAPUS CEPAT) & RENDER KARTU KATALOG
// ==========================================================================
var searchDebounceTimer = null;

function updateSearchClearButtonVisibility() {
  var inputEl = document.getElementById('searchInput');
  var clearBtn = document.getElementById('searchClearBtn');
  if (!inputEl || !clearBtn) {
    return;
  }
  if (String(inputEl.value || '').trim() !== '') {
    clearBtn.classList.add('visible');
  } else {
    clearBtn.classList.remove('visible');
  }
}

function handleSearchInput() {
  updateSearchClearButtonVisibility();
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(function() {
    var inputEl = document.getElementById('searchInput');
    appState.searchQuery = inputEl ? String(inputEl.value || '').trim() : '';
    if (appState.activeTab === 'saved') {
      renderSavedWishlistGrid();
    } else {
      fetchFilteredCatalog(true);
    }
  }, 240);
}

function clearSearchInput() {
  clearTimeout(searchDebounceTimer);
  var inputEl = document.getElementById('searchInput');
  if (inputEl) {
    inputEl.value = '';
    inputEl.focus();
  }
  appState.searchQuery = '';
  updateSearchClearButtonVisibility();

  if (appState.activeTab === 'saved') {
    renderSavedWishlistGrid();
  } else {
    fetchFilteredCatalog(true);
  }
}

function selectCategory(categoryName) {
  appState.activeTab = 'home';
  updateBottomNavActive('home');
  appState.activeCategory = categoryName || 'Semua';

  if (appState.activeCategory === 'Semua' && appState.searchQuery !== '') {
    appState.searchQuery = '';
    var searchInputEl = document.getElementById('searchInput');
    if (searchInputEl) {
      searchInputEl.value = '';
    }
    updateSearchClearButtonVisibility();
  }

  var pills = document.querySelectorAll('.cat-pill');
  for (var i = 0; i < pills.length; i++) {
    var pillCat = pills[i].getAttribute('data-cat');
    if (pillCat === appState.activeCategory) {
      pills[i].classList.add('active');
    } else {
      pills[i].classList.remove('active');
    }
  }

  var filterBtn = document.getElementById('filterToggleBtn');
  if (filterBtn) {
    if (appState.activeCategory !== 'Semua') {
      filterBtn.classList.add('active');
    } else {
      filterBtn.classList.remove('active');
    }
  }

  var titleEl = document.getElementById('gridSectionTitle');
  if (titleEl) {
    titleEl.textContent = appState.activeCategory === 'Semua' ? 'Karya & Templat' : appState.activeCategory;
  }

  fetchFilteredCatalog(true);
}

function cycleCategoryFilter() {
  var order = ['Semua', 'Produk Siap Pakai', 'Web App Custom', 'Pembuatan Website', 'Undangan Digital'];
  var idx = order.indexOf(appState.activeCategory);
  var nextCat = order[(idx + 1) % order.length];
  selectCategory(nextCat);
  showToast('Filter: ' + nextCat);
}

function fetchFilteredCatalog(resetList, onCompleteCallback) {
  var reqToken = ++appState.catalogRequestSeq;
  var targetCategory = String(appState.activeCategory || 'Semua');
  var targetSearch = String(appState.searchQuery || '');

  if (resetList) {
    appState.offset = 0;
    var cacheKey = targetCategory + '|' + targetSearch.toLowerCase();

    if (appState.catalogCache[cacheKey]) {
      var cached = appState.catalogCache[cacheKey];
      appState.items = cached.items.slice();
      appState.totalItems = cached.total;
      appState.hasMore = cached.hasMore;
      appState.offset = appState.items.length;
      renderCatalogGrid();
      resetAllScrollPositions();
      if (typeof onCompleteCallback === 'function') {
        onCompleteCallback();
      }
      return;
    }

    var rootAllCache = appState.catalogCache['Semua|'];
    if (rootAllCache && !rootAllCache.hasMore && Array.isArray(rootAllCache.items)) {
      var instantFiltered = filterItemsListByCatAndQuery(rootAllCache.items, targetCategory, targetSearch);
      appState.items = instantFiltered;
      appState.totalItems = instantFiltered.length;
      appState.hasMore = false;
      appState.offset = instantFiltered.length;
      appState.catalogCache[cacheKey] = {
        items: instantFiltered.slice(),
        total: instantFiltered.length,
        hasMore: false
      };
      renderCatalogGrid();
      resetAllScrollPositions();
      if (typeof onCompleteCallback === 'function') {
        onCompleteCallback();
      }
      return;
    }

    renderSkeletonCards();
  }

  if (isApiConfigured()) {
    apiGetRequest({
      action: 'items',
      category: targetCategory,
      search: targetSearch,
      offset: Number(appState.offset),
      limit: Number(appState.limit)
    })
      .then(function(res) {
        if (reqToken !== appState.catalogRequestSeq) {
          if (typeof onCompleteCallback === 'function') {
            onCompleteCallback();
          }
          return;
        }
        if (String(appState.activeCategory || 'Semua').toLowerCase() !== targetCategory.toLowerCase()) {
          if (typeof onCompleteCallback === 'function') {
            onCompleteCallback();
          }
          return;
        }

        if (res && res.status === 'success' && res.catalog) {
          var rawIncoming = res.catalog.items || [];
          var verifiedItems = filterItemsListByCatAndQuery(rawIncoming, targetCategory, '');

          appState.items = resetList ? verifiedItems : appState.items.concat(verifiedItems);
          appState.totalItems = (targetCategory.toLowerCase() === 'semua')
            ? (res.catalog.total || appState.items.length)
            : (res.catalog.hasMore ? (res.catalog.total || appState.items.length) : appState.items.length);
          appState.hasMore = Boolean(res.catalog.hasMore);
          appState.offset = appState.items.length;

          var cKey = targetCategory + '|' + targetSearch.toLowerCase();
          appState.catalogCache[cKey] = {
            items: appState.items.slice(),
            total: appState.totalItems,
            hasMore: appState.hasMore
          };

          renderCatalogGrid();
          if (resetList) {
            resetAllScrollPositions();
          }
        }
        if (typeof onCompleteCallback === 'function') {
          onCompleteCallback();
        }
      })
      .catch(function() {
        if (reqToken === appState.catalogRequestSeq) {
          appState.items = [];
          appState.totalItems = 0;
          appState.hasMore = false;
          renderCatalogGrid();
        }
        if (typeof onCompleteCallback === 'function') {
          onCompleteCallback();
        }
      });
  } else {
    appState.items = [];
    appState.totalItems = 0;
    appState.hasMore = false;
    renderCatalogGrid();
    if (typeof onCompleteCallback === 'function') {
      onCompleteCallback();
    }
  }
}

function filterItemsListByCatAndQuery(sourceList, categoryName, queryText) {
  var c = String(categoryName || 'Semua').trim().toLowerCase();
  var q = String(queryText || '').trim().toLowerCase();
  var out = [];

  for (var i = 0; i < sourceList.length; i++) {
    var it = sourceList[i];
    if (!it) {
      continue;
    }
    var itemCat = String(it.kategori || '').trim().toLowerCase();
    var matchCat = (c === 'semua' || itemCat === c);
    var matchQ = true;
    if (q !== '') {
      var hay = (
        String(it.nama || '') + ' ' +
        String(it.kategori || '') + ' ' +
        String(it.subLabel || '') + ' ' +
        String(it.deskripsiSingkat || '') + ' ' +
        String(it.daftarFitur || '') + ' ' +
        String(it.cocokUntuk || '') + ' ' +
        String(it.includePaket || '')
      ).toLowerCase();
      matchQ = (hay.indexOf(q) !== -1);
    }
    if (matchCat && matchQ) {
      out.push(it);
    }
  }
  return out;
}

function loadMoreItems() {
  var btn = document.getElementById('loadMoreBtn');
  if (btn) {
    btn.textContent = 'Memuat...';
    btn.disabled = true;
  }
  fetchFilteredCatalog(false, function() {
    if (btn) {
      btn.textContent = 'Muat Karya Lainnya';
      btn.disabled = false;
    }
  });
}

function renderSkeletonCards() {
  var grid = document.getElementById('productGrid');
  if (!grid) {
    return;
  }
  var html = '';
  for (var i = 0; i < 4; i++) {
    html += '<div class="skeleton-card"></div>';
  }
  grid.innerHTML = html;
  updateHomeScrollState();
}

function renderCatalogGrid() {
  var grid = document.getElementById('productGrid');
  var countLabel = document.getElementById('gridCountLabel');
  var loadWrap = document.getElementById('loadMoreWrap');

  if (countLabel) {
    countLabel.textContent = appState.totalItems + ' Karya';
  }

  if (loadWrap) {
    loadWrap.style.display = appState.hasMore ? 'block' : 'none';
  }

  if (!appState.items || appState.items.length === 0) {
    grid.innerHTML =
      '<div class="empty-state">' +
        '<h3>Karya Belum Tersedia di Kategori Ini</h3>' +
        '<p>Belum ada item yang cocok dengan pencarian Anda. Anda tetap dapat mengajukan konsep custom langsung ke tim AURUM.</p>' +
        '<button type="button" class="btn-outline-pill" onclick="selectCategory(\'Semua\')">Tampilkan Semua Karya</button>' +
      '</div>';
    updateHomeScrollState();
    return;
  }

  var html = '';
  for (var i = 0; i < appState.items.length; i++) {
    html += buildProductCardHtml(appState.items[i]);
  }
  grid.innerHTML = html;
  updateHomeScrollState();
}

function buildProductCardHtml(item) {
  var isSaved = appState.wishlist.indexOf(item.id) !== -1;
  var safeId = escapeAttr(item.id);
  var safeTitle = escapeHtml(item.nama);
  var safeCat = escapeHtml(item.subLabel || item.kategori);
  var safeSub = escapeHtml(item.deskripsiSingkat);
  var formattedPrice = formatRupiahDisplay(item.hargaTampil);
  var formattedOldPrice = formatRupiahDisplay(item.hargaCoret);
  var safePrice = escapeHtml(formattedPrice);
  var safeOld = formattedOldPrice ? '<span class="card-price-old">' + escapeHtml(formattedOldPrice) + '</span>' : '';
  var inlineBadgeHtml = item.badgePromo
    ? '<span class="card-badge-inline">' + escapeHtml(String(item.badgePromo).toUpperCase()) + '</span>'
    : '';
  var imgUrl = resolveProductPrimaryImage(item);
  var heartFill = isSaved ? '#e11d48' : 'none';
  var heartStroke = isSaved ? '#e11d48' : '#787e7a';

  return (
    '<article class="product-card" onclick="openItemDetail(\'' + safeId + '\')">' +
      '<div class="card-media">' +
        '<img src="' + escapeAttr(imgUrl) + '" alt="' + escapeAttr(item.nama) + '" loading="lazy" onerror="this.onerror=null; this.src=\'https://placehold.co/600x600/e8efe9/0d2b1d?text=AURUM+PROJECT\';">' +
        '<button type="button" class="wish-btn ' + (isSaved ? 'saved' : '') + '" aria-label="Simpan Favorit" onclick="event.stopPropagation(); toggleWishlist(\'' + safeId + '\')">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="' + heartFill + '" stroke="' + heartStroke + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>' +
          '</svg>' +
        '</button>' +
      '</div>' +
      '<div class="card-body">' +
        '<div class="card-meta-row">' +
          inlineBadgeHtml +
          '<span class="card-cat">' + safeCat + '</span>' +
        '</div>' +
        '<h3 class="card-title">' + safeTitle + '</h3>' +
        '<p class="card-sub">' + safeSub + '</p>' +
        '<div class="card-footer">' +
          '<div>' + safeOld + '<span class="card-price">' + safePrice + '</span></div>' +
          '<button type="button" class="card-demo-pill" title="Langsung Coba Simulasi Live Demo" onclick="event.stopPropagation(); openDirectItemDemo(\'' + safeId + '\')">' +
            '<svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor">' +
              '<polygon points="5 3 19 12 5 21 5 3"></polygon>' +
            '</svg>' +
            '<span>Demo</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</article>'
  );
}

function openDirectItemDemo(itemId) {
  var target = null;
  var allKnown = collectAllKnownItems();
  for (var i = 0; i < allKnown.length; i++) {
    if (allKnown[i].id === itemId) {
      target = allKnown[i];
      break;
    }
  }
  if (!target) {
    return;
  }

  var hasDemoLink = Boolean(String(target.urlDemo || '').trim());
  var hasTargetLink = Boolean(String(target.urlTujuan || '').trim());
  if (!hasDemoLink && !hasTargetLink) {
    showToast('Simulasi demo sedang disiapkan. Menampilkan rincian karya...');
    openItemDetail(target.id, target);
    return;
  }

  appState.currentDetailItem = target;
  appState.selectedColorObj = null;

  var rawVars = String(target.daftarVarian || '').split(',');
  var firstPaid = null;
  for (var v = 0; v < rawVars.length; v++) {
    var seg = String(rawVars[v] || '').trim().split('|');
    if (seg[0] && !isFreeOrBonusVariant(seg[1])) {
      firstPaid = {
        name: String(seg[0]).trim(),
        price: formatRupiahDisplay(seg[1] || target.hargaTampil)
      };
      break;
    }
  }
  appState.selectedVariantObj = firstPaid || {
    name: 'Paket Standar',
    price: formatRupiahDisplay(target.hargaTampil)
  };
  appState.selectedVariantIndex = 0;

  openInAppDevicePreview();
}

// ==========================================================================
// 4B. SHOWCASE "DIPERCAYA BISNIS & KLIEN" (LOGO KLIK KE SOSMED + TESTIMONI)
// ==========================================================================
function renderPartnerShowcaseSection() {
  var sectionEl = document.getElementById('partnerShowcaseSection');
  var logosRowEl = document.getElementById('partnerLogosRow');
  var spotEl = document.getElementById('partnerTestiSpotlight');
  var viewAllBtn = document.getElementById('btnViewAllPartners');

  if (!sectionEl || !logosRowEl) {
    return;
  }

  var isPartnerEnabled = (String(appState.settings.tampil_partner || 'YA').toUpperCase() !== 'TIDAK');
  var list = Array.isArray(appState.partners) ? appState.partners : [];

  if (!isPartnerEnabled || list.length === 0) {
    sectionEl.style.display = 'none';
    return;
  }

  sectionEl.style.display = 'block';
  if (viewAllBtn) {
    viewAllBtn.textContent = 'Lihat Semua (' + list.length + ')';
  }

  var logosHtml = '';
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    var hasSosmed = Boolean(p.urlSosmed && String(p.urlSosmed).trim() !== '');
    var safePid = escapeAttr(p.id);
    var safeBiz = escapeHtml(p.namaBisnis || 'Partner AURUM');
    var safeSys = escapeHtml(p.sistemDigunakan || 'Klien AURUM');
    var monogram = escapeHtml(getBusinessMonogram(p.namaBisnis));

    var logoVisualHtml = '';
    if (p.logoUrl && String(p.logoUrl).trim() !== '') {
      logoVisualHtml =
        '<img src="' + escapeAttr(p.logoUrl) + '" alt="' + escapeAttr(p.namaBisnis) + '" loading="lazy" onerror="this.style.display=\'none\'; this.nextElementSibling.style.display=\'flex\';">' +
        '<div class="partner-monogram" style="display:none;">' + monogram + '</div>';
    } else {
      logoVisualHtml = '<div class="partner-monogram">' + monogram + '</div>';
    }

    var extBadgeHtml = hasSosmed
      ? '<span class="partner-ext-badge" title="Buka Profil Sosmed / Lokasi Bisnis">' +
          '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<line x1="7" y1="17" x2="17" y2="7"></line>' +
            '<polyline points="7 7 17 7 17 17"></polyline>' +
          '</svg>' +
        '</span>'
      : '';

    var clickAttr = hasSosmed ? ' onclick="openPartnerSocialLink(\'' + safePid + '\')"' : '';

    logosHtml +=
      '<div class="partner-logo-card ' + (hasSosmed ? 'clickable' : '') + '"' + clickAttr + '>' +
        '<div class="partner-logo-frame">' +
          logoVisualHtml +
          extBadgeHtml +
        '</div>' +
        '<div class="partner-biz-name">' + safeBiz + '</div>' +
        '<div class="partner-sys-name">' + safeSys + '</div>' +
      '</div>';
  }
  logosRowEl.innerHTML = logosHtml;

  var testiList = getPartnersWithTestimonial();
  if (!spotEl) {
    return;
  }

  if (testiList.length === 0) {
    spotEl.style.display = 'none';
    appState.currentSpotlightPartner = null;
    return;
  }

  spotEl.style.display = 'block';
  renderPartnerSpotlightSlide(appState.partnerSpotIndex % testiList.length);
}

function getPartnersWithTestimonial() {
  var list = Array.isArray(appState.partners) ? appState.partners : [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].isiTestimoni && String(list[i].isiTestimoni).trim() !== '') {
      out.push(list[i]);
    }
  }
  return out;
}

function renderPartnerSpotlightSlide(idx) {
  var testiList = getPartnersWithTestimonial();
  if (testiList.length === 0) {
    return;
  }
  var safeIdx = (idx + testiList.length) % testiList.length;
  appState.partnerSpotIndex = safeIdx;
  var cur = testiList[safeIdx];
  appState.currentSpotlightPartner = cur;

  var quoteEl = document.getElementById('partnerSpotQuote');
  var authorEl = document.getElementById('partnerSpotAuthor');
  var bizEl = document.getElementById('partnerSpotBiz');
  var sosmedBtn = document.getElementById('partnerSpotSosmedBtn');
  var dotsEl = document.getElementById('partnerTestiDots');

  if (quoteEl) {
    quoteEl.textContent = '"' + String(cur.isiTestimoni || '').trim() + '"';
  }
  if (authorEl) {
    authorEl.textContent = cur.namaKlien ? cur.namaKlien : cur.namaBisnis;
  }
  if (bizEl) {
    var prefixBiz = (cur.namaKlien && cur.namaBisnis) ? (cur.namaBisnis + ' • ') : '';
    bizEl.textContent = prefixBiz + (cur.sistemDigunakan || 'Klien AURUM');
  }
  if (sosmedBtn) {
    var hasUrl = Boolean(cur.urlSosmed && String(cur.urlSosmed).trim() !== '');
    sosmedBtn.style.display = hasUrl ? 'inline-flex' : 'none';
  }

  if (dotsEl) {
    if (testiList.length <= 1) {
      dotsEl.innerHTML = '';
    } else {
      var dHtml = '';
      for (var d = 0; d < testiList.length; d++) {
        dHtml += '<button type="button" class="partner-testi-dot ' + (d === safeIdx ? 'active' : '') + '" aria-label="Testimoni ' + (d + 1) + '" onclick="manualSetPartnerSlide(' + d + ')"></button>';
      }
      dotsEl.innerHTML = dHtml;
    }
  }
}

function manualSetPartnerSlide(idx) {
  renderPartnerSpotlightSlide(idx);
  startPartnerSpotlightAutoSlider();
}

function startPartnerSpotlightAutoSlider() {
  if (appState.partnerSpotTimer) {
    clearInterval(appState.partnerSpotTimer);
  }
  appState.partnerSpotTimer = setInterval(function() {
    var testiList = getPartnersWithTestimonial();
    if (appState.activeTab === 'home' && !document.hidden && testiList.length > 1) {
      renderPartnerSpotlightSlide((appState.partnerSpotIndex + 1) % testiList.length);
    }
  }, 6200);
}

function initPartnerSpotlightSwipe() {
  var spotEl = document.getElementById('partnerTestiSpotlight');
  if (!spotEl || appState.partnerSwipeBound) {
    return;
  }
  appState.partnerSwipeBound = true;

  var startX = 0;
  var startY = 0;
  var tracking = false;

  spotEl.addEventListener('touchstart', function(e) {
    if (!e.touches || e.touches.length !== 1) {
      return;
    }
    if (e.target && (e.target.closest('.partner-testi-link-btn') || e.target.closest('.partner-testi-dot'))) {
      return;
    }
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });

  spotEl.addEventListener('touchend', function(e) {
    if (!tracking || !e.changedTouches || e.changedTouches.length === 0) {
      return;
    }
    tracking = false;
    var diffX = e.changedTouches[0].clientX - startX;
    var diffY = e.changedTouches[0].clientY - startY;
    if (Math.abs(diffX) > 34 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        manualSetPartnerSlide(appState.partnerSpotIndex + 1);
      } else {
        manualSetPartnerSlide(appState.partnerSpotIndex - 1);
      }
    }
  }, { passive: true });
}

function openPartnerSocialLink(partnerId) {
  var list = Array.isArray(appState.partners) ? appState.partners : [];
  var target = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === partnerId) {
      target = list[i];
      break;
    }
  }
  if (!target || !target.urlSosmed) {
    return;
  }
  logInteractionAsync(target.id, target.namaBisnis, 'Partner Sosmed', 'Klik_Partner_Sosmed');
  window.open(target.urlSosmed, '_blank', 'noopener,noreferrer');
}

function openSpotlightPartnerSosmed() {
  if (appState.currentSpotlightPartner && appState.currentSpotlightPartner.id) {
    openPartnerSocialLink(appState.currentSpotlightPartner.id);
  }
}

function openAllPartnersSheet() {
  var listEl = document.getElementById('allPartnersSheetList');
  var list = Array.isArray(appState.partners) ? appState.partners : [];

  if (!listEl) {
    return;
  }

  if (list.length === 0) {
    listEl.innerHTML = '<p style="font-size:12px; color:var(--text-muted);">Belum ada data partner bisnis.</p>';
  } else {
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var hasSosmed = Boolean(p.urlSosmed && String(p.urlSosmed).trim() !== '');
      var monogram = escapeHtml(getBusinessMonogram(p.namaBisnis));

      var logoHtml = (p.logoUrl && String(p.logoUrl).trim() !== '')
        ? '<img src="' + escapeAttr(p.logoUrl) + '" alt="' + escapeAttr(p.namaBisnis) + '" onerror="this.style.display=\'none\'; this.nextElementSibling.style.display=\'flex\';"><div class="partner-monogram" style="display:none; font-size:13px;">' + monogram + '</div>'
        : '<div class="partner-monogram" style="font-size:13px;">' + monogram + '</div>';

      var sosmedBtnHtml = hasSosmed
        ? '<button type="button" class="partner-testi-link-btn" onclick="openPartnerSocialLink(\'' + escapeAttr(p.id) + '\')">' +
            '<span>Cek Profil</span>' +
            '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
              '<line x1="7" y1="17" x2="17" y2="7"></line>' +
              '<polyline points="7 7 17 7 17 17"></polyline>' +
            '</svg>' +
          '</button>'
        : '';

      var quoteHtml = (p.isiTestimoni && String(p.isiTestimoni).trim() !== '')
        ? '<div class="partner-sheet-quote">"' + escapeHtml(p.isiTestimoni) + '"' +
            (p.namaKlien ? '<div style="font-style:normal; font-weight:800; color:var(--dark-pine); font-size:10px; margin-top:4px;">— ' + escapeHtml(p.namaKlien) + '</div>' : '') +
          '</div>'
        : '';

      html +=
        '<div class="partner-sheet-card">' +
          '<div class="partner-sheet-head">' +
            '<div class="partner-sheet-left">' +
              '<div class="partner-sheet-logo">' + logoHtml + '</div>' +
              '<div style="min-width:0;">' +
                '<div style="font-size:12.5px; font-weight:800; color:var(--text-main);">' + escapeHtml(p.namaBisnis) + '</div>' +
                '<div style="font-size:10.5px; font-weight:700; color:var(--organic-lime-dark);">' + escapeHtml(p.sistemDigunakan) + '</div>' +
              '</div>' +
            '</div>' +
            sosmedBtnHtml +
          '</div>' +
          quoteHtml +
        '</div>';
    }
    listEl.innerHTML = html;
  }

  var backdrop = document.getElementById('partnerSheetBackdrop');
  if (backdrop && !backdrop.classList.contains('open')) {
    var scrollBody = backdrop.querySelector('.sheet-body-scroll');
    if (scrollBody) {
      scrollBody.scrollTop = 0;
    }
    backdrop.classList.add('open');
    pushOverlayHistoryState('partnerSheet');
  }
}

// ==========================================================================
// 5. LAYAR DETAIL KARYA, POLA HYBRID INCLUDE PAKET, 4 JAMINAN CUSTOM & 3 LANGKAH
// ==========================================================================
function openItemDetail(itemId, explicitItemObj) {
  var target = explicitItemObj || null;
  if (!target) {
    var allKnown = collectAllKnownItems();
    for (var i = 0; i < allKnown.length; i++) {
      if (allKnown[i].id === itemId) {
        target = allKnown[i];
        break;
      }
    }
  }
  if (!target) {
    return;
  }

  appState.currentDetailItem = target;
  appState.selectedColorObj = null;

  var slides = [];
  var primaryImg = resolveProductPrimaryImage(target);
  if (primaryImg) {
    slides.push(primaryImg);
  }
  if (target.galeriGambar) {
    var extraImgs = String(target.galeriGambar).split(';');
    for (var g = 0; g < extraImgs.length; g++) {
      var cleanUrl = String(extraImgs[g] || '').trim();
      if (cleanUrl && slides.indexOf(cleanUrl) === -1) {
        slides.push(cleanUrl);
      }
    }
  }
  if (slides.length === 0) {
    slides.push('https://placehold.co/600x600/e8efe9/0d2b1d?text=AURUM+PROJECT');
  }
  appState.galleryImages = slides;
  appState.galleryIndex = 0;
  renderDetailGallery();

  document.getElementById('detailCategory').textContent = target.kategori + (target.subLabel ? ' • ' + target.subLabel : '');
  document.getElementById('detailTitle').textContent = target.nama;
  document.getElementById('detailDesc').textContent = target.deskripsiLengkap || target.deskripsiSingkat;

  var ratingStrip = document.getElementById('detailRatingStrip');
  if (target.ratingTerjual) {
    ratingStrip.style.display = 'inline-flex';
    document.getElementById('detailRatingText').textContent = target.ratingTerjual;
  } else {
    ratingStrip.style.display = 'none';
  }

  var catLower = String(target.kategori || '').trim().toLowerCase();
  var isReadyProduct = (catLower === 'produk siap pakai');
  var isCustomBusinessOrWeb = (catLower === 'web app custom' || catLower === 'pembuatan website');

  var slotBadge = document.getElementById('detailSlotBadge');
  if (slotBadge) {
    slotBadge.style.display = isReadyProduct ? 'none' : 'inline-flex';
  }

  var guaranteeCard = document.getElementById('customGuaranteeCard');
  if (guaranteeCard) {
    guaranteeCard.style.display = isCustomBusinessOrWeb ? 'block' : 'none';
  }

  var promoBox = document.getElementById('detailPromoCodeBox');
  var promoValEl = document.getElementById('detailPromoCodeVal');
  var cleanPromo = String(target.kodePromo || '').trim();
  if (promoBox && promoValEl) {
    if (cleanPromo) {
      promoValEl.textContent = cleanPromo;
      promoBox.style.display = 'flex';
    } else {
      promoBox.style.display = 'none';
    }
  }

  renderDetailColorSwatches(target);
  renderDetailVariantCards(target);
  renderDetailHowToUseSteps(target);

  var cocokCard = document.getElementById('cocokCardWrap');
  var cocokList = document.getElementById('detailCocokList');
  if (target.cocokUntuk) {
    var cocokItems = String(target.cocokUntuk).split(';');
    var cocokHtml = '';
    for (var c = 0; c < cocokItems.length; c++) {
      var cTxt = String(cocokItems[c] || '').trim();
      if (cTxt) {
        cocokHtml +=
          '<li>' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#689f38" stroke-width="2.6" style="flex-shrink:0; margin-top:2px;">' +
              '<polyline points="20 6 9 17 4 12"></polyline>' +
            '</svg>' +
            '<span>' + escapeHtml(cTxt) + '</span>' +
          '</li>';
      }
    }
    if (cocokHtml) {
      cocokList.innerHTML = cocokHtml;
      cocokCard.style.display = 'block';
    } else {
      cocokCard.style.display = 'none';
    }
  } else {
    cocokCard.style.display = 'none';
  }

  var featList = document.getElementById('detailFeatures');
  var rawFeatures = String(target.daftarFitur || '').split(';');
  var featHtml = '';
  for (var f = 0; f < rawFeatures.length; f++) {
    var fText = String(rawFeatures[f] || '').trim();
    if (fText) {
      featHtml +=
        '<li>' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#689f38" stroke-width="2.6" style="flex-shrink:0; margin-top:1px;">' +
            '<polyline points="20 6 9 17 4 12"></polyline>' +
          '</svg>' +
          '<span>' + escapeHtml(fText) + '</span>' +
        '</li>';
    }
  }
  featList.innerHTML = featHtml;

  var reviewCard = document.getElementById('reviewCardWrap');
  if (target.ulasanKlien) {
    var revParts = String(target.ulasanKlien).split('|');
    var revAuthor = revParts[0] ? String(revParts[0]).trim() : 'Klien AURUM';
    var revQuote = revParts[1] ? String(revParts[1]).trim() : String(target.ulasanKlien).trim();
    document.getElementById('detailReviewQuote').textContent = '"' + revQuote + '"';
    document.getElementById('detailReviewAuthor').textContent = '— ' + revAuthor;
    reviewCard.style.display = 'block';
  } else {
    reviewCard.style.display = 'none';
  }

  var ctaTextEl = document.getElementById('detailPrimaryCtaText');
  if (isReadyProduct) {
    ctaTextEl.textContent = 'Dapatkan di Lynk.id';
  } else if (catLower === 'undangan digital') {
    ctaTextEl.textContent = 'Pesan Tema Ini';
  } else if (catLower === 'pembuatan website') {
    ctaTextEl.textContent = 'Request Website Ini';
  } else {
    ctaTextEl.textContent = 'Request Sistem Ini';
  }

  updateDetailWishlistIcon();

  var detailScroll = document.getElementById('detailScrollBody');
  if (detailScroll) {
    detailScroll.scrollTop = 0;
  }

  var screen = document.getElementById('detailScreen');
  var wasOpen = screen.classList.contains('open');
  screen.classList.add('open');
  screen.setAttribute('aria-hidden', 'false');
  if (!wasOpen) {
    pushOverlayHistoryState('detail');
  }
}

function closeDetail() {
  var screen = document.getElementById('detailScreen');
  if (!screen || !screen.classList.contains('open')) {
    return;
  }
  screen.classList.remove('open');
  screen.setAttribute('aria-hidden', 'true');
  popOverlayHistoryIfNeeded();
}

function renderDetailIncludePackage(target, selectedVariantObj, selectedIndex, totalPaidCount) {
  var cardEl = document.getElementById('includePackageCard');
  var listEl = document.getElementById('detailIncludeList');
  var tierBox = document.getElementById('includePackageTierHighlight');
  var tierText = document.getElementById('includePackageTierHighlightText');

  if (!cardEl || !listEl) {
    return;
  }

  var showUpsellBanner = Boolean(
    selectedVariantObj &&
    typeof selectedIndex === 'number' &&
    selectedIndex > 0 &&
    typeof totalPaidCount === 'number' &&
    totalPaidCount >= 2
  );

  if (tierBox && tierText) {
    if (showUpsellBanner) {
      tierText.textContent = '+ Tambahan Khusus Paket Ini: ' + selectedVariantObj.name;
      tierBox.style.display = 'flex';
    } else {
      tierBox.style.display = 'none';
    }
  }

  var rawInclude = String((target && target.includePaket) || '').trim();
  var parts = rawInclude ? rawInclude.split(';') : [];
  var html = '';
  for (var i = 0; i < parts.length; i++) {
    var itemTxt = String(parts[i] || '').trim();
    if (itemTxt) {
      html +=
        '<li>' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#689f38" stroke-width="2.6" style="flex-shrink:0; margin-top:2px;">' +
            '<polyline points="20 6 9 17 4 12"></polyline>' +
          '</svg>' +
          '<span>' + escapeHtml(itemTxt) + '</span>' +
        '</li>';
    }
  }

  listEl.innerHTML = html;
  if (html || showUpsellBanner) {
    cardEl.style.display = 'block';
  } else {
    cardEl.style.display = 'none';
  }
}

function renderDetailHowToUseSteps(target) {
  var catLower = String((target && target.kategori) || '').trim().toLowerCase();
  var headerTitleEl = document.getElementById('detailStepsHeaderTitle');

  var s1Title = document.getElementById('htuStep1Title');
  var s1Desc = document.getElementById('htuStep1Desc');
  var s1Icon = document.getElementById('htuStep1Icon');

  var s2Title = document.getElementById('htuStep2Title');
  var s2Desc = document.getElementById('htuStep2Desc');
  var s2Icon = document.getElementById('htuStep2Icon');

  var s3Title = document.getElementById('htuStep3Title');
  var s3Desc = document.getElementById('htuStep3Desc');
  var s3Icon = document.getElementById('htuStep3Icon');

  if (!headerTitleEl || !s1Title || !s2Title || !s3Title) {
    return;
  }

  if (catLower === 'undangan digital') {
    headerTitleEl.textContent = '3 Langkah Pembuatan Undangan';

    s1Title.textContent = '1. Pilih Tema & Isi Form Request';
    s1Desc.textContent = 'Kirimkan data mempelai, jadwal akad/resepsi, titik Google Maps & foto.';
    if (s1Icon) {
      s1Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>' +
          '<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>' +
        '</svg>';
    }

    s2Title.textContent = '2. Proses Desain & Revisi Cepat';
    s2Desc.textContent = 'Tim AURUM merakit undangan digital Anda hingga tampil rapi dan siap sebar.';
    if (s2Icon) {
      s2Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>' +
          '<polyline points="2 17 12 22 22 17"></polyline>' +
          '<polyline points="2 12 12 17 22 12"></polyline>' +
        '</svg>';
    }

    s3Title.textContent = '3. Siap Sebar Link Undangan';
    s3Desc.textContent = 'Dapatkan link undangan lengkap dengan generator nama tamu & RSVP.';
    if (s3Icon) {
      s3Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<line x1="22" y1="2" x2="11" y2="13"></line>' +
          '<polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>' +
        '</svg>';
    }
  } else if (catLower === 'pembuatan website') {
    headerTitleEl.textContent = '3 Langkah Pembuatan Website';

    s1Title.textContent = '1. Pilih Konsep & Isi Form Request';
    s1Desc.textContent = 'Sampaikan profil usaha, struktur halaman, referensi desain & materi konten Anda.';
    if (s1Icon) {
      s1Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="12" cy="12" r="10"></circle>' +
          '<line x1="2" y1="12" x2="22" y2="12"></line>' +
          '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>' +
        '</svg>';
    }

    s2Title.textContent = '2. Desain UI/UX, Coding & Revisi';
    s2Desc.textContent = 'Tim AURUM membangun website responsif mobile & desktop disertai link pratinjau.';
    if (s2Icon) {
      s2Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<polyline points="16 18 22 12 16 6"></polyline>' +
          '<polyline points="8 6 2 12 8 18"></polyline>' +
        '</svg>';
    }

    s3Title.textContent = '3. Website Online & Siap Pakai';
    s3Desc.textContent = 'Serah terima akses penuh, terhubung ke WhatsApp bisnis Anda + panduan kelola.';
    if (s3Icon) {
      s3Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>' +
          '<polyline points="22 4 12 14.01 9 11.01"></polyline>' +
        '</svg>';
    }
  } else if (catLower === 'web app custom') {
    headerTitleEl.textContent = '3 Langkah Pemesanan & Setup';

    s1Title.textContent = '1. Coba Demo & Ajukan Request';
    s1Desc.textContent = 'Jajal simulasi sistem lalu isi form request atau konsultasi via WhatsApp.';
    if (s1Icon) {
      s1Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<polygon points="5 3 19 12 5 21 5 3"></polygon>' +
        '</svg>';
    }

    s2Title.textContent = '2. Penyesuaian Sistem & Setup';
    s2Desc.textContent = 'Tim AURUM menyiapkan & menyesuaikan alur fitur sesuai operasional usaha Anda.';
    if (s2Icon) {
      s2Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="12" cy="12" r="3"></circle>' +
          '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>' +
        '</svg>';
    }

    s3Title.textContent = '3. Serah Terima & Siap Operasional';
    s3Desc.textContent = 'Aplikasi terpasang di Google Drive / Cloud akun usaha Anda + pendampingan penuh.';
    if (s3Icon) {
      s3Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>' +
          '<polyline points="22 4 12 14.01 9 11.01"></polyline>' +
        '</svg>';
    }
  } else {
    headerTitleEl.textContent = '3 Langkah Cara Pakai';

    s1Title.textContent = '1. Checkout di Lynk.id';
    s1Desc.textContent = 'Pilih paket layanan yang paling sesuai dengan kebutuhan Anda.';
    if (s1Icon) {
      s1Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M9 11l3 3L22 4"></path>' +
          '<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>' +
        '</svg>';
    }

    s2Title.textContent = '2. Salin 1 Klik ke Google Drive';
    s2Desc.textContent = 'Simpan salinan pribadi langsung di akun Google Drive Anda sendiri.';
    if (s2Icon) {
      s2Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>' +
          '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>' +
        '</svg>';
    }

    s3Title.textContent = '3. Langsung Pakai Selamanya';
    s3Desc.textContent = 'Dilengkapi panduan lengkap & dibantu Admin WA sampai bisa.';
    if (s3Icon) {
      s3Icon.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
          '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>' +
        '</svg>';
    }
  }
}

function initDetailGallerySwipe() {
  var wrap = document.getElementById('detailMediaWrap');
  if (!wrap || appState.gallerySwipeBound) {
    return;
  }
  appState.gallerySwipeBound = true;

  var startX = 0;
  var startY = 0;
  var isTracking = false;

  wrap.addEventListener('touchstart', function(e) {
    if (!e.touches || e.touches.length !== 1) {
      return;
    }
    if (e.target && e.target.closest('.gallery-nav-btn')) {
      return;
    }
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    isTracking = true;
  }, { passive: true });

  wrap.addEventListener('touchend', function(e) {
    if (!isTracking || !e.changedTouches || e.changedTouches.length === 0) {
      return;
    }
    isTracking = false;
    var endX = e.changedTouches[0].clientX;
    var endY = e.changedTouches[0].clientY;
    var diffX = endX - startX;
    var diffY = endY - startY;

    if (Math.abs(diffX) > 36 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        stepDetailGallery(1);
      } else {
        stepDetailGallery(-1);
      }
    }
  }, { passive: true });

  var pointerDown = false;
  var ptrStartX = 0;
  var ptrStartY = 0;

  wrap.addEventListener('pointerdown', function(e) {
    if (e.pointerType === 'touch') {
      return;
    }
    if (e.target && e.target.closest('.gallery-nav-btn')) {
      return;
    }
    pointerDown = true;
    ptrStartX = e.clientX;
    ptrStartY = e.clientY;
  });

  wrap.addEventListener('pointerup', function(e) {
    if (!pointerDown || e.pointerType === 'touch') {
      return;
    }
    pointerDown = false;
    var diffX = e.clientX - ptrStartX;
    var diffY = e.clientY - ptrStartY;
    if (Math.abs(diffX) > 36 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        stepDetailGallery(1);
      } else {
        stepDetailGallery(-1);
      }
    }
  });

  wrap.addEventListener('pointercancel', function() {
    pointerDown = false;
  });
}

function renderDetailGallery() {
  var wrap = document.getElementById('detailMediaWrap');
  var dotsWrap = document.getElementById('detailGalleryDots');
  var total = appState.galleryImages.length;
  var curUrl = appState.galleryImages[appState.galleryIndex] || appState.galleryImages[0];

  var navButtons = '';
  if (total > 1) {
    navButtons =
      '<button type="button" class="gallery-nav-btn prev" aria-label="Slide Sebelumnya" onclick="stepDetailGallery(-1)">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>' +
      '</button>' +
      '<button type="button" class="gallery-nav-btn next" aria-label="Slide Berikutnya" onclick="stepDetailGallery(1)">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>' +
      '</button>';
  }

  wrap.innerHTML =
    '<img src="' + escapeAttr(curUrl) + '" alt="Pratinjau Karya" onerror="this.onerror=null; this.src=\'https://placehold.co/600x600/e8efe9/0d2b1d?text=AURUM+PROJECT\';">' +
    navButtons;

  var dotsHtml = '';
  for (var i = 0; i < total; i++) {
    dotsHtml += '<button type="button" class="detail-dot ' + (i === appState.galleryIndex ? 'active' : '') + '" aria-label="Gambar ' + (i + 1) + '" onclick="setDetailGallerySlide(' + i + ')"></button>';
  }
  dotsWrap.innerHTML = dotsHtml;
}

function stepDetailGallery(delta) {
  var total = appState.galleryImages.length;
  if (total <= 1) {
    return;
  }
  appState.galleryIndex = (appState.galleryIndex + delta + total) % total;
  renderDetailGallery();
}

function setDetailGallerySlide(idx) {
  appState.galleryIndex = idx;
  renderDetailGallery();
}

function renderDetailColorSwatches(target) {
  var section = document.getElementById('detailColorSection');
  var wrap = document.getElementById('detailColorSwatchesWrap');
  var heroBox = document.getElementById('detailHeroBox');

  if (heroBox) {
    heroBox.style.borderColor = '';
    heroBox.style.backgroundColor = '';
  }

  var rawColors = String(target.pilihanWarna || '').trim();
  if (!rawColors) {
    section.style.display = 'none';
    return;
  }

  var parts = rawColors.split(',');
  var parsedColors = [];
  for (var i = 0; i < parts.length; i++) {
    var seg = String(parts[i] || '').trim().split(':');
    if (seg[0]) {
      parsedColors.push({
        name: String(seg[0]).trim(),
        primary: String(seg[1] || '#62734a').trim(),
        accent: String(seg[2] || '#facc15').trim()
      });
    }
  }

  if (parsedColors.length === 0) {
    section.style.display = 'none';
    return;
  }

  appState.selectedColorObj = parsedColors[0];
  section.style.display = 'block';

  var html = '';
  for (var c = 0; c < parsedColors.length; c++) {
    var col = parsedColors[c];
    html +=
      '<button type="button" class="color-swatch-btn ' + (c === 0 ? 'active' : '') + '" ' +
        'data-cname="' + escapeAttr(col.name) + '" ' +
        'data-cprimary="' + escapeAttr(col.primary) + '" ' +
        'data-caccent="' + escapeAttr(col.accent) + '" ' +
        'onclick="selectThemeColorSwatch(this)">' +
        '<span class="color-swatch-dot" style="background: linear-gradient(135deg, ' + escapeAttr(col.primary) + ' 55%, ' + escapeAttr(col.accent) + ' 55%);"></span>' +
        '<span>' + escapeHtml(col.name) + '</span>' +
      '</button>';
  }
  wrap.innerHTML = html;
  applyColorSwatchVisual(parsedColors[0]);
}

function selectThemeColorSwatch(btnEl) {
  var all = document.querySelectorAll('.color-swatch-btn');
  for (var i = 0; i < all.length; i++) {
    all[i].classList.remove('active');
  }
  btnEl.classList.add('active');

  var colorObj = {
    name: btnEl.getAttribute('data-cname') || '',
    primary: btnEl.getAttribute('data-cprimary') || '#62734a',
    accent: btnEl.getAttribute('data-caccent') || '#facc15'
  };
  appState.selectedColorObj = colorObj;
  applyColorSwatchVisual(colorObj);
}

function applyColorSwatchVisual(colorObj) {
  var heroBox = document.getElementById('detailHeroBox');
  var catLabel = document.getElementById('detailCategory');
  if (heroBox && colorObj) {
    heroBox.style.borderColor = colorObj.primary;
  }
  if (catLabel && colorObj) {
    catLabel.style.color = colorObj.primary;
  }
}

function renderDetailVariantCards(target) {
  var wrap = document.getElementById('variantCardsWrap');
  var bonusCardEl = document.getElementById('bonusIncludedCard');
  var bonusListEl = document.getElementById('detailBonusIncludedList');

  var rawVars = String(target.daftarVarian || '').split(',');
  var paidVariants = [];
  var bonusItems = [];

  for (var i = 0; i < rawVars.length; i++) {
    var seg = String(rawVars[i] || '').trim().split('|');
    if (seg[0]) {
      var vName = String(seg[0]).trim();
      var vRawPrice = seg[1] ? String(seg[1]).trim() : '';
      var vBonusDesc = seg[2] ? String(seg[2]).trim() : '';
      var vPopular = (seg[3] && String(seg[3]).trim() === '1');

      if (isFreeOrBonusVariant(vRawPrice)) {
        bonusItems.push({
          name: vName,
          desc: vBonusDesc
        });
      } else {
        var formattedVarPrice = formatRupiahDisplay(vRawPrice || target.hargaTampil);
        paidVariants.push({
          name: vName,
          price: formattedVarPrice,
          bonus: vBonusDesc,
          popular: vPopular
        });
      }
    }
  }

  if (paidVariants.length === 0) {
    paidVariants.push({
      name: 'Paket Standar',
      price: formatRupiahDisplay(target.hargaTampil),
      bonus: 'Akses lengkap sesuai deskripsi karya AURUM.',
      popular: false
    });
  }

  var canShowPopularTag = (paidVariants.length >= 2);
  appState.selectedVariantObj = paidVariants[0];
  appState.selectedVariantIndex = 0;

  var html = '';
  for (var v = 0; v < paidVariants.length; v++) {
    var itemVar = paidVariants[v];
    var popBadge = (canShowPopularTag && itemVar.popular)
      ? '<span class="variant-popular-tag">PALING BANYAK DIPILIH</span>'
      : '';
    var bonusHtml = itemVar.bonus
      ? '<div class="variant-card-bonus">' + escapeHtml(itemVar.bonus) + '</div>'
      : '';

    html +=
      '<div class="variant-card ' + (v === 0 ? 'active' : '') + '" ' +
        'data-vidx="' + v + '" ' +
        'data-vtotal="' + paidVariants.length + '" ' +
        'data-vname="' + escapeAttr(itemVar.name) + '" ' +
        'data-vprice="' + escapeAttr(itemVar.price) + '" ' +
        'onclick="selectVariantCard(this)">' +
        popBadge +
        '<div class="variant-card-head">' +
          '<span class="variant-card-name">' + escapeHtml(itemVar.name) + '</span>' +
          '<span class="variant-card-price">' + escapeHtml(itemVar.price) + '</span>' +
        '</div>' +
        bonusHtml +
      '</div>';
  }
  wrap.innerHTML = html;

  if (bonusCardEl && bonusListEl) {
    if (bonusItems.length > 0) {
      var bHtml = '';
      for (var b = 0; b < bonusItems.length; b++) {
        var bObj = bonusItems[b];
        var labelHtml = '<strong>' + escapeHtml(bObj.name) + '</strong>' + (bObj.desc ? ' — ' + escapeHtml(bObj.desc) : '');
        bHtml +=
          '<li>' +
            '<span>' + labelHtml + '</span>' +
            '<span class="bonus-included-badge">TERMASUK</span>' +
          '</li>';
      }
      bonusListEl.innerHTML = bHtml;
      bonusCardEl.style.display = 'block';
    } else {
      bonusListEl.innerHTML = '';
      bonusCardEl.style.display = 'none';
    }
  }

  updateDynamicPriceBar(target, paidVariants[0]);
  renderDetailIncludePackage(target, paidVariants[0], 0, paidVariants.length);
}

function selectVariantCard(cardEl) {
  var cards = document.querySelectorAll('.variant-card');
  for (var i = 0; i < cards.length; i++) {
    cards[i].classList.remove('active');
  }
  cardEl.classList.add('active');

  var vIdx = parseInt(cardEl.getAttribute('data-vidx') || '0', 10) || 0;
  var vTotal = parseInt(cardEl.getAttribute('data-vtotal') || '1', 10) || 1;
  var chosen = {
    name: cardEl.getAttribute('data-vname') || '',
    price: formatRupiahDisplay(cardEl.getAttribute('data-vprice') || '')
  };
  appState.selectedVariantObj = chosen;
  appState.selectedVariantIndex = vIdx;

  updateDynamicPriceBar(appState.currentDetailItem, chosen);
  renderDetailIncludePackage(appState.currentDetailItem, chosen, vIdx, vTotal);
}

function updateDynamicPriceBar(target, variantObj) {
  if (!target) {
    return;
  }
  var isReadyProduct = (target.kategori.toLowerCase() === 'produk siap pakai');
  document.getElementById('detailPriceLabel').textContent = isReadyProduct ? 'Harga Resmi' : 'Estimasi Paket';

  var formattedDefaultPrice = formatRupiahDisplay(target.hargaTampil);
  var formattedOldPrice = formatRupiahDisplay(target.hargaCoret);
  var activePrice = (variantObj && variantObj.price) ? formatRupiahDisplay(variantObj.price) : formattedDefaultPrice;

  var defaultDigits = extractNumericDigits(formattedDefaultPrice);
  var activeDigits = extractNumericDigits(activePrice);
  var isBaseTierPrice = (activePrice === formattedDefaultPrice) || (defaultDigits !== '' && defaultDigits === activeDigits);

  var oldPriceEl = document.getElementById('detailPriceOld');
  if (formattedOldPrice && isBaseTierPrice) {
    oldPriceEl.textContent = formattedOldPrice;
    oldPriceEl.style.display = 'block';
  } else {
    oldPriceEl.textContent = '';
    oldPriceEl.style.display = 'none';
  }

  document.getElementById('detailPriceVal').textContent = activePrice;
}

function copyCurrentPromoCode() {
  var item = appState.currentDetailItem;
  if (!item || !item.kodePromo) {
    return;
  }
  var code = String(item.kodePromo).trim();
  copyTextToClipboard(code, 'Kode voucher disalin: ' + code);
  logInteractionAsync(item.id, item.nama, item.kategori, 'Salin_Promo');
}

function copyCurrentItemDeepLink() {
  var item = appState.currentDetailItem;
  if (!item) {
    return;
  }

  var isPublicWebHost = (
    (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
    window.location.hostname &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  );
  var cleanBase = isPublicWebHost ? (window.location.origin + window.location.pathname) : AURUM_PUBLIC_CATALOG_URL;
  var shareUrl = cleanBase + '?produk=' + encodeURIComponent(item.id);
  copyTextToClipboard(shareUrl, 'Tautan produk berhasil disalin');
}

function copyTextToClipboard(textStr, successToast) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(textStr).then(function() {
      showToast(successToast);
    }).catch(function() {
      fallbackCopyText(textStr, successToast);
    });
  } else {
    fallbackCopyText(textStr, successToast);
  }
}

function fallbackCopyText(textStr, successToast) {
  var tempArea = document.createElement('textarea');
  tempArea.value = textStr;
  tempArea.style.position = 'fixed';
  tempArea.style.opacity = '0';
  document.body.appendChild(tempArea);
  tempArea.select();
  try {
    document.execCommand('copy');
    showToast(successToast);
  } catch (e) {
    showToast('Gagal menyalin teks');
  }
  document.body.removeChild(tempArea);
}

// ==========================================================================
// 6. FULL-DIMENSION LIVE DEMO VIEWPORT (SPINNER LOADING + AUTO-PAUSE MUSIK)
// ==========================================================================
function showDevicePreviewLoader() {
  var loaderEl = document.getElementById('previewLoadingOverlay');
  if (loaderEl) {
    loaderEl.classList.add('active');
  }
  clearTimeout(appState.previewLoaderTimer);
  appState.previewLoaderTimer = setTimeout(function() {
    hideDevicePreviewLoader();
  }, 8500);
}

function hideDevicePreviewLoader() {
  clearTimeout(appState.previewLoaderTimer);
  var loaderEl = document.getElementById('previewLoadingOverlay');
  if (loaderEl) {
    loaderEl.classList.remove('active');
  }
}

function openInAppDevicePreview() {
  var item = appState.currentDetailItem;
  if (!item) {
    return;
  }

  if (ambientAudioState.isPlaying) {
    ambientAudioState.wasPlayingBeforePreview = true;
    pauseAmbientMusic(true);
  } else {
    var isMusicEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
    ambientAudioState.wasPlayingBeforePreview = (isMusicEnabled && !ambientAudioState.userManuallyPaused);
  }

  var rawDemoUrl = String(item.urlDemo || item.urlTujuan || appState.settings.url_lynk_utama || '').trim();
  if (rawDemoUrl && !/^https?:\/\//i.test(rawDemoUrl)) {
    rawDemoUrl = 'https://' + rawDemoUrl;
  }
  var demoUrl = rawDemoUrl;

  logInteractionAsync(item.id, item.nama, item.kategori, 'Buka_Demo');

  document.getElementById('devicePreviewTitle').textContent = item.nama;
  var catLower = String(item.kategori || '').toLowerCase();
  var isReady = (catLower === 'produk siap pakai');
  document.getElementById('devicePreviewCtaText').textContent = isReady
    ? 'Dapatkan di Lynk.id'
    : (catLower === 'pembuatan website' ? 'Request Website Ini' : 'Pesan Tema / Sistem Ini');

  var iframeEl = document.getElementById('devicePreviewIframe');
  var fallbackOverlay = document.getElementById('deviceFallbackOverlay');

  if (iframeEl) {
    iframeEl.setAttribute('allow', 'camera *; microphone *; autoplay *; fullscreen *; geolocation *');
  }

  var isSpreadsheetPreview = (demoUrl.indexOf('docs.google.com/spreadsheets') !== -1 && demoUrl.indexOf('/preview') !== -1);
  var isBlockedDomain = (!demoUrl || (!isSpreadsheetPreview && (demoUrl.indexOf('docs.google.com') !== -1 || demoUrl.indexOf('lynk.id') !== -1)));

  if (isSpreadsheetPreview && window.innerWidth >= 520) {
    setDemoViewportMode('wide');
  } else {
    setDemoViewportMode('mobile');
  }

  var screen = document.getElementById('devicePreviewScreen');
  var wasAlreadyOpen = screen.classList.contains('open');

  if (isBlockedDomain) {
    hideDevicePreviewLoader();
    iframeEl.src = 'about:blank';
    fallbackOverlay.style.display = 'flex';
  } else {
    fallbackOverlay.style.display = 'none';
    showDevicePreviewLoader();
    if (wasAlreadyOpen) {
      iframeEl.src = 'about:blank';
      setTimeout(function() {
        iframeEl.src = demoUrl;
      }, 60);
    } else {
      iframeEl.src = demoUrl;
    }
  }

  screen.classList.add('open');
  screen.setAttribute('aria-hidden', 'false');
  if (!wasAlreadyOpen) {
    pushOverlayHistoryState('devicePreview');
  }
}

function reloadDevicePreviewFrame() {
  var item = appState.currentDetailItem;
  var iframeEl = document.getElementById('devicePreviewIframe');
  if (!item || !iframeEl) {
    return;
  }
  var demoUrl = String(item.urlDemo || item.urlTujuan || appState.settings.url_lynk_utama || '').trim();
  if (demoUrl && !/^https?:\/\//i.test(demoUrl)) {
    demoUrl = 'https://' + demoUrl;
  }
  showToast('Memuat ulang simulasi...');
  showDevicePreviewLoader();
  iframeEl.src = 'about:blank';
  setTimeout(function() {
    iframeEl.src = demoUrl;
  }, 90);
}

function setDemoViewportMode(mode) {
  appState.demoViewportMode = (mode === 'wide') ? 'wide' : 'mobile';
  var wrapper = document.getElementById('previewCanvasWrapper');
  var appShell = document.getElementById('appShell');
  var btnMob = document.getElementById('btnVpMobile');
  var btnWide = document.getElementById('btnVpWide');

  if (appState.demoViewportMode === 'wide') {
    if (wrapper) {
      wrapper.classList.remove('mode-mobile');
      wrapper.classList.add('mode-wide');
    }
    if (appShell) {
      appShell.classList.add('wide-preview-active');
    }
    if (btnMob) {
      btnMob.classList.remove('active');
    }
    if (btnWide) {
      btnWide.classList.add('active');
    }
  } else {
    if (wrapper) {
      wrapper.classList.remove('mode-wide');
      wrapper.classList.add('mode-mobile');
    }
    if (appShell) {
      appShell.classList.remove('wide-preview-active');
    }
    if (btnWide) {
      btnWide.classList.remove('active');
    }
    if (btnMob) {
      btnMob.classList.add('active');
    }
  }
}

function closeInAppDevicePreview() {
  var screen = document.getElementById('devicePreviewScreen');
  if (!screen || !screen.classList.contains('open')) {
    return;
  }
  hideDevicePreviewLoader();
  screen.classList.remove('open');
  screen.setAttribute('aria-hidden', 'true');

  var appShell = document.getElementById('appShell');
  if (appShell) {
    appShell.classList.remove('wide-preview-active');
  }

  var iframeEl = document.getElementById('devicePreviewIframe');
  if (iframeEl) {
    iframeEl.src = 'about:blank';
  }

  var isMusicEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
  if (ambientAudioState.wasPlayingBeforePreview && isMusicEnabled && !ambientAudioState.userManuallyPaused && !document.hidden) {
    ambientAudioState.wasPlayingBeforePreview = false;
    setTimeout(function() {
      startAmbientMusic();
    }, 150);
  } else {
    ambientAudioState.wasPlayingBeforePreview = false;
  }

  popOverlayHistoryIfNeeded();
}

function executePrimaryAction() {
  var item = appState.currentDetailItem;
  if (!item) {
    return;
  }

  var isReadyProduct = (item.kategori.toLowerCase() === 'produk siap pakai');
  logInteractionAsync(item.id, item.nama, item.kategori, 'Klik_Order');

  if (isReadyProduct) {
    var targetLynk = item.urlTujuan || appState.settings.url_lynk_utama;
    showToast('Mengarahkan ke Lynk.id resmi AURUM...');
    window.open(targetLynk, '_blank', 'noopener,noreferrer');
  } else {
    var baseFormUrl = appState.settings.url_form_request;
    var separator = baseFormUrl.indexOf('?') === -1 ? '?' : '&';
    var variantLabel = appState.selectedVariantObj ? appState.selectedVariantObj.name : '';
    var colorLabel = appState.selectedColorObj ? (' - Warna: ' + appState.selectedColorObj.name) : '';
    var fullRef = item.nama + (variantLabel ? ' (' + variantLabel + ')' : '') + colorLabel;

    var queryParams =
      'jenis=' + encodeURIComponent(item.kategori) +
      '&tema=' + encodeURIComponent(fullRef) +
      '&ref_id=' + encodeURIComponent(item.id);
    var finalUrl = baseFormUrl + separator + queryParams;

    showToast('Membuka Form Request AURUM...');
    window.open(finalUrl, '_blank', 'noopener,noreferrer');
  }
}

function askProductViaWhatsApp() {
  var item = appState.currentDetailItem;
  if (!item) {
    return;
  }

  logInteractionAsync(item.id, item.nama, item.kategori, 'Klik_WA');
  var waNum = appState.settings.nomor_wa_cs || '6282237998997';
  var paketName = (appState.selectedVariantObj && appState.selectedVariantObj.name)
    ? appState.selectedVariantObj.name
    : 'Paket Standar';
  var paketPrice = (appState.selectedVariantObj && appState.selectedVariantObj.price)
    ? formatRupiahDisplay(appState.selectedVariantObj.price)
    : formatRupiahDisplay(item.hargaTampil);
  var colNote = appState.selectedColorObj ? (' - Warna ' + appState.selectedColorObj.name) : '';

  var textMsg =
    'Halo AURUM PROJECT, saya tertarik dengan ' +
    item.nama +
    ' (' + paketName + ' - ' + paketPrice + colNote + ')' +
    ' di katalog dan ingin konsultasi lebih lanjut.';

  var waUrl = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(textMsg);
  window.open(waUrl, '_blank', 'noopener,noreferrer');
}

function openDirectRequest() {
  logInteractionAsync('DIRECT-REQ', 'Form Request Langsung', 'Custom Request', 'Klik_Order');
  window.open(appState.settings.url_form_request, '_blank', 'noopener,noreferrer');
}

function openExternalLink(type) {
  var s = appState.settings;
  var url = '';
  if (type === 'lynk') {
    url = s.url_lynk_utama;
  } else if (type === 'wa') {
    url = 'https://wa.me/' + s.nomor_wa_cs + '?text=' + encodeURIComponent('Halo AURUM PROJECT, saya ingin berkonsultasi mengenai produk/layanan digital AURUM.');
  } else if (type === 'ig') {
    url = 'https://instagram.com/' + String(s.username_ig || '').replace('@', '');
  }
  if (url) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function logInteractionAsync(idProduk, namaProduk, kategori, jenisAksi) {
  if (!isApiConfigured()) {
    return;
  }
  apiPostRequest({
    action: 'log',
    payload: {
      idProduk: String(idProduk || '-'),
      namaProduk: String(namaProduk || '-'),
      kategori: String(kategori || '-'),
      jenisAksi: String(jenisAksi || 'Klik_Aksi')
    }
  }).catch(function() {});
}

// ==========================================================================
// 7. WISHLIST (+ PENGHITUNG REAL-TIME), NAVIGASI ADAPTIF & BOTTOM SHEETS
// ==========================================================================
function updateSavedNavCounters() {
  var count = Array.isArray(appState.wishlist) ? appState.wishlist.length : 0;
  var labelText = count > 0 ? ('Tersimpan (' + count + ')') : 'Tersimpan';

  var mobSavedLbl = document.getElementById('navSavedLabel');
  if (mobSavedLbl) {
    mobSavedLbl.textContent = labelText;
  }

  var deskSavedBtn = document.getElementById('deskNavSaved');
  if (deskSavedBtn) {
    deskSavedBtn.textContent = labelText;
  }
}

function loadWishlistFromStorage() {
  try {
    var raw = localStorage.getItem('aurum_katalog_wishlist');
    appState.wishlist = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(appState.wishlist)) {
      appState.wishlist = [];
    }
  } catch (e) {
    appState.wishlist = [];
  }
  updateSavedNavCounters();
}

function saveWishlistToStorage() {
  try {
    localStorage.setItem('aurum_katalog_wishlist', JSON.stringify(appState.wishlist));
  } catch (e) {}
  updateSavedNavCounters();
}

function toggleWishlist(itemId) {
  var idx = appState.wishlist.indexOf(itemId);
  if (idx === -1) {
    appState.wishlist.push(itemId);
    showToast('Disimpan ke daftar favorit');
  } else {
    appState.wishlist.splice(idx, 1);
    showToast('Dihapus dari daftar favorit');
  }
  saveWishlistToStorage();

  if (appState.activeTab === 'saved') {
    renderSavedWishlistGrid();
  } else {
    renderCatalogGrid();
  }
  updateDetailWishlistIcon();
}

function toggleDetailWishlist() {
  if (appState.currentDetailItem) {
    toggleWishlist(appState.currentDetailItem.id);
  }
}

function updateDetailWishlistIcon() {
  var btn = document.getElementById('detailWishBtn');
  if (!btn || !appState.currentDetailItem) {
    return;
  }
  var isSaved = appState.wishlist.indexOf(appState.currentDetailItem.id) !== -1;
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="' + (isSaved ? '#e11d48' : 'none') + '" stroke="' + (isSaved ? '#e11d48' : 'currentColor') + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>' +
    '</svg>';
}

function switchBottomTab(tabName) {
  appState.activeTab = tabName;
  updateBottomNavActive(tabName);

  if (tabName === 'home') {
    selectCategory(appState.activeCategory);
  } else if (tabName === 'saved') {
    document.getElementById('gridSectionTitle').textContent = 'Karya Tersimpan';
    renderSavedWishlistGrid();
  }
  resetAllScrollPositions();
}

function updateBottomNavActive(tabName) {
  var allIds = [
    'navHome', 'navDemo', 'navSaved', 'navContact',
    'deskNavHome', 'deskNavDemo', 'deskNavSaved', 'deskNavContact'
  ];
  for (var i = 0; i < allIds.length; i++) {
    var el = document.getElementById(allIds[i]);
    if (el) {
      el.classList.remove('active');
    }
  }
  if (tabName === 'home') {
    var mHome = document.getElementById('navHome');
    var dHome = document.getElementById('deskNavHome');
    if (mHome) { mHome.classList.add('active'); }
    if (dHome) { dHome.classList.add('active'); }
  } else if (tabName === 'saved') {
    var mSaved = document.getElementById('navSaved');
    var dSaved = document.getElementById('deskNavSaved');
    if (mSaved) { mSaved.classList.add('active'); }
    if (dSaved) { dSaved.classList.add('active'); }
  }
}

function renderSavedWishlistGrid() {
  var grid = document.getElementById('productGrid');
  var countLabel = document.getElementById('gridCountLabel');
  var loadWrap = document.getElementById('loadMoreWrap');
  if (loadWrap) {
    loadWrap.style.display = 'none';
  }

  var allKnown = collectAllKnownItems();
  var q = String(appState.searchQuery || '').trim().toLowerCase();
  var savedItems = [];
  for (var i = 0; i < allKnown.length; i++) {
    if (appState.wishlist.indexOf(allKnown[i].id) !== -1) {
      if (!q || (String(allKnown[i].nama || '') + ' ' + String(allKnown[i].kategori || '')).toLowerCase().indexOf(q) !== -1) {
        savedItems.push(allKnown[i]);
      }
    }
  }

  if (countLabel) {
    countLabel.textContent = savedItems.length + ' Tersimpan';
  }

  if (savedItems.length === 0) {
    grid.innerHTML =
      '<div class="empty-state">' +
        '<h3>Belum Ada Karya Tersimpan</h3>' +
        '<p>Ketuk ikon hati pada kartu produk atau tema undangan untuk menyimpannya di daftar ini.</p>' +
        '<button type="button" class="btn-outline-pill" onclick="switchBottomTab(\'home\')">Jelajahi Katalog</button>' +
      '</div>';
    updateHomeScrollState();
    return;
  }

  var html = '';
  for (var j = 0; j < savedItems.length; j++) {
    html += buildProductCardHtml(savedItems[j]);
  }
  grid.innerHTML = html;
  updateHomeScrollState();
}

function renderDemoHubListItems(itemsSource) {
  var listEl = document.getElementById('demoHubList');
  if (!listEl) {
    return;
  }
  var html = '';
  for (var i = 0; i < itemsSource.length; i++) {
    var it = itemsSource[i];
    if (!it || !it.urlDemo) {
      continue;
    }
    html +=
      '<div class="sheet-link-card" onclick="forceCloseSheets(); openDirectItemDemo(\'' + escapeAttr(it.id) + '\');">' +
        '<div>' +
          '<div style="font-size: 13px; font-weight: 800;">' + escapeHtml(it.nama) + '</div>' +
          '<div style="font-size: 11px; color: var(--text-muted);">' + escapeHtml(it.kategori) + ' • Simulasi Interaktif</div>' +
        '</div>' +
        '<span style="background: var(--charcoal); color: #fff; font-size: 10.5px; font-weight: 700; padding: 6px 11px; border-radius: 999px;">Coba</span>' +
      '</div>';
  }
  listEl.innerHTML = html || '<p style="font-size:12px; color:var(--text-muted);">Daftar demo sedang dimuat dari server.</p>';
}

function openDemoHubSheet() {
  var allKnown = collectAllKnownItems();
  renderDemoHubListItems(allKnown);

  var backdrop = document.getElementById('demoSheetBackdrop');
  if (backdrop && !backdrop.classList.contains('open')) {
    var scrollBody = backdrop.querySelector('.sheet-body-scroll');
    if (scrollBody) {
      scrollBody.scrollTop = 0;
    }
    backdrop.classList.add('open');
    pushOverlayHistoryState('demoSheet');
  }

  var rootAllCache = appState.catalogCache['Semua|'];
  var needsFullFetch = (!rootAllCache || rootAllCache.hasMore || !Array.isArray(rootAllCache.items) || rootAllCache.items.length === 0);

  if (needsFullFetch && isApiConfigured()) {
    apiGetRequest({
      action: 'items',
      category: 'Semua',
      search: '',
      offset: 0,
      limit: 500
    })
      .then(function(res) {
        if (res && res.status === 'success' && res.catalog && Array.isArray(res.catalog.items)) {
          appState.catalogCache['Semua|'] = {
            items: res.catalog.items.slice(),
            total: res.catalog.total || res.catalog.items.length,
            hasMore: false
          };
          renderDemoHubListItems(res.catalog.items);
        }
      })
      .catch(function() {});
  }
}

function openStudioSheet() {
  var backdrop = document.getElementById('studioSheetBackdrop');
  if (backdrop && !backdrop.classList.contains('open')) {
    var scrollBody = backdrop.querySelector('.sheet-body-scroll');
    if (scrollBody) {
      scrollBody.scrollTop = 0;
    }
    backdrop.classList.add('open');
    pushOverlayHistoryState('studioSheet');
  }
}

function closeSheets(event) {
  if (event && event.target && event.target.classList.contains('sheet-backdrop')) {
    forceCloseSheets();
  }
}

function forceCloseSheets() {
  var demoSheet = document.getElementById('demoSheetBackdrop');
  var partnerSheet = document.getElementById('partnerSheetBackdrop');
  var studioSheet = document.getElementById('studioSheetBackdrop');
  var anyOpen = (
    (demoSheet && demoSheet.classList.contains('open')) ||
    (partnerSheet && partnerSheet.classList.contains('open')) ||
    (studioSheet && studioSheet.classList.contains('open'))
  );

  if (demoSheet) {
    demoSheet.classList.remove('open');
  }
  if (partnerSheet) {
    partnerSheet.classList.remove('open');
  }
  if (studioSheet) {
    studioSheet.classList.remove('open');
  }

  if (anyOpen) {
    popOverlayHistoryIfNeeded();
  }
}

// ==========================================================================
// 8. PANEL ADMIN TERPROTEKSI PIN (4 TAB: KATALOG, PARTNER, TAMPILAN, STATISTIK)
// ==========================================================================
function handleLogoSecretTap() {
  appState.logoTapCount++;
  clearTimeout(appState.logoTapTimer);
  if (appState.logoTapCount >= 5) {
    appState.logoTapCount = 0;
    openAdminPinPrompt();
    return;
  }
  appState.logoTapTimer = setTimeout(function() {
    appState.logoTapCount = 0;
  }, 2200);
}

function openAdminPinPrompt() {
  var inputEl = document.getElementById('adminPinInput');
  var errEl = document.getElementById('adminPinError');
  if (inputEl) {
    inputEl.value = '';
  }
  if (errEl) {
    errEl.style.display = 'none';
  }
  var modal = document.getElementById('adminPinModal');
  if (modal && !modal.classList.contains('open')) {
    modal.classList.add('open');
    pushOverlayHistoryState('adminPinModal');
  }
  setTimeout(function() {
    if (inputEl) {
      inputEl.focus();
    }
  }, 180);
}

function closeCenterModal(modalId) {
  var el = document.getElementById(modalId);
  if (el && el.classList.contains('open')) {
    el.classList.remove('open');
    popOverlayHistoryIfNeeded();
  }
}

function submitAdminPin() {
  var pinVal = String(document.getElementById('adminPinInput').value || '').trim();
  var errEl = document.getElementById('adminPinError');
  var btn = document.getElementById('btnVerifyPin');

  if (!pinVal) {
    errEl.textContent = 'Masukkan sandi terlebih dahulu.';
    errEl.style.display = 'block';
    return;
  }

  btn.textContent = 'Memeriksa...';
  btn.disabled = true;
  errEl.style.display = 'none';

  if (isApiConfigured()) {
    apiPostRequest({
      action: 'verifyPin',
      pinInput: pinVal
    })
      .then(function(res) {
        btn.textContent = 'Verifikasi';
        btn.disabled = false;
        if (res && res.status === 'success') {
          appState.adminSessionPin = pinVal;
          appState.adminData = res.adminData;
          var modalEl = document.getElementById('adminPinModal');
          if (modalEl) {
            modalEl.classList.remove('open');
          }
          openAdminDashboard();
        } else {
          errEl.textContent = (res && res.message) ? res.message : 'Sandi tidak sesuai.';
          errEl.style.display = 'block';
        }
      })
      .catch(function() {
        btn.textContent = 'Verifikasi';
        btn.disabled = false;
        errEl.textContent = 'Gagal terhubung ke server API.';
        errEl.style.display = 'block';
      });
  } else {
    btn.textContent = 'Verifikasi';
    btn.disabled = false;
    errEl.textContent = 'API Apps Script (/exec) belum terhubung.';
    errEl.style.display = 'block';
  }
}

function openAdminDashboard() {
  appState.adminFilterCategory = 'Semua';
  var admSearch = document.getElementById('adminSearchInput');
  if (admSearch) {
    admSearch.value = '';
  }
  updateAdminCatChipActive('Semua');
  renderAdminDashboardUI();

  var adminScroll = document.getElementById('adminScrollBody');
  if (adminScroll) {
    adminScroll.scrollTop = 0;
  }
  var scr = document.getElementById('adminScreen');
  var wasOpen = scr.classList.contains('open');
  scr.classList.add('open');
  scr.setAttribute('aria-hidden', 'false');
  if (!wasOpen) {
    pushOverlayHistoryState('adminScreen');
  }
}

function exitAdminPanel() {
  stopAdminTestAudioIfActive();
  var prodEd = document.getElementById('adminEditorScreen');
  if (prodEd) {
    prodEd.classList.remove('open');
    prodEd.setAttribute('aria-hidden', 'true');
  }
  var partEd = document.getElementById('adminPartnerEditorScreen');
  if (partEd) {
    partEd.classList.remove('open');
    partEd.setAttribute('aria-hidden', 'true');
  }

  var scr = document.getElementById('adminScreen');
  if (scr && scr.classList.contains('open')) {
    scr.classList.remove('open');
    scr.setAttribute('aria-hidden', 'true');
    popOverlayHistoryIfNeeded();
  }
  appState.catalogCache = {};
  initInitialData();
}

function switchAdminTab(tab) {
  var tabs = ['admTabProducts', 'admTabPartners', 'admTabSettings', 'admTabStats'];
  var panes = ['adminPaneProducts', 'adminPanePartners', 'adminPaneSettings', 'adminPaneStats'];

  for (var i = 0; i < tabs.length; i++) {
    var tEl = document.getElementById(tabs[i]);
    var pEl = document.getElementById(panes[i]);
    if (tEl) {
      tEl.classList.remove('active');
    }
    if (pEl) {
      pEl.style.display = 'none';
    }
  }

  if (tab === 'products') {
    document.getElementById('admTabProducts').classList.add('active');
    document.getElementById('adminPaneProducts').style.display = 'block';
  } else if (tab === 'partners') {
    document.getElementById('admTabPartners').classList.add('active');
    document.getElementById('adminPanePartners').style.display = 'block';
  } else if (tab === 'settings') {
    document.getElementById('admTabSettings').classList.add('active');
    document.getElementById('adminPaneSettings').style.display = 'block';
  } else if (tab === 'stats') {
    document.getElementById('admTabStats').classList.add('active');
    document.getElementById('adminPaneStats').style.display = 'block';
  }

  var adminScroll = document.getElementById('adminScrollBody');
  if (adminScroll) {
    adminScroll.scrollTop = 0;
  }
}

function setAdminCategoryFilter(catName) {
  appState.adminFilterCategory = catName || 'Semua';
  updateAdminCatChipActive(appState.adminFilterCategory);
  renderAdminProductListOnly();
}

function updateAdminCatChipActive(catName) {
  var chips = document.querySelectorAll('.adm-chip');
  for (var i = 0; i < chips.length; i++) {
    if (chips[i].getAttribute('data-acat') === catName) {
      chips[i].classList.add('active');
    } else {
      chips[i].classList.remove('active');
    }
  }
}

function renderAdminDashboardUI() {
  var prods = appState.adminData.products || [];
  var stats = appState.adminData.analytics || { totalDemo: 0, totalOrder: 0, totalWa: 0, topProducts: [], recentLogs: [] };
  var sett = appState.adminData.settings || appState.settings;

  document.getElementById('admKpiProducts').textContent = prods.length;
  document.getElementById('admKpiDemos').textContent = stats.totalDemo || 0;
  document.getElementById('admKpiOrders').textContent = stats.totalOrder || 0;

  renderAdminProductListOnly();
  renderAdminPartnerListOnly();

  document.getElementById('setTemaWarna').value = sett.tema_warna || 'organic_lime';
  document.getElementById('setTampilHero').value = (String(sett.tampil_hero).toUpperCase() === 'TIDAK') ? 'TIDAK' : 'YA';
  document.getElementById('setTampilCallout').value = (String(sett.tampil_callout).toUpperCase() === 'TIDAK') ? 'TIDAK' : 'YA';

  var tampilPartnerEl = document.getElementById('setTampilPartner');
  if (tampilPartnerEl) {
    tampilPartnerEl.value = (String(sett.tampil_partner || 'YA').toUpperCase() === 'TIDAK') ? 'TIDAK' : 'YA';
  }

  var musikEl = document.getElementById('setMusikLatar');
  if (musikEl) {
    musikEl.value = (String(sett.musik_latar || 'AKTIF').toUpperCase() === 'NONAKTIF') ? 'NONAKTIF' : 'AKTIF';
  }
  var volEl = document.getElementById('setMusikVolume');
  if (volEl) {
    volEl.value = String(sett.musik_volume || '65');
  }
  var presetEl = document.getElementById('setMusikPreset');
  if (presetEl) {
    presetEl.value = sett.musik_preset || 'luxury_lounge';
  }
  var customUrlEl = document.getElementById('setMusikCustomUrl');
  if (customUrlEl) {
    customUrlEl.value = sett.musik_custom_url || '';
  }
  toggleAdminCustomAudioField(sett.musik_preset || 'luxury_lounge');

  document.getElementById('setHeroBadge').value = sett.hero_badge || '';
  document.getElementById('setHeroJudul').value = sett.hero_judul || '';
  document.getElementById('setHeroSub').value = sett.hero_subjudul || '';
  document.getElementById('setHeroCta').value = sett.hero_cta_teks || '';

  var s2 = String(sett.hero_slide_2 || '').split('|');
  document.getElementById('setSlide2Judul').value = s2[1] || '';
  document.getElementById('setSlide2Sub').value = s2[2] || '';

  var s3 = String(sett.hero_slide_3 || '').split('|');
  document.getElementById('setSlide3Judul').value = s3[1] || '';
  document.getElementById('setSlide3Sub').value = s3[2] || '';

  document.getElementById('setTagline').value = sett.tagline_studio || '';
  document.getElementById('setUrlForm').value = sett.url_form_request || '';
  document.getElementById('setUrlLynk').value = sett.url_lynk_utama || '';
  document.getElementById('setWaCs').value = sett.nomor_wa_cs || '';
  document.getElementById('setIgUser').value = sett.username_ig || '';
  document.getElementById('setNewPin').value = '';

  renderAdminStatsTab(stats);
}

function toggleAdminCustomAudioField(presetVal) {
  var group = document.getElementById('adminCustomAudioGroup');
  if (group) {
    group.style.display = (presetVal === 'custom_url') ? 'block' : 'none';
  }
}

function handleAdminAudioPresetChange() {
  var presetVal = document.getElementById('setMusikPreset').value;
  toggleAdminCustomAudioField(presetVal);
  if (ambientAudioState.isAdminTesting) {
    ambientAudioState.activePresetOverride = presetVal;
    ambientAudioState.activeVolumeOverride = document.getElementById('setMusikVolume').value;
    ambientAudioState.activeCustomUrlOverride = document.getElementById('setMusikCustomUrl').value;
    startAmbientMusic();
  }
}

function previewAdminAudioLiveUpdate() {
  if (ambientAudioState.isAdminTesting) {
    ambientAudioState.activeVolumeOverride = document.getElementById('setMusikVolume').value;
    var cfg = getEffectiveAudioConfig();
    if (cfg.preset === 'custom_url') {
      var audioEl = document.getElementById('customBgAudioPlayer');
      if (audioEl) {
        audioEl.volume = cfg.htmlAudioVol;
      }
    } else if (ambientAudioState.ctx && ambientAudioState.masterGain) {
      var now = ambientAudioState.ctx.currentTime;
      ambientAudioState.masterGain.gain.cancelScheduledValues(now);
      ambientAudioState.masterGain.gain.linearRampToValueAtTime(cfg.synthGain, now + 0.25);
    }
  }
}

function toggleAdminTestAudio() {
  var btn = document.getElementById('btnTestAdminAudio');
  var lbl = document.getElementById('btnTestAdminAudioLabel');

  if (ambientAudioState.isAdminTesting) {
    stopAdminTestAudioIfActive();
    showToast('Tes audio dihentikan');
    return;
  }

  var presetVal = document.getElementById('setMusikPreset').value;
  var volVal = document.getElementById('setMusikVolume').value;
  var urlVal = document.getElementById('setMusikCustomUrl').value;

  if (presetVal === 'custom_url' && !String(urlVal || '').trim()) {
    showToast('Masukkan URL audio kustom terlebih dahulu');
    document.getElementById('setMusikCustomUrl').focus();
    return;
  }

  ambientAudioState.isAdminTesting = true;
  ambientAudioState.activePresetOverride = presetVal;
  ambientAudioState.activeVolumeOverride = volVal;
  ambientAudioState.activeCustomUrlOverride = urlVal;
  ambientAudioState.userManuallyPaused = false;

  if (btn) {
    btn.classList.add('testing');
  }
  if (lbl) {
    lbl.textContent = 'Hentikan Tes Suara Audio';
  }

  startAmbientMusic();
  showToast('Memutar pratinjau audio...');
}

function stopAdminTestAudioIfActive() {
  if (!ambientAudioState.isAdminTesting) {
    return;
  }
  ambientAudioState.isAdminTesting = false;
  ambientAudioState.activePresetOverride = null;
  ambientAudioState.activeVolumeOverride = null;
  ambientAudioState.activeCustomUrlOverride = null;

  var btn = document.getElementById('btnTestAdminAudio');
  var lbl = document.getElementById('btnTestAdminAudioLabel');
  if (btn) {
    btn.classList.remove('testing');
  }
  if (lbl) {
    lbl.textContent = 'Tes Suara Audio Sekarang';
  }

  var isMusicEnabled = (String(appState.settings.musik_latar || 'AKTIF').toUpperCase() !== 'NONAKTIF');
  if (!isMusicEnabled) {
    pauseAmbientMusic(true);
  } else {
    startAmbientMusic();
  }
}

function renderAdminProductListOnly() {
  var prods = appState.adminData.products || [];
  var listEl = document.getElementById('adminProductList');
  var searchEl = document.getElementById('adminSearchInput');
  var q = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
  var catFilter = String(appState.adminFilterCategory || 'Semua').toLowerCase();

  var filtered = [];
  for (var i = 0; i < prods.length; i++) {
    var item = prods[i];
    var matchCat = (catFilter === 'semua' || String(item.kategori || '').toLowerCase() === catFilter);
    var hay = (item.id + ' ' + item.nama + ' ' + item.kategori + ' ' + item.subLabel).toLowerCase();
    var matchQ = (q === '' || hay.indexOf(q) !== -1);
    if (matchCat && matchQ) {
      filtered.push(item);
    }
  }

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><p>Tidak ada item katalog yang sesuai filter.</p></div>';
    return;
  }

  var html = '';
  for (var j = 0; j < filtered.length; j++) {
    var p = filtered[j];
    var isAktif = (String(p.statusAktif || 'Aktif').toLowerCase() === 'aktif');
    var nextStatus = isAktif ? 'Arsip' : 'Aktif';
    var toggleLabel = isAktif ? 'Arsipkan' : 'Aktifkan';
    var thumbUrl = resolveProductPrimaryImage(p);
    var adminPriceDisplay = formatRupiahDisplay(p.hargaTampil);

    html +=
      '<div class="admin-prod-card">' +
        '<div class="admin-prod-top-row">' +
          '<img class="admin-prod-thumb" src="' + escapeAttr(thumbUrl) + '" alt="' + escapeAttr(p.nama) + '" onerror="this.onerror=null; this.src=\'https://placehold.co/200x200/e8efe9/0d2b1d?text=AURUM\';">' +
          '<div class="admin-prod-head">' +
            '<div style="min-width:0;">' +
              '<div style="font-size: 10px; font-weight: 700; color: var(--organic-lime-dark);">' + escapeHtml(p.id) + ' • ' + escapeHtml(p.kategori) + '</div>' +
              '<div style="font-size: 13.5px; font-weight: 800; color: var(--text-main); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + escapeHtml(p.nama) + '</div>' +
              '<div style="font-size: 11.5px; font-weight: 700; color: var(--dark-pine); margin-top: 2px;">' + escapeHtml(adminPriceDisplay) + '</div>' +
            '</div>' +
            '<span class="admin-status-badge ' + (isAktif ? 'aktif' : 'arsip') + '">' + (isAktif ? 'Aktif' : 'Arsip') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="admin-actions-row">' +
          '<button type="button" class="btn-adm-mini" onclick="openAdminProductEditor(\'' + escapeAttr(p.id) + '\')">Edit</button>' +
          '<button type="button" class="btn-adm-mini" onclick="duplicateAdminProduct(\'' + escapeAttr(p.id) + '\')">Duplikat</button>' +
          '<button type="button" class="btn-adm-mini" onclick="toggleAdminProductStatus(\'' + escapeAttr(p.id) + '\', \'' + nextStatus + '\')">' + toggleLabel + '</button>' +
          '<button type="button" class="btn-adm-mini danger" onclick="promptDeleteAdminProduct(\'' + escapeAttr(p.id) + '\', \'' + escapeAttr(p.nama) + '\')">Hapus</button>' +
        '</div>' +
      '</div>';
  }
  listEl.innerHTML = html;
}

function renderAdminPartnerListOnly() {
  var listEl = document.getElementById('adminPartnerList');
  if (!listEl) {
    return;
  }

  var partners = appState.adminData.partners || [];
  if (partners.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><p>Belum ada data partner bisnis atau testimoni klien. Klik tombol di atas untuk menambahkan.</p></div>';
    return;
  }

  var html = '';
  for (var i = 0; i < partners.length; i++) {
    var pt = partners[i];
    var isAktif = (String(pt.statusAktif || 'Aktif').toLowerCase() === 'aktif');
    var nextStatus = isAktif ? 'Arsip' : 'Aktif';
    var toggleLabel = isAktif ? 'Arsipkan' : 'Aktifkan';
    var hasSosmed = Boolean(pt.urlSosmed && String(pt.urlSosmed).trim() !== '');
    var thumbUrl = (pt.logoUrl && String(pt.logoUrl).trim() !== '')
      ? pt.logoUrl
      : ('https://placehold.co/200x200/e8efe9/0d2b1d?text=' + encodeURIComponent(getBusinessMonogram(pt.namaBisnis)));

    html +=
      '<div class="admin-prod-card">' +
        '<div class="admin-prod-top-row">' +
          '<img class="admin-prod-thumb" style="object-fit:contain; padding:4px; background:#fff;" src="' + escapeAttr(thumbUrl) + '" alt="' + escapeAttr(pt.namaBisnis) + '" onerror="this.onerror=null; this.src=\'https://placehold.co/200x200/e8efe9/0d2b1d?text=LOGO\';">' +
          '<div class="admin-prod-head">' +
            '<div style="min-width:0;">' +
              '<div style="font-size: 10px; font-weight: 700; color: var(--organic-lime-dark);">' + escapeHtml(pt.id) + (hasSosmed ? ' • Link Sosmed Aktif' : '') + '</div>' +
              '<div style="font-size: 13.5px; font-weight: 800; color: var(--text-main); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + escapeHtml(pt.namaBisnis) + '</div>' +
              '<div style="font-size: 11px; font-weight: 600; color: var(--text-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">' + escapeHtml(pt.sistemDigunakan) + '</div>' +
            '</div>' +
            '<span class="admin-status-badge ' + (isAktif ? 'aktif' : 'arsip') + '">' + (isAktif ? 'Aktif' : 'Arsip') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="admin-actions-row cols-3">' +
          '<button type="button" class="btn-adm-mini" onclick="openAdminPartnerEditor(\'' + escapeAttr(pt.id) + '\')">Edit</button>' +
          '<button type="button" class="btn-adm-mini" onclick="toggleAdminPartnerStatus(\'' + escapeAttr(pt.id) + '\', \'' + nextStatus + '\')">' + toggleLabel + '</button>' +
          '<button type="button" class="btn-adm-mini danger" onclick="promptDeleteAdminPartner(\'' + escapeAttr(pt.id) + '\', \'' + escapeAttr(pt.namaBisnis) + '\')">Hapus</button>' +
        '</div>' +
      '</div>';
  }
  listEl.innerHTML = html;
}

function renderAdminStatsTab(stats) {
  var totalDemo = Number(stats.totalDemo || 0);
  var totalOrder = Number(stats.totalOrder || 0);
  var totalWa = Number(stats.totalWa || 0);

  var convRateEl = document.getElementById('statConvRate');
  var waCountEl = document.getElementById('statWaCount');
  if (convRateEl) {
    var rate = totalDemo > 0 ? Math.min(100, Math.round((totalOrder / totalDemo) * 100)) : 0;
    convRateEl.textContent = rate + '%';
  }
  if (waCountEl) {
    waCountEl.textContent = totalWa;
  }

  var topWrap = document.getElementById('adminTopProductsList');
  var topProds = stats.topProducts || [];

  if (topProds.length === 0) {
    topWrap.innerHTML = '<div class="stat-bar-card" style="font-size:11.5px; color:var(--text-muted);">Belum ada data interaksi klik pengunjung.</div>';
  } else {
    var maxClicks = 1;
    for (var m = 0; m < topProds.length; m++) {
      if ((topProds[m].totalClicks || 0) > maxClicks) {
        maxClicks = topProds[m].totalClicks;
      }
    }

    var topHtml = '';
    for (var i = 0; i < topProds.length; i++) {
      var tp = topProds[i];
      var pctWidth = Math.max(8, Math.round(((tp.totalClicks || 0) / maxClicks) * 100));
      topHtml +=
        '<div class="stat-bar-card">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
            '<span style="font-size:12.5px; font-weight:800; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + (i + 1) + '. ' + escapeHtml(tp.namaProduk) + '</span>' +
            '<span style="font-size:10.5px; font-weight:800; color:var(--dark-pine); flex-shrink:0;">' + tp.totalClicks + ' Klik</span>' +
          '</div>' +
          '<div class="stat-bar-track">' +
            '<div class="stat-bar-fill" style="width:' + pctWidth + '%;"></div>' +
          '</div>' +
          '<div class="stat-pill-metrics">' +
            '<span class="stat-metric-chip">Demo: ' + (tp.demoCount || 0) + '</span>' +
            '<span class="stat-metric-chip">Order: ' + (tp.orderCount || 0) + '</span>' +
            '<span class="stat-metric-chip">Tanya WA: ' + (tp.waCount || 0) + '</span>' +
          '</div>' +
        '</div>';
    }
    topWrap.innerHTML = topHtml;
  }

  var logsWrap = document.getElementById('adminRecentLogsList');
  var logs = stats.recentLogs || [];
  if (logs.length === 0) {
    logsWrap.innerHTML = '<div class="stat-bar-card" style="font-size:11.5px; color:var(--text-muted);">Belum ada riwayat log klik.</div>';
  } else {
    var logHtml = '';
    for (var j = 0; j < logs.length; j++) {
      var lg = logs[j];
      var readableAction = formatReadableLogAction(lg.jenisAksi);
      logHtml +=
        '<div class="log-row-item">' +
          '<div style="min-width:0;">' +
            '<div style="font-weight:800; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(lg.namaProduk) + '</div>' +
            '<div style="font-size:9.5px; color:var(--text-muted);">' + escapeHtml(lg.tanggal) + '</div>' +
          '</div>' +
          '<span style="background:var(--organic-soft); color:var(--dark-pine); font-weight:800; font-size:9.5px; padding:3px 9px; border-radius:999px; flex-shrink:0;">' + escapeHtml(readableAction) + '</span>' +
        '</div>';
    }
    logsWrap.innerHTML = logHtml;
  }
}

function formatReadableLogAction(rawAction) {
  var act = String(rawAction || '');
  if (act === 'Buka_Demo') {
    return 'Coba Demo';
  }
  if (act === 'Klik_Order') {
    return 'Klik Order';
  }
  if (act === 'Klik_WA') {
    return 'Tanya WA';
  }
  if (act === 'Salin_Promo') {
    return 'Salin Promo';
  }
  if (act === 'Klik_Partner_Sosmed') {
    return 'Cek Profil Klien';
  }
  return act.replace(/_/g, ' ');
}

// ==========================================================================
// 9. LAYAR EDITOR PRODUK ADMIN 3-TAB + BUILDER INCLUDE PAKET + UPLOAD FOTO
// ==========================================================================
function switchAdminEditorTab(tabNumber) {
  for (var i = 1; i <= 3; i++) {
    var btn = document.getElementById('admEditTab' + i);
    var pane = document.getElementById('admEditPane' + i);
    if (btn) {
      if (i === tabNumber) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    }
    if (pane) {
      pane.style.display = (i === tabNumber) ? 'block' : 'none';
    }
  }

  var edScroll = document.getElementById('adminProductForm');
  if (edScroll) {
    edScroll.scrollTop = 0;
  }
}

function convertDriveUrlClient(rawUrl) {
  var url = String(rawUrl || '').trim();
  if (!url) {
    return '';
  }
  var fileIdMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileIdMatch && fileIdMatch[1]) {
    return 'https://lh3.googleusercontent.com/d/' + fileIdMatch[1] + '=w1000';
  }
  var openIdMatch = url.match(/drive\.google\.com\/(?:open|uc)\?.*id=([a-zA-Z0-9_-]+)/);
  if (openIdMatch && openIdMatch[1]) {
    return 'https://lh3.googleusercontent.com/d/' + openIdMatch[1] + '=w1000';
  }
  return url;
}

function updateAdminCoverPreview() {
  var raw = document.getElementById('editProdGambar').value;
  var prodId = document.getElementById('editProdId').value;
  var previewUrl = convertDriveUrlClient(raw);
  if (!previewUrl && prodId && prodId !== 'NEW') {
    previewUrl = 'assets/products/' + encodeURIComponent(prodId) + '.png';
  }
  if (!previewUrl) {
    previewUrl = 'https://placehold.co/600x600/e8efe9/0d2b1d?text=Pratinjau+Sampul+1:1';
  }
  var imgEl = document.getElementById('editProdGambarPreviewImg');
  if (imgEl) {
    imgEl.onerror = function() {
      this.onerror = null;
      this.src = 'https://placehold.co/600x600/e8efe9/0d2b1d?text=Pratinjau+Sampul+1:1';
    };
    imgEl.src = previewUrl;
  }
}

function triggerAdminCoverFilePicker() {
  var fileInput = document.getElementById('editProdImageFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function handleAdminCoverFileUpload(inputEl) {
  uploadImageFileToDriveHelper(
    inputEl,
    'btnUploadCoverPhoto',
    'btnUploadCoverPhotoLabel',
    'Upload Foto Sampul dari Perangkat',
    function(uploadedUrl) {
      var urlInput = document.getElementById('editProdGambar');
      if (urlInput) {
        urlInput.value = uploadedUrl;
      }
      updateAdminCoverPreview();
    }
  );
}

function triggerAdminGalleryFilePicker() {
  var fileInput = document.getElementById('editProdGalleryFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function handleAdminGalleryFileUpload(inputEl) {
  uploadImageFileToDriveHelper(
    inputEl,
    'btnUploadGalleryPhoto',
    'btnUploadGalleryPhotoLabel',
    'Upload Slide',
    function(uploadedUrl) {
      addAdminTextListRow('adminGalleryBuilderList', 'https://...', uploadedUrl);
    }
  );
}

function uploadImageFileToDriveHelper(inputEl, btnId, labelId, defaultLabelText, onSuccessUrl) {
  if (!inputEl || !inputEl.files || inputEl.files.length === 0) {
    return;
  }

  var file = inputEl.files[0];
  if (!file.type || file.type.indexOf('image/') !== 0) {
    showToast('Pilih file gambar format PNG, JPG, atau WEBP');
    return;
  }

  if (file.size > 8 * 1024 * 1024) {
    showToast('Ukuran gambar maksimal 8 MB');
    return;
  }

  if (!isApiConfigured()) {
    showToast('API Apps Script (/exec) belum terhubung');
    return;
  }

  var btn = document.getElementById(btnId);
  var lbl = document.getElementById(labelId);
  if (btn) {
    btn.classList.add('uploading');
  }
  if (lbl) {
    lbl.textContent = 'Mengunggah...';
  }

  var reader = new FileReader();
  reader.onload = function(evt) {
    var dataUrl = evt && evt.target ? String(evt.target.result || '') : '';
    apiPostRequest({
      action: 'uploadImage',
      pinInput: appState.adminSessionPin,
      fileData: {
        base64Data: dataUrl,
        mimeType: file.type,
        fileName: file.name
      }
    })
      .then(function(res) {
        if (btn) {
          btn.classList.remove('uploading');
        }
        if (lbl) {
          lbl.textContent = defaultLabelText;
        }
        if (res && res.status === 'success' && res.url) {
          if (typeof onSuccessUrl === 'function') {
            onSuccessUrl(res.url);
          }
          showToast(res.message || 'Gambar berhasil diunggah ke Google Drive');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal mengunggah gambar');
        }
      })
      .catch(function() {
        if (btn) {
          btn.classList.remove('uploading');
        }
        if (lbl) {
          lbl.textContent = defaultLabelText;
        }
        showToast('Gagal mengunggah gambar ke server');
      });
  };

  reader.onerror = function() {
    if (btn) {
      btn.classList.remove('uploading');
    }
    if (lbl) {
      lbl.textContent = defaultLabelText;
    }
    showToast('Gagal membaca file gambar');
  };

  reader.readAsDataURL(file);
}

function openAdminProductEditor(productId) {
  var target = null;
  if (productId) {
    var prods = appState.adminData.products || [];
    for (var i = 0; i < prods.length; i++) {
      if (prods[i].id === productId) {
        target = prods[i];
        break;
      }
    }
  }

  document.getElementById('adminEditorTitle').textContent = target ? target.nama : 'Tambah Karya / Tema Baru';
  document.getElementById('adminEditorIdBadge').textContent = target ? target.id : 'BARU';
  document.getElementById('editProdId').value = target ? target.id : 'NEW';
  document.getElementById('editProdNama').value = target ? target.nama : '';
  document.getElementById('editProdKategori').value = target ? target.kategori : 'Produk Siap Pakai';
  document.getElementById('editProdSubLabel').value = target ? target.subLabel : '';
  document.getElementById('editProdHarga').value = target ? target.hargaTampil : '';
  document.getElementById('editProdHargaCoret').value = target ? target.hargaCoret : '';
  document.getElementById('editProdKodePromo').value = target ? (target.kodePromo || '') : '';
  document.getElementById('editProdBadge').value = target ? target.badgePromo : '';
  document.getElementById('editProdUrutan').value = target ? (target.urutan || 1) : ((appState.adminData.products || []).length + 1);
  document.getElementById('editProdStatus').value = target ? (target.statusAktif || 'Aktif') : 'Aktif';
  document.getElementById('editProdDescSingkat').value = target ? target.deskripsiSingkat : '';
  document.getElementById('editProdDescLengkap').value = target ? target.deskripsiLengkap : '';
  document.getElementById('editProdGambar').value = target ? target.urlGambar : '';
  document.getElementById('editProdDemo').value = target ? target.urlDemo : '';
  document.getElementById('editProdTujuan').value = target ? target.urlTujuan : '';
  document.getElementById('editProdRating').value = target ? target.ratingTerjual : '4.9 / 5 • Terverifikasi AURUM';

  updateAdminCoverPreview();

  var revParts = target && target.ulasanKlien ? String(target.ulasanKlien).split('|') : ['', ''];
  document.getElementById('editProdReviewerName').value = revParts[0] || '';
  document.getElementById('editProdReviewerText').value = revParts[1] || '';

  var varListEl = document.getElementById('adminVariantBuilderList');
  varListEl.innerHTML = '';
  if (target && target.daftarVarian) {
    var vars = String(target.daftarVarian).split(',');
    for (var v = 0; v < vars.length; v++) {
      var seg = String(vars[v] || '').trim().split('|');
      if (seg[0]) {
        addAdminVariantRow(seg[0], seg[1] || '', seg[2] || '', (seg[3] && String(seg[3]).trim() === '1'));
      }
    }
  } else {
    addAdminVariantRow('Paket Standar', '49000', 'Akses penuh sesuai deskripsi produk', true);
  }

  var colListEl = document.getElementById('adminColorBuilderList');
  colListEl.innerHTML = '';
  if (target && target.pilihanWarna) {
    var cols = String(target.pilihanWarna).split(',');
    for (var c = 0; c < cols.length; c++) {
      var cSeg = String(cols[c] || '').trim().split(':');
      if (cSeg[0]) {
        addAdminColorRow(cSeg[0], cSeg[1] || '#62734a', cSeg[2] || '#facc15');
      }
    }
  }

  populateAdminTextList('adminIncludeBuilderList', target ? target.includePaket : '', 'Contoh: File Master + Panduan Lengkap');
  populateAdminTextList('adminCocokBuilderList', target ? target.cocokUntuk : '', 'Contoh: Ingin mengatur keuangan lebih rapi...');
  populateAdminTextList('adminFeatureBuilderList', target ? target.daftarFitur : '', 'Contoh: 100% Privasi Data di Google Drive');
  populateAdminTextList('adminGalleryBuilderList', target ? target.galeriGambar : '', 'https://...');

  handleAdminCategoryChange();
  switchAdminEditorTab(1);

  var edScreen = document.getElementById('adminEditorScreen');
  var wasOpen = edScreen.classList.contains('open');
  edScreen.classList.add('open');
  edScreen.setAttribute('aria-hidden', 'false');
  if (!wasOpen) {
    pushOverlayHistoryState('adminProductEditor');
  }
}

function closeAdminProductEditor() {
  var edScreen = document.getElementById('adminEditorScreen');
  if (edScreen && edScreen.classList.contains('open')) {
    edScreen.classList.remove('open');
    edScreen.setAttribute('aria-hidden', 'true');
    popOverlayHistoryIfNeeded();
  }
}

function handleAdminCategoryChange() {
  var cat = document.getElementById('editProdKategori').value;
  var colorGroup = document.getElementById('adminColorBuilderGroup');
  if (colorGroup) {
    colorGroup.style.display = (cat === 'Undangan Digital') ? 'block' : 'none';
  }
}

function addAdminVariantRow(name, price, bonus, isPopular) {
  var list = document.getElementById('adminVariantBuilderList');
  var row = document.createElement('div');
  row.className = 'builder-row';
  row.innerHTML =
    '<div class="builder-row-grid">' +
      '<input type="text" class="form-input var-name-inp" placeholder="Nama Paket" value="' + escapeAttr(name) + '">' +
      '<input type="text" class="form-input var-price-inp" placeholder="Harga (mis: 49000)" value="' + escapeAttr(price) + '" style="max-width:115px;">' +
      '<button type="button" class="btn-builder-del" onclick="this.closest(\'.builder-row\').remove()" title="Hapus Paket">×</button>' +
    '</div>' +
    '<input type="text" class="form-input var-bonus-inp" placeholder="Keterangan fasilitas / bonus paket ini..." value="' + escapeAttr(bonus) + '">' +
    '<label style="display:inline-flex; align-items:center; gap:6px; font-size:10.5px; font-weight:700; color:var(--dark-pine); cursor:pointer;">' +
      '<input type="checkbox" class="var-pop-inp" ' + (isPopular ? 'checked' : '') + '>' +
      '<span>Tandai sebagai "Paling Banyak Dipilih"</span>' +
    '</label>';
  list.appendChild(row);
}

function addAdminColorRow(name, primaryHex, accentHex) {
  var list = document.getElementById('adminColorBuilderList');
  var row = document.createElement('div');
  row.className = 'builder-row';
  row.innerHTML =
    '<div class="builder-row-grid">' +
      '<input type="text" class="form-input col-name-inp" placeholder="Nama Warna (mis: Sage Gold)" value="' + escapeAttr(name) + '">' +
      '<input type="color" class="col-prim-inp" value="' + escapeAttr(primaryHex || '#62734a') + '" style="width:34px; height:32px; border:none; background:none; cursor:pointer;" title="Warna Utama">' +
      '<input type="color" class="col-acc-inp" value="' + escapeAttr(accentHex || '#facc15') + '" style="width:34px; height:32px; border:none; background:none; cursor:pointer;" title="Warna Aksen">' +
      '<button type="button" class="btn-builder-del" onclick="this.closest(\'.builder-row\').remove()" title="Hapus Warna">×</button>' +
    '</div>';
  list.appendChild(row);
}

function populateAdminTextList(containerId, semicolonText, placeholder) {
  var container = document.getElementById(containerId);
  if (!container) {
    return;
  }
  container.innerHTML = '';
  var parts = String(semicolonText || '').split(';');
  var hasAny = false;
  for (var i = 0; i < parts.length; i++) {
    var val = String(parts[i] || '').trim();
    if (val) {
      addAdminTextListRow(containerId, placeholder, val);
      hasAny = true;
    }
  }
  if (!hasAny && containerId !== 'adminGalleryBuilderList') {
    addAdminTextListRow(containerId, placeholder, '');
  }
}

function addAdminTextListRow(containerId, placeholder, valueText) {
  var container = document.getElementById(containerId);
  if (!container) {
    return;
  }
  var row = document.createElement('div');
  row.className = 'builder-row-grid';
  row.style.marginBottom = '6px';
  row.innerHTML =
    '<input type="text" class="form-input text-list-inp" placeholder="' + escapeAttr(placeholder) + '" value="' + escapeAttr(valueText || '') + '">' +
    '<button type="button" class="btn-builder-del" onclick="this.parentNode.remove()" title="Hapus Baris">×</button>';
  container.appendChild(row);
}

function serializeAdminVariants() {
  var rows = document.querySelectorAll('#adminVariantBuilderList .builder-row');
  var result = [];
  for (var i = 0; i < rows.length; i++) {
    var n = String(rows[i].querySelector('.var-name-inp').value || '').trim().replace(/[,|]/g, '');
    var p = String(rows[i].querySelector('.var-price-inp').value || '').trim().replace(/[,|]/g, '');
    var b = String(rows[i].querySelector('.var-bonus-inp').value || '').trim().replace(/[,|]/g, '');
    var pop = rows[i].querySelector('.var-pop-inp').checked ? '1' : '0';
    if (n) {
      result.push(n + '|' + p + '|' + b + '|' + pop);
    }
  }
  return result.join(',');
}

function serializeAdminColors() {
  var cat = document.getElementById('editProdKategori').value;
  if (cat !== 'Undangan Digital') {
    return '';
  }
  var rows = document.querySelectorAll('#adminColorBuilderList .builder-row');
  var result = [];
  for (var i = 0; i < rows.length; i++) {
    var n = String(rows[i].querySelector('.col-name-inp').value || '').trim().replace(/[,:]/g, '');
    var c1 = String(rows[i].querySelector('.col-prim-inp').value || '#62734a').trim();
    var c2 = String(rows[i].querySelector('.col-acc-inp').value || '#facc15').trim();
    if (n) {
      result.push(n + ':' + c1 + ':' + c2);
    }
  }
  return result.join(',');
}

function serializeAdminTextList(containerId) {
  var inputs = document.querySelectorAll('#' + containerId + ' .text-list-inp');
  var result = [];
  for (var i = 0; i < inputs.length; i++) {
    var val = String(inputs[i].value || '').trim().replace(/;/g, ',');
    if (val) {
      result.push(val);
    }
  }
  return result.join(';');
}

function submitAdminProductForm() {
  var namaVal = String(document.getElementById('editProdNama').value || '').trim();
  var hargaVal = String(document.getElementById('editProdHarga').value || '').trim();

  if (!namaVal || !hargaVal) {
    switchAdminEditorTab(1);
    showToast('Nama produk dan harga tampil wajib diisi');
    if (!namaVal) {
      document.getElementById('editProdNama').focus();
    } else {
      document.getElementById('editProdHarga').focus();
    }
    return;
  }

  var btn = document.getElementById('btnSubmitProduct');
  btn.innerHTML = '<span>Menyimpan...</span>';
  btn.disabled = true;

  var revName = String(document.getElementById('editProdReviewerName').value || '').trim();
  var revText = String(document.getElementById('editProdReviewerText').value || '').trim();
  var ulasanCombined = (revName || revText) ? ((revName || 'Klien AURUM') + '|' + revText) : '';

  var payload = {
    id: String(document.getElementById('editProdId').value || 'NEW'),
    nama: namaVal,
    kategori: String(document.getElementById('editProdKategori').value || 'Produk Siap Pakai'),
    subLabel: String(document.getElementById('editProdSubLabel').value || '').trim(),
    hargaTampil: hargaVal,
    hargaCoret: String(document.getElementById('editProdHargaCoret').value || '').trim(),
    kodePromo: String(document.getElementById('editProdKodePromo').value || '').trim(),
    badgePromo: String(document.getElementById('editProdBadge').value || '').trim(),
    urutan: String(document.getElementById('editProdUrutan').value || '1'),
    statusAktif: String(document.getElementById('editProdStatus').value || 'Aktif'),
    daftarVarian: serializeAdminVariants(),
    includePaket: serializeAdminTextList('adminIncludeBuilderList'),
    pilihanWarna: serializeAdminColors(),
    deskripsiSingkat: String(document.getElementById('editProdDescSingkat').value || '').trim(),
    deskripsiLengkap: String(document.getElementById('editProdDescLengkap').value || '').trim(),
    cocokUntuk: serializeAdminTextList('adminCocokBuilderList'),
    daftarFitur: serializeAdminTextList('adminFeatureBuilderList'),
    urlGambar: String(document.getElementById('editProdGambar').value || '').trim(),
    galeriGambar: serializeAdminTextList('adminGalleryBuilderList'),
    urlDemo: String(document.getElementById('editProdDemo').value || '').trim(),
    urlTujuan: String(document.getElementById('editProdTujuan').value || '').trim(),
    ratingTerjual: String(document.getElementById('editProdRating').value || '').trim(),
    ulasanKlien: ulasanCombined
  };

  if (isApiConfigured()) {
    apiPostRequest({
      action: 'saveProduct',
      pinInput: appState.adminSessionPin,
      productData: payload
    })
      .then(function(res) {
        btn.innerHTML = '<span>Simpan Perubahan</span>';
        btn.disabled = false;
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          appState.catalogCache = {};
          closeAdminProductEditor();
          renderAdminDashboardUI();
          showToast(res.message || 'Karya berhasil disimpan');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal menyimpan data');
        }
      })
      .catch(function() {
        btn.innerHTML = '<span>Simpan Perubahan</span>';
        btn.disabled = false;
        showToast('Terjadi kesalahan jaringan saat menyimpan');
      });
  } else {
    btn.innerHTML = '<span>Simpan Perubahan</span>';
    btn.disabled = false;
    showToast('API Apps Script (/exec) belum terhubung');
  }
}

function duplicateAdminProduct(productId) {
  showToast('Menduplikasi item...');
  if (isApiConfigured()) {
    apiPostRequest({
      action: 'duplicateProduct',
      pinInput: appState.adminSessionPin,
      sourceProductId: String(productId)
    })
      .then(function(res) {
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          appState.catalogCache = {};
          renderAdminDashboardUI();
          showToast(res.message || 'Berhasil diduplikasi');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal menduplikasi');
        }
      })
      .catch(function() {
        showToast('Gagal terhubung ke server API');
      });
  }
}

function toggleAdminProductStatus(productId, newStatus) {
  showToast('Memperbarui status...');
  if (isApiConfigured()) {
    apiPostRequest({
      action: 'toggleStatus',
      pinInput: appState.adminSessionPin,
      productId: String(productId),
      newStatus: String(newStatus)
    })
      .then(function(res) {
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          appState.catalogCache = {};
          renderAdminDashboardUI();
          showToast(res.message || 'Status diperbarui');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal mengubah status');
        }
      })
      .catch(function() {
        showToast('Gagal terhubung ke server API');
      });
  }
}

function promptDeleteAdminProduct(productId, productName) {
  appState.pendingDeleteType = 'product';
  appState.pendingDeleteId = productId;
  document.getElementById('deleteModalTitle').textContent = 'Hapus Karya?';
  document.getElementById('deleteModalText').textContent =
    'Anda yakin ingin menghapus permanen "' + productName + '"? Jika hanya ingin menyembunyikan sementara, gunakan tombol Arsipkan.';
  var modal = document.getElementById('deleteConfirmModal');
  if (modal && !modal.classList.contains('open')) {
    modal.classList.add('open');
    pushOverlayHistoryState('deleteConfirmModal');
  }
}

// ==========================================================================
// 9B. LAYAR EDITOR PARTNER BISNIS & TESTIMONI DI PANEL ADMIN
// ==========================================================================
function openAdminPartnerEditor(partnerId) {
  var target = null;
  if (partnerId) {
    var partners = appState.adminData.partners || [];
    for (var i = 0; i < partners.length; i++) {
      if (partners[i].id === partnerId) {
        target = partners[i];
        break;
      }
    }
  }

  document.getElementById('adminPartnerEditorTitle').textContent = target ? target.namaBisnis : 'Tambah Partner Bisnis';
  document.getElementById('adminPartnerEditorIdBadge').textContent = target ? target.id : 'BARU';
  document.getElementById('editPartnerId').value = target ? target.id : 'NEW';
  document.getElementById('editPartnerBisnis').value = target ? (target.namaBisnis || '') : '';
  document.getElementById('editPartnerSistem').value = target ? (target.sistemDigunakan || '') : '';
  document.getElementById('editPartnerSosmed').value = target ? (target.urlSosmed || '') : '';
  document.getElementById('editPartnerLogoUrl').value = target ? (target.logoUrl || '') : '';
  document.getElementById('editPartnerKlien').value = target ? (target.namaKlien || '') : '';
  document.getElementById('editPartnerTestimoni').value = target ? (target.isiTestimoni || '') : '';
  document.getElementById('editPartnerUrutan').value = target ? (target.urutan || 1) : ((appState.adminData.partners || []).length + 1);
  document.getElementById('editPartnerStatus').value = target ? (target.statusAktif || 'Aktif') : 'Aktif';

  updateAdminPartnerLogoPreview();

  var formEl = document.getElementById('adminPartnerForm');
  if (formEl) {
    formEl.scrollTop = 0;
  }

  var screen = document.getElementById('adminPartnerEditorScreen');
  if (screen) {
    var wasOpen = screen.classList.contains('open');
    screen.classList.add('open');
    screen.setAttribute('aria-hidden', 'false');
    if (!wasOpen) {
      pushOverlayHistoryState('adminPartnerEditor');
    }
  }
}

function closeAdminPartnerEditor() {
  var screen = document.getElementById('adminPartnerEditorScreen');
  if (screen && screen.classList.contains('open')) {
    screen.classList.remove('open');
    screen.setAttribute('aria-hidden', 'true');
    popOverlayHistoryIfNeeded();
  }
}

function updateAdminPartnerLogoPreview() {
  var raw = document.getElementById('editPartnerLogoUrl').value;
  var previewUrl = convertDriveUrlClient(raw) || 'https://placehold.co/300x300/e8efe9/0d2b1d?text=Logo+1:1';
  var imgEl = document.getElementById('editPartnerLogoPreviewImg');
  if (imgEl) {
    imgEl.onerror = function() {
      this.onerror = null;
      this.src = 'https://placehold.co/300x300/e8efe9/0d2b1d?text=Logo+1:1';
    };
    imgEl.src = previewUrl;
  }
}

function triggerAdminPartnerLogoPicker() {
  var fileInput = document.getElementById('editPartnerLogoFileInput');
  if (fileInput) {
    fileInput.value = '';
    fileInput.click();
  }
}

function handleAdminPartnerLogoUpload(inputEl) {
  uploadImageFileToDriveHelper(
    inputEl,
    'btnUploadPartnerLogo',
    'btnUploadPartnerLogoLabel',
    'Upload Logo Bisnis dari Perangkat',
    function(uploadedUrl) {
      var urlInput = document.getElementById('editPartnerLogoUrl');
      if (urlInput) {
        urlInput.value = uploadedUrl;
      }
      updateAdminPartnerLogoPreview();
    }
  );
}

function submitAdminPartnerForm() {
  var namaBisnisVal = String(document.getElementById('editPartnerBisnis').value || '').trim();
  var sistemVal = String(document.getElementById('editPartnerSistem').value || '').trim();

  if (!namaBisnisVal || !sistemVal) {
    showToast('Nama bisnis dan sistem yang digunakan wajib diisi');
    if (!namaBisnisVal) {
      document.getElementById('editPartnerBisnis').focus();
    } else {
      document.getElementById('editPartnerSistem').focus();
    }
    return;
  }

  var btn = document.getElementById('btnSubmitPartner');
  btn.innerHTML = '<span>Menyimpan...</span>';
  btn.disabled = true;

  var payload = {
    id: String(document.getElementById('editPartnerId').value || 'NEW'),
    namaBisnis: namaBisnisVal,
    sistemDigunakan: sistemVal,
    urlSosmed: String(document.getElementById('editPartnerSosmed').value || '').trim(),
    logoUrl: String(document.getElementById('editPartnerLogoUrl').value || '').trim(),
    namaKlien: String(document.getElementById('editPartnerKlien').value || '').trim(),
    isiTestimoni: String(document.getElementById('editPartnerTestimoni').value || '').trim(),
    urutan: String(document.getElementById('editPartnerUrutan').value || '1'),
    statusAktif: String(document.getElementById('editPartnerStatus').value || 'Aktif')
  };

  if (isApiConfigured()) {
    apiPostRequest({
      action: 'savePartner',
      pinInput: appState.adminSessionPin,
      partnerData: payload
    })
      .then(function(res) {
        btn.innerHTML = '<span>Simpan Partner</span>';
        btn.disabled = false;
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          closeAdminPartnerEditor();
          renderAdminDashboardUI();
          showToast(res.message || 'Data partner berhasil disimpan');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal menyimpan partner');
        }
      })
      .catch(function() {
        btn.innerHTML = '<span>Simpan Partner</span>';
        btn.disabled = false;
        showToast('Terjadi kesalahan jaringan saat menyimpan');
      });
  } else {
    btn.innerHTML = '<span>Simpan Partner</span>';
    btn.disabled = false;
    showToast('API Apps Script (/exec) belum terhubung');
  }
}

function toggleAdminPartnerStatus(partnerId, newStatus) {
  showToast('Memperbarui status partner...');
  if (isApiConfigured()) {
    apiPostRequest({
      action: 'togglePartnerStatus',
      pinInput: appState.adminSessionPin,
      partnerId: String(partnerId),
      newStatus: String(newStatus)
    })
      .then(function(res) {
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          renderAdminDashboardUI();
          showToast(res.message || 'Status partner diperbarui');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal mengubah status');
        }
      })
      .catch(function() {
        showToast('Gagal terhubung ke server API');
      });
  }
}

function promptDeleteAdminPartner(partnerId, partnerName) {
  appState.pendingDeleteType = 'partner';
  appState.pendingDeleteId = partnerId;
  document.getElementById('deleteModalTitle').textContent = 'Hapus Partner Bisnis?';
  document.getElementById('deleteModalText').textContent =
    'Anda yakin ingin menghapus permanen data "' + partnerName + '"? Jika hanya ingin menyembunyikan sementara, gunakan tombol Arsipkan.';
  var modal = document.getElementById('deleteConfirmModal');
  if (modal && !modal.classList.contains('open')) {
    modal.classList.add('open');
    pushOverlayHistoryState('deleteConfirmModal');
  }
}

function confirmDeleteProduct() {
  var targetId = appState.pendingDeleteId;
  var deleteType = appState.pendingDeleteType || 'product';
  closeCenterModal('deleteConfirmModal');
  if (!targetId) {
    return;
  }

  if (deleteType === 'partner') {
    showToast('Menghapus partner...');
    if (isApiConfigured()) {
      apiPostRequest({
        action: 'deletePartner',
        pinInput: appState.adminSessionPin,
        partnerId: String(targetId)
      })
        .then(function(res) {
          if (res && res.status === 'success') {
            appState.adminData = res.adminData;
            renderAdminDashboardUI();
            showToast(res.message || 'Partner berhasil dihapus');
          } else {
            showToast((res && res.message) ? res.message : 'Gagal menghapus partner');
          }
        })
        .catch(function() {
          showToast('Gagal terhubung ke server API');
        });
    }
    return;
  }

  showToast('Menghapus item...');
  if (isApiConfigured()) {
    apiPostRequest({
      action: 'deleteProduct',
      pinInput: appState.adminSessionPin,
      productId: String(targetId)
    })
      .then(function(res) {
        if (res && res.status === 'success') {
          appState.adminData = res.adminData;
          appState.catalogCache = {};
          renderAdminDashboardUI();
          showToast(res.message || 'Item berhasil dihapus');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal menghapus item');
        }
      })
      .catch(function() {
        showToast('Gagal terhubung ke server API');
      });
  }
}

function saveAdminSettingsForm() {
  stopAdminTestAudioIfActive();

  var btn = document.getElementById('btnSaveSettings');
  btn.textContent = 'Menyimpan Pengaturan...';
  btn.disabled = true;

  var s2Judul = String(document.getElementById('setSlide2Judul').value || '').trim();
  var s2Sub = String(document.getElementById('setSlide2Sub').value || '').trim();
  var s3Judul = String(document.getElementById('setSlide3Judul').value || '').trim();
  var s3Sub = String(document.getElementById('setSlide3Sub').value || '').trim();

  var payload = {
    tema_warna: String(document.getElementById('setTemaWarna').value || 'organic_lime'),
    musik_latar: String(document.getElementById('setMusikLatar').value || 'AKTIF'),
    musik_preset: String(document.getElementById('setMusikPreset').value || 'luxury_lounge'),
    musik_volume: String(document.getElementById('setMusikVolume').value || '65'),
    musik_custom_url: String(document.getElementById('setMusikCustomUrl').value || '').trim(),
    tampil_hero: String(document.getElementById('setTampilHero').value || 'YA'),
    tampil_callout: String(document.getElementById('setTampilCallout').value || 'YA'),
    tampil_partner: String(document.getElementById('setTampilPartner').value || 'YA'),
    hero_badge: String(document.getElementById('setHeroBadge').value || '').trim(),
    hero_judul: String(document.getElementById('setHeroJudul').value || '').trim(),
    hero_subjudul: String(document.getElementById('setHeroSub').value || '').trim(),
    hero_cta_teks: String(document.getElementById('setHeroCta').value || '').trim(),
    hero_slide_2: 'WEB APP FINANSIAL|' + s2Judul + '|' + s2Sub + '|Lihat Produk|moneymap',
    hero_slide_3: 'UNDANGAN DIGITAL|' + s3Judul + '|' + s3Sub + '|Pilih Tema|undangan',
    tagline_studio: String(document.getElementById('setTagline').value || '').trim(),
    url_form_request: String(document.getElementById('setUrlForm').value || '').trim(),
    url_lynk_utama: String(document.getElementById('setUrlLynk').value || '').trim(),
    nomor_wa_cs: String(document.getElementById('setWaCs').value || '').trim(),
    username_ig: String(document.getElementById('setIgUser').value || '').trim(),
    pin_baru: String(document.getElementById('setNewPin').value || '').trim()
  };

  if (isApiConfigured()) {
    apiPostRequest({
      action: 'saveSettings',
      pinInput: appState.adminSessionPin,
      settingsPayload: payload
    })
      .then(function(res) {
        btn.textContent = 'Simpan Semua Pengaturan';
        btn.disabled = false;
        if (res && res.status === 'success') {
          if (res.pinChanged && res.newPin) {
            appState.adminSessionPin = res.newPin;
          }
          if (res.publicSettings) {
            applyPublicSettings(res.publicSettings);
            if (String(res.publicSettings.musik_latar).toUpperCase() === 'AKTIF' && !ambientAudioState.userManuallyPaused) {
              startAmbientMusic();
            }
          }
          if (res.adminData) {
            appState.adminData = res.adminData;
          }
          document.getElementById('setNewPin').value = '';
          showToast(res.message || 'Pengaturan disimpan');
        } else {
          showToast((res && res.message) ? res.message : 'Gagal menyimpan pengaturan');
        }
      })
      .catch(function() {
        btn.textContent = 'Simpan Semua Pengaturan';
        btn.disabled = false;
        showToast('Gagal terhubung ke server API');
      });
  } else {
    btn.textContent = 'Simpan Semua Pengaturan';
    btn.disabled = false;
    showToast('API Apps Script (/exec) belum terhubung');
  }
}

// ==========================================================================
// 10. UTILITY FUNCTIONS (TOAST & XSS ESCAPING)
// ==========================================================================
var toastTimer = null;

function showToast(message) {
  var el = document.getElementById('toastMsg');
  if (!el) {
    return;
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function() {
    el.classList.remove('show');
  }, 2600);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
