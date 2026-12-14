import { createViewController } from "./js/view-controller.js";
import { createDataController } from "./js/data-controller.js";

const INDEX_URL = "data/index.json";
const CATEGORY_INDEX_URL = "data/categories/index.json";
const SEARCH_INDEX_URL = "data/search-index.json";

const state = {
  payload: null,
  issues: [],
  articles: [],
  loadedIssues: new Map(),
  categoryIndex: null,
  loadedCategoryArticles: new Map(),
  categoryLoadPromises: new Map(),
  isLoadingIssue: false,
  isLoadingCorner: false,
  selectedIssueId: "all",
  selectedCategory: "all",
  searchScope: "issue",
  searchIndex: null,
  searchIndexPromise: null,
  searchIndexError: false,
  cornerFilter: "all",
  selectedArticleId: null,
  viewMode: "issue",
  selectedCorner: "",
  query: "",
  isMobileIssuePanelOpen: false,
  lastRenderedArticleId: null,
  hasRenderedArticle: false
};

const el = {
  heroMeta: document.querySelector("#heroMeta"),
  resultMeta: document.querySelector("#resultMeta"),
  articleList: document.querySelector("#articleList"),
  articleEmpty: document.querySelector("#articleEmpty"),
  articleView: document.querySelector("#articleView"),
  articleIssue: document.querySelector("#articleIssue"),
  articleCategory: document.querySelector("#articleCategory"),
  articleTitle: document.querySelector("#articleTitle"),
  articleAuthor: document.querySelector("#articleAuthor"),
  articleBody: document.querySelector("#articleBody"),
  articleSourceLink: document.querySelector("#articleSourceLink"),
  articleCopyLinkBtn: document.querySelector("#articleCopyLinkBtn"),
  issuePdfLink: document.querySelector("#issuePdfLink"),
  searchInput: document.querySelector("#searchInput"),
  searchScopeSelect: document.querySelector("#searchScopeSelect"),
  searchScopeField: document.querySelector("#searchScopeField"),
  categorySelect: document.querySelector("#categorySelect"),
  categoryField: document.querySelector("#categoryField"),
  cornerFilterSelect: document.querySelector("#cornerFilterSelect"),
  cornerFilterField: document.querySelector("#cornerFilterField"),
  tabIssue: document.querySelector("#tabIssue"),
  tabCorner: document.querySelector("#tabCorner"),
  listTitle: document.querySelector("#listTitle"),
  cornerList: document.querySelector("#cornerList"),
  mobileIssuePanelToggle: document.querySelector("#mobileIssuePanelToggle"),
  issuePanel: document.querySelector("#issuePanel"),
  readerPanel: document.querySelector(".reader-panel"),
  issueNav: document.querySelector("#issueNav"),
  prevIssueBtn: document.querySelector("#prevIssueBtn"),
  nextIssueBtn: document.querySelector("#nextIssueBtn"),
  issueSelect: document.querySelector("#issueSelect"),
  issueCoverWrap: document.querySelector("#issueCoverWrap"),
  issueCoverImg: document.querySelector("#issueCoverImg"),
  issueCoverToggle: document.querySelector("#issueCoverToggle"),
  quickNav: document.querySelector("#quickNav"),
  quickToListTopBtn: document.querySelector("#quickToListTopBtn"),
  quickToTopBtn: document.querySelector("#quickToTopBtn"),
  quickToMenuBtn: document.querySelector("#quickToMenuBtn")
};

let viewController;
let dataController;

dataController = createDataController({
  state,
  el,
  indexUrl: INDEX_URL,
  categoryIndexUrl: CATEGORY_INDEX_URL,
  searchIndexUrl: SEARCH_INDEX_URL,
  updateIssueNavVisibility,
  renderIssueNav,
  renderCategoryOptions,
  renderIssuePdfLink,
  renderArticleList,
  renderArticleDetail,
  renderCornerList,
  renderCornerFilterOptions
});

viewController = createViewController({
  state,
  el,
  currentIssue,
  filteredArticlesForIssue,
  filteredArticles,
  getCornerCategories,
  getVisibleCornerCategories,
  shouldExpandCorner,
  getDefaultCorner,
  ensureSelectedCornerLoaded,
  loadIssueData,
  ensureSearchIndexLoaded,
  globalSearchResults: () => dataController.globalSearchResults(),
  setMobileIssuePanelOpen,
  scrollReaderIntoViewIfMobile,
  resetArticleScrollPosition,
  updateQuickNavVisibility,
  syncLocation
});

boot();

// [KO] 앱 초기 렌더 흐름을 실행하고 기본 화면 상태를 구성합니다.
// [EN] Runs initial app bootstrap flow and sets up the default screen state.
async function boot() {
  // KO: 다른 렌더링이 주소를 바꾸기 전에 공유 링크(#a=기사ID&c=코너)를 먼저 읽어 둡니다.
  // EN: Read the shared-link hash (#a=articleId&c=corner) before any render rewrites it.
  const initialRoute = parseRoute();
  updateIssueNavVisibility();
  bindEvents();
  await loadData();
  if (!state.payload) return;
  updateHero();
  renderIssueNav();
  renderIssuePdfLink();

  const initialIssueId = issueIdFromArticleId(initialRoute.articleId);
  if (initialIssueId && !initialRoute.corner) {
    state.selectedIssueId = initialIssueId;
    state.selectedArticleId = initialRoute.articleId;
  }

  if (state.selectedIssueId && state.selectedIssueId !== "all") {
    await switchIssue(state.selectedIssueId);
  } else {
    renderCategoryOptions();
    renderArticleList();
    renderArticleDetail();
  }

  if (initialRoute.corner) {
    switchViewMode("corner", { corner: initialRoute.corner, articleId: initialRoute.articleId });
  }

  updateIssueNavVisibility();
}

// [KO] 주소의 해시(#a=기사ID&c=코너)를 읽습니다.
// [EN] Parses the location hash (#a=articleId&c=corner).
function parseRoute() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return {
    articleId: params.get("a") || "",
    corner: params.get("c") || ""
  };
}

// [KO] 기사 ID(w348-b123-m4)에서 호수 ID를 꺼내고, 알려진 호수일 때만 반환합니다.
// [EN] Extracts the issue id from an article id (w348-b123-m4) when it is a known issue.
function issueIdFromArticleId(articleId) {
  const match = /^w(\d+)-/.exec(articleId || "");
  if (!match) return "";
  return state.issues.some((issue) => String(issue.webzineId) === match[1]) ? match[1] : "";
}

// [KO] 현재 보고 있는 기사와 코너를 주소에 반영해 링크를 공유·즐겨찾기할 수 있게 합니다.
// [EN] Mirrors the current article/corner into the URL so it can be shared or bookmarked.
function syncLocation() {
  const params = new URLSearchParams();
  if (state.viewMode === "corner" && state.selectedCorner) params.set("c", state.selectedCorner);
  if (state.selectedArticleId) params.set("a", state.selectedArticleId);
  const hash = params.toString() ? `#${params.toString()}` : "";
  if (hash === window.location.hash) return;
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
}

// [KO] 주소를 직접 바꾸거나 붙여넣었을 때 해당 기사/코너로 이동합니다.
// [EN] Navigates to the article/corner when the hash is edited or pasted.
async function applyRoute(route) {
  if (!state.payload) return;

  if (route.corner) {
    if (state.viewMode !== "corner") {
      switchViewMode("corner", { corner: route.corner, articleId: route.articleId });
      return;
    }
    state.selectedCorner = route.corner;
    state.selectedArticleId = route.articleId || null;
    renderCornerList();
    await ensureSelectedCornerLoaded();
    renderCornerList();
    renderArticleDetail();
    return;
  }

  const issueId = issueIdFromArticleId(route.articleId);
  if (!issueId) return;
  if (state.viewMode !== "issue") switchViewMode("issue");
  state.selectedArticleId = route.articleId;
  await switchIssue(issueId);
}

// [KO] 현재 기사 주소를 클립보드에 복사합니다.
// [EN] Copies the current article URL to the clipboard.
async function copyCurrentLink() {
  syncLocation();
  const url = window.location.href;
  const button = el.articleCopyLinkBtn;
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = "복사됨";
  } catch {
    window.prompt("아래 주소를 복사하세요.", url);
  }
  setTimeout(() => {
    button.textContent = "링크 복사";
  }, 1500);
}

// [KO] 모바일에서는 호수 선택(◀ 호수 ▶)을 접힌 목록 패널 밖, 검색창 아래로 옮겨 항상 보이게 합니다.
// [EN] On mobile, move the issue picker out of the collapsed list panel so it stays visible.
function bindMobileIssueNavPlacement() {
  const slot = document.querySelector("#mobileIssueNavSlot");
  const home = el.issueNav.parentElement;
  if (!slot || !home) return;
  const media = window.matchMedia("(max-width: 1100px)");
  const place = () => {
    if (media.matches) {
      slot.append(el.issueNav);
    } else {
      home.prepend(el.issueNav);
    }
  };
  place();
  media.addEventListener("change", place);
}

// [KO] 화면 상호작용 이벤트를 한 곳에서 연결합니다.
// [EN] Binds all UI interaction events in one place.
function bindEvents() {
  bindMobileIssueNavPlacement();

  el.mobileIssuePanelToggle.addEventListener("click", () => {
    setMobileIssuePanelOpen(!state.isMobileIssuePanelOpen);
  });

  el.prevIssueBtn.addEventListener("click", async () => {
    const idx = state.issues.findIndex((i) => String(i.webzineId) === state.selectedIssueId);
    if (idx < state.issues.length - 1) await switchIssue(state.issues[idx + 1].webzineId);
  });

  el.nextIssueBtn.addEventListener("click", async () => {
    const idx = state.issues.findIndex((i) => String(i.webzineId) === state.selectedIssueId);
    if (idx > 0) await switchIssue(state.issues[idx - 1].webzineId);
  });

  el.issueSelect.addEventListener("change", async () => {
    await switchIssue(el.issueSelect.value);
    if (window.innerWidth <= 1100) setMobileIssuePanelOpen(false);
  });

  el.issueCoverToggle.addEventListener("click", () => {
    const isHidden = el.issueCoverImg.hidden;
    el.issueCoverImg.hidden = !isHidden;
    el.issueCoverToggle.textContent = isHidden ? "표지 ▴" : "표지 ▾";
    el.issueCoverToggle.setAttribute("aria-expanded", String(isHidden));
  });

  el.searchInput.addEventListener("input", () => {
    state.query = el.searchInput.value.trim().toLowerCase();
    if (state.viewMode === "corner") renderCornerList();
    renderArticleList();
  });

  el.searchScopeSelect?.addEventListener("change", () => {
    state.searchScope = el.searchScopeSelect.value === "all" ? "all" : "issue";
    dataController.updateSearchPlaceholder();
    if (state.searchScope === "all") ensureSearchIndexLoaded().then(renderArticleList, renderArticleList);
    renderArticleList();
  });

  el.categorySelect.addEventListener("change", () => {
    state.selectedCategory = el.categorySelect.value;
    renderArticleList();
  });

  el.cornerFilterSelect?.addEventListener("change", () => {
    // 코너 필터 변경 시 선택 코너를 필터 범위에 맞게 재설정.
    state.cornerFilter = el.cornerFilterSelect.value;
    const visibleCategories = getVisibleCornerCategories();
    const pinnedCorner = "도전님 훈시";
    if (state.cornerFilter !== "all") {
      // 특정 필터 선택 시 해당 코너를 우선 선택해 바로 내용을 확인할 수 있게 한다.
      state.selectedCorner = state.cornerFilter;
      state.selectedArticleId = null;
    } else if (!visibleCategories.includes(state.selectedCorner)) {
      state.selectedCorner = visibleCategories[0] || pinnedCorner;
      state.selectedArticleId = null;
    }

    renderCornerList();
    ensureSelectedCornerLoaded().then(() => {
      renderCornerList();
      renderArticleDetail();
    });
  });

  window.addEventListener("hashchange", () => {
    applyRoute(parseRoute());
  });

  el.articleCopyLinkBtn?.addEventListener("click", copyCurrentLink);

  el.tabIssue.addEventListener("click", () => switchViewMode("issue"));
  el.tabCorner.addEventListener("click", () => switchViewMode("corner"));

  // [KO] 탭 목록에서 좌우 화살표로 탭을 옮길 수 있게 합니다(WAI-ARIA 탭 패턴).
  // [EN] Arrow keys move between tabs (WAI-ARIA tabs pattern).
  [el.tabIssue, el.tabCorner].forEach((tab) => {
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = tab === el.tabIssue ? el.tabCorner : el.tabIssue;
      const target = event.key === "Home" ? el.tabIssue : event.key === "End" ? el.tabCorner : next;
      target.focus();
      switchViewMode(target === el.tabIssue ? "issue" : "corner");
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 1100 && state.isMobileIssuePanelOpen) {
      setMobileIssuePanelOpen(false);
    }

    updateIssueNavVisibility();
    updateQuickNavVisibility();
  });

  // 본문이 길 때 빠른 이동 버튼 노출 상태를 스크롤에 맞춰 갱신한다.
  window.addEventListener("scroll", updateQuickNavVisibility, { passive: true });
  el.articleBody.addEventListener("scroll", updateQuickNavVisibility, { passive: true });
  el.articleList.addEventListener("scroll", updateQuickNavVisibility, { passive: true });
  el.issuePanel.addEventListener("scroll", updateQuickNavVisibility, { passive: true });

  el.quickToListTopBtn?.addEventListener("click", () => {
    scrollArticleListTop();
  });

  el.quickToTopBtn?.addEventListener("click", () => {
    scrollArticleTop();
  });

  el.quickToMenuBtn?.addEventListener("click", () => {
    scrollToTopMenu();
  });
}

// [KO] 반응형 조건에 따라 호수 네비게이션 노출 상태를 갱신합니다.
// [EN] Updates issue navigation visibility based on responsive conditions.
function updateIssueNavVisibility() {
  return viewController.updateIssueNavVisibility();
}

// [KO] 모바일 호수 패널의 열림/닫힘 상태를 전환합니다.
// [EN] Toggles open/closed state of the mobile issue panel.
function setMobileIssuePanelOpen(isOpen) {
  return viewController.setMobileIssuePanelOpen(isOpen);
}

// [KO] 모바일에서 리더 패널이 보이도록 화면을 맞춥니다.
// [EN] Ensures the reader panel is visible on mobile.
function scrollReaderIntoViewIfMobile() {
  return viewController.scrollReaderIntoViewIfMobile();
}

// [KO] 본문 영역의 현재 스크롤 위치를 조회합니다.
// [EN] Returns current scroll position of the article area.
function articleScrollTop() {
  return viewController.articleScrollTop();
}

// [KO] 목록 영역의 현재 스크롤 위치를 조회합니다.
// [EN] Returns current scroll position of the article list area.
function articleListScrollTop() {
  return viewController.articleListScrollTop();
}

// [KO] 빠른 이동 버튼 노출 여부를 현재 스크롤 기준으로 갱신합니다.
// [EN] Refreshes quick navigation visibility based on scroll state.
function updateQuickNavVisibility() {
  return viewController.updateQuickNavVisibility();
}

// [KO] 기사 목록을 최상단으로 스크롤합니다.
// [EN] Scrolls the article list to the top.
function scrollArticleListTop() {
  return viewController.scrollArticleListTop();
}

// [KO] 기사 본문을 최상단으로 스크롤합니다.
// [EN] Scrolls article content to the top.
function scrollArticleTop() {
  return viewController.scrollArticleTop();
}

// [KO] 페이지 상단 메뉴 위치로 스크롤합니다.
// [EN] Scrolls to the top menu position.
function scrollToTopMenu() {
  return viewController.scrollToTopMenu();
}

// [KO] 본문이 바뀔 때 데스크톱/모바일 환경에 맞춰 읽기 위치를 상단으로 초기화합니다.
// [EN] Reset reading position to the top when article content changes, for desktop and mobile.
function resetArticleScrollPosition() {
  return viewController.resetArticleScrollPosition();
}

// [KO] 인덱스 데이터를 로드해 기본 상태를 초기화합니다.
// [EN] Loads index data and initializes base state.
async function loadData() {
  return dataController.loadData();
}

// [KO] 선택한 호수로 전환하고 관련 화면을 갱신합니다.
// [EN] Switches to selected issue and refreshes related views.
async function switchIssue(webzineId) {
  return dataController.switchIssue(webzineId);
}

// [KO] 특정 호수의 상세 데이터를 필요 시 로드합니다.
// [EN] Loads detailed data for a specific issue when needed.
async function loadIssueData(webzineId) {
  return dataController.loadIssueData(webzineId);
}

// [KO] 전체 호수 검색 색인을 필요할 때 한 번만 불러옵니다.
// [EN] Loads the cross-issue search index once, on demand.
async function ensureSearchIndexLoaded() {
  return dataController.ensureSearchIndexLoaded();
}

// [KO] 보기 모드를 호별/코너별로 전환합니다.
// [EN] Switches view mode between issue and corner.
function switchViewMode(mode, preset) {
  return dataController.switchViewMode(mode, preset);
}

// [KO] 코너 모드 진입 시 초기 선택 상태를 준비합니다.
// [EN] Prepares initial selection state when entering corner mode.
async function initializeCornerMode() {
  return dataController.initializeCornerMode();
}

// [KO] 코너 분류 인덱스를 로드합니다.
// [EN] Loads corner category index data.
async function loadCategoryIndex() {
  return dataController.loadCategoryIndex();
}

// [KO] 현재 사용 가능한 코너 항목 목록을 반환합니다.
// [EN] Returns currently available corner entries.
function getCategoryEntries() {
  return dataController.getCategoryEntries();
}

// [KO] 코너 이름으로 분류 항목을 조회합니다.
// [EN] Finds category entry by corner name.
function findCategoryEntryByName(categoryName) {
  return dataController.findCategoryEntryByName(categoryName);
}

// [KO] 코너 이름으로 연결된 기사 데이터를 불러옵니다.
// [EN] Loads category-linked articles by corner name.
async function loadCategoryArticlesByName(categoryName) {
  return dataController.loadCategoryArticlesByName(categoryName);
}

// [KO] 현재 선택 코너의 데이터가 로드되었는지 보장합니다.
// [EN] Ensures data for selected corner is loaded.
async function ensureSelectedCornerLoaded() {
  return dataController.ensureSelectedCornerLoaded();
}

// [KO] 전체 코너 카테고리 목록을 반환합니다.
// [EN] Returns full list of corner categories.
function getCornerCategories() {
  return dataController.getCornerCategories();
}

// [KO] 현재 필터 기준으로 보이는 코너 목록을 반환합니다.
// [EN] Returns corner categories visible under current filter.
function getVisibleCornerCategories() {
  return dataController.getVisibleCornerCategories();
}

// [KO] 주어진 코너를 기본 확장할지 여부를 계산합니다.
// [EN] Determines whether a given corner should be expanded by default.
function shouldExpandCorner(category) {
  return dataController.shouldExpandCorner(category);
}

// [KO] 코너 모드의 기본 선택 코너를 반환합니다.
// [EN] Returns default selected corner for corner mode.
function getDefaultCorner() {
  return dataController.getDefaultCorner();
}

// [KO] 코너 리스트 UI를 렌더링합니다.
// [EN] Renders the corner list UI.
function renderCornerList() {
  return viewController.renderCornerList();
}

// [KO] 코너 내부 기사 목록을 인라인으로 렌더링합니다.
// [EN] Renders inline article items within a corner block.
function renderCornerInlineArticles(cat, container) {
  return viewController.renderCornerInlineArticles(cat, container);
}

// [KO] 유효한 PDF 링크인지 검사합니다.
// [EN] Checks whether the given URL is a usable PDF link.
function hasUsablePdfUrl(url) {
  return viewController.hasUsablePdfUrl(url);
}

// [KO] 상단 히어로 메타 정보를 갱신합니다.
// [EN] Updates top hero metadata display.
function updateHero() {
  return viewController.updateHero();
}

// [KO] 호수 네비게이션 목록과 선택 상태를 렌더링합니다.
// [EN] Renders issue navigation list and selected state.
function renderIssueNav() {
  return viewController.renderIssueNav();
}

// [KO] 기사 카테고리 선택 옵션을 렌더링합니다.
// [EN] Renders article category filter options.
function renderCategoryOptions() {
  return viewController.renderCategoryOptions();
}

// [KO] 코너 필터 선택 옵션을 렌더링합니다.
// [EN] Renders corner filter options.
function renderCornerFilterOptions() {
  return viewController.renderCornerFilterOptions();
}

// [KO] 현재 호수의 PDF 링크 영역을 갱신합니다.
// [EN] Refreshes PDF link area for current issue.
function renderIssuePdfLink() {
  return viewController.renderIssuePdfLink();
}

// [KO] 현재 조건에 맞는 기사 목록을 렌더링합니다.
// [EN] Renders article list for current filters and mode.
function renderArticleList() {
  return viewController.renderArticleList();
}

// [KO] ID로 기사 객체를 찾아 반환합니다.
// [EN] Finds and returns an article object by ID.
function findArticleById(id) {
  return viewController.findArticleById(id);
}

// [KO] 선택된 기사 본문 상세 화면을 렌더링합니다.
// [EN] Renders detailed view for selected article.
function renderArticleDetail() {
  return viewController.renderArticleDetail();
}

// [KO] 현재 선택된 호수 정보를 반환합니다.
// [EN] Returns currently selected issue information.
function currentIssue() {
  return dataController.currentIssue();
}

// [KO] 현재 호수 기준으로 필터링된 기사 목록을 반환합니다.
// [EN] Returns filtered articles scoped to current issue.
function filteredArticlesForIssue() {
  return dataController.filteredArticlesForIssue();
}

// [KO] 현재 화면 조건 전체를 반영한 기사 목록을 반환합니다.
// [EN] Returns articles filtered by current view and conditions.
function filteredArticles() {
  return dataController.filteredArticles();
}

// [KO] HTML 텍스트를 안전하게 이스케이프합니다.
// [EN] Escapes text for safe HTML rendering.
function escapeHtml(value) {
  return viewController.escapeHtml(value);
}

// [KO] 속성 값에 사용할 텍스트를 안전하게 이스케이프합니다.
// [EN] Escapes text for safe HTML attribute usage.
function escapeAttribute(value) {
  return viewController.escapeAttribute(value);
}