// KO: 데이터 로딩/캐시와 화면 모드 전환 흐름을 관리합니다.
// EN: Manage data loading/caching and view-mode switching flow.
export function createDataController(deps) {
  const {
    state,
    el,
    indexUrl,
    categoryIndexUrl,
    searchIndexUrl,
    updateIssueNavVisibility,
    renderIssueNav,
    renderCategoryOptions,
    renderIssuePdfLink,
    renderArticleList,
    renderArticleDetail,
    renderCornerList,
    renderCornerFilterOptions
  } = deps;

  // KO: 데이터 버전을 붙인 URL을 만듭니다. 새 데이터가 들어오면 version이 바뀌어 캐시가 갱신됩니다.
  // EN: Build a URL tagged with the data version so caches refresh only when data changes.
  function versionedUrl(url) {
    const version = state.payload?.version || state.payload?.generatedAt || "";
    return version ? `${url}?v=${encodeURIComponent(version)}` : url;
  }

  // KO: 기본 인덱스를 읽어 호수 목록 상태를 초기화합니다.
  // EN: Load the main index and initialize issue state.
  async function loadData() {
    try {
      // KO: 인덱스는 항상 서버에 재검증(ETag)하고, 나머지 파일은 인덱스 version으로 캐시를 갱신합니다.
      // EN: Always revalidate the index (ETag); other files are cache-busted by the index version.
      const response = await fetch(indexUrl, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.payload = await response.json();
    } catch {
      el.heroMeta.textContent = "데이터 없음 · npm run build:data 를 먼저 실행해주세요.";
      return;
    }

    state.issues = Array.isArray(state.payload.issues) ? state.payload.issues : [];
    state.issues.sort((a, b) => b.issueNo - a.issueNo);

    if (state.issues[0]) {
      state.selectedIssueId = String(state.issues[0].webzineId);
    }
  }

  // KO: 특정 호수로 전환하고 관련 목록/본문 상태를 갱신합니다.
  // EN: Switch to a target issue and refresh list/detail state.
  async function switchIssue(webzineId) {
    const key = String(webzineId);
    state.selectedIssueId = key;
    state.isLoadingIssue = true;
    updateIssueNavVisibility();
    renderIssueNav();
    renderCategoryOptions();
    renderIssuePdfLink();
    renderArticleList();

    await loadIssueData(key);

    state.articles = state.loadedIssues.get(key) || [];
    state.isLoadingIssue = false;

    if (!state.articles.some((a) => a.id === state.selectedArticleId)) {
      state.selectedArticleId = state.articles[0]?.id || null;
    }

    if (state.viewMode === "corner") renderCornerList();
    renderCategoryOptions();
    renderArticleList();
    renderArticleDetail();
  }

  // KO: 호수 JSON을 읽어 기사 캐시에 저장합니다.
  // EN: Load one issue JSON and cache its articles.
  async function loadIssueData(webzineId) {
    const key = String(webzineId);
    if (state.loadedIssues.has(key)) return;

    const issueMeta = state.issues.find((i) => String(i.webzineId) === key);
    if (!issueMeta?.filePath) return;

    const response = await fetch(versionedUrl(`data/${issueMeta.filePath}`));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const articles = data.articles.map((article) => ({
      ...article,
      issueId: key,
      issueNo: data.issueNo,
      issueLabel: data.issueLabel,
      issueDateLabel: data.dateLabel,
      coverUrl: data.coverUrl,
      searchBlob: `${article.title} ${article.author} ${article.category} ${article.bodyText}`.toLowerCase()
    }));
    articles.sort((a, b) => a.order - b.order);
    state.loadedIssues.set(key, articles);
  }

  // KO: 보기 방식과 검색 범위에 맞춰 검색창 안내 문구를 바꿉니다.
  // EN: Update the search placeholder for the current view and scope.
  function updateSearchPlaceholder() {
    if (state.viewMode === "corner") {
      el.searchInput.placeholder = "코너 이름, 제목, 필자로 검색";
    } else if (state.searchScope === "all") {
      el.searchInput.placeholder = "제목, 필자, 코너로 전체 호수 검색";
    } else {
      el.searchInput.placeholder = "제목, 필자, 본문으로 검색";
    }
  }

  // KO: 전체 호수 검색 색인(제목·필자·코너)을 한 번만 불러와 캐시합니다.
  // EN: Load and cache the cross-issue search index (title/author/corner) once.
  function ensureSearchIndexLoaded() {
    if (state.searchIndex) return Promise.resolve(state.searchIndex);
    if (state.searchIndexPromise) return state.searchIndexPromise;

    const issueById = new Map(state.issues.map((issue) => [Number(issue.webzineId), issue]));
    state.searchIndexError = false;
    state.searchIndexPromise = fetch(versionedUrl(searchIndexUrl))
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        const entries = Array.isArray(payload.articles) ? payload.articles : [];
        state.searchIndex = entries.map((entry) => {
          const issue = issueById.get(Number(entry.w));
          return {
            id: entry.id,
            webzineId: entry.w,
            issueNo: entry.n,
            issueLabel: issue?.issueLabel || `${entry.n}호`,
            title: entry.t,
            author: entry.a,
            category: entry.c,
            searchBlob: `${entry.t} ${entry.a} ${entry.c}`.toLowerCase()
          };
        });
        return state.searchIndex;
      })
      .catch((error) => {
        state.searchIndexError = true;
        throw error;
      })
      .finally(() => {
        state.searchIndexPromise = null;
      });
    return state.searchIndexPromise;
  }

  // KO: 전체 호수 검색 결과를 반환합니다. 색인이 없으면 null입니다.
  // EN: Return cross-issue search results, or null while the index is not loaded.
  function globalSearchResults() {
    if (!state.searchIndex) return null;
    return state.searchIndex.filter((entry) => {
      if (state.selectedCategory !== "all" && entry.category !== state.selectedCategory) return false;
      return entry.searchBlob.includes(state.query);
    });
  }

  // KO: 호수 모드/코너 모드를 전환하고 화면 상태를 맞춥니다.
  // EN: Switch between issue and corner modes and align UI state.
  // KO: preset으로 진입할 코너/기사를 미리 지정할 수 있습니다(공유 링크 복원용).
  // EN: preset can pre-select a corner/article (used when restoring a shared link).
  function switchViewMode(mode, preset = {}) {
    if (state.viewMode === mode) return;
    state.viewMode = mode;
    state.selectedCorner = preset.corner || "";
    state.selectedArticleId = preset.articleId || null;

    if (el.cornerFilterField) {
      el.cornerFilterField.hidden = mode !== "corner";
    }
    if (el.categoryField) {
      el.categoryField.hidden = mode === "corner";
    }
    el.tabIssue.classList.toggle("is-active", mode === "issue");
    el.tabCorner.classList.toggle("is-active", mode === "corner");
    el.tabIssue.setAttribute("aria-selected", String(mode === "issue"));
    el.tabCorner.setAttribute("aria-selected", String(mode === "corner"));
    el.tabIssue.tabIndex = mode === "issue" ? 0 : -1;
    el.tabCorner.tabIndex = mode === "corner" ? 0 : -1;
    if (el.searchScopeField) {
      el.searchScopeField.hidden = mode === "corner";
    }
    updateSearchPlaceholder();
    el.issuePanel.classList.toggle("is-corner-mode", mode === "corner");
    el.listTitle.textContent = mode === "corner" ? "코너별 제목" : "기사 목록";
    updateIssueNavVisibility();
    el.issueCoverWrap.hidden = mode === "corner" || !currentIssue()?.coverUrl;
    el.cornerList.hidden = mode === "issue";

    if (mode === "corner") {
      state.isLoadingCorner = true;
      renderCornerList();
      renderCategoryOptions();
      renderArticleList();
      renderArticleDetail();
      initializeCornerMode().then(() => {
        state.isLoadingCorner = false;
        renderCornerFilterOptions();
        renderCornerList();
        renderArticleList();
        renderArticleDetail();
      }).catch(() => {
        state.isLoadingCorner = false;
        renderCornerFilterOptions();
        renderCornerList();
        renderArticleList();
        renderArticleDetail();
      });
      return;
    }

    renderIssueNav();
    renderCategoryOptions();
    renderIssuePdfLink();
    renderArticleList();
    renderArticleDetail();
  }

  // KO: 코너 모드 진입 시 기본 코너와 목록 데이터를 준비합니다.
  // EN: Prepare default corner and list data when entering corner mode.
  async function initializeCornerMode() {
    await loadCategoryIndex();
    if (!state.selectedCorner || !getCornerCategories().includes(state.selectedCorner)) {
      state.selectedCorner = getDefaultCorner();
    }
    await ensureSelectedCornerLoaded();
  }

  // KO: 카테고리 인덱스를 한 번만 로드해 캐시합니다.
  // EN: Load and cache the category index once.
  async function loadCategoryIndex() {
    if (state.categoryIndex) {
      return;
    }

    const response = await fetch(versionedUrl(categoryIndexUrl));
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    state.categoryIndex = await response.json();
  }

  // KO: 카테고리 엔트리 목록을 안전하게 반환합니다.
  // EN: Return category entries in a safe array form.
  function getCategoryEntries() {
    const categories = state.categoryIndex?.categories;
    return Array.isArray(categories) ? categories : [];
  }

  // KO: 카테고리 이름으로 인덱스 엔트리를 찾습니다.
  // EN: Find a category index entry by category name.
  function findCategoryEntryByName(categoryName) {
    return getCategoryEntries().find((entry) => entry.category === categoryName) || null;
  }

  // KO: 카테고리별 기사 JSON을 로드하고 캐시합니다.
  // EN: Load and cache category-specific article JSON.
  async function loadCategoryArticlesByName(categoryName) {
    const normalized = String(categoryName || "").trim();
    if (!normalized) {
      return [];
    }

    if (state.loadedCategoryArticles.has(normalized)) {
      return state.loadedCategoryArticles.get(normalized) || [];
    }

    if (state.categoryLoadPromises.has(normalized)) {
      return state.categoryLoadPromises.get(normalized);
    }

    const loadPromise = (async () => {
      await loadCategoryIndex();
      const entry = findCategoryEntryByName(normalized);
      if (!entry?.filePath) {
        state.loadedCategoryArticles.set(normalized, []);
        return [];
      }

      const response = await fetch(versionedUrl(`data/${entry.filePath}`));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = await response.json();
      const articles = (Array.isArray(payload.articles) ? payload.articles : []).map((article) => ({
        ...article,
        searchBlob: `${article.title || ""} ${article.author || ""} ${article.category || ""} ${article.summary || ""}`.toLowerCase()
      }));
      state.loadedCategoryArticles.set(normalized, articles);
      return articles;
    })();

    state.categoryLoadPromises.set(normalized, loadPromise);

    try {
      return await loadPromise;
    } finally {
      state.categoryLoadPromises.delete(normalized);
    }
  }

  // KO: 선택된 코너의 기사와 원본 호수 데이터를 보장합니다.
  // EN: Ensure selected corner articles and source issue data are loaded.
  async function ensureSelectedCornerLoaded() {
    if (!state.selectedCorner) {
      return;
    }

    const pinnedCorner = "도전님 훈시";
    const categoriesToLoad = state.cornerFilter !== "all"
      ? [...new Set([state.selectedCorner, pinnedCorner].filter(Boolean))]
      : [state.selectedCorner];

    const loadedLists = await Promise.all(categoriesToLoad.map((category) => loadCategoryArticlesByName(category)));
    const list = loadedLists[0] || [];
    if (!list.some((article) => article.id === state.selectedArticleId)) {
      state.selectedArticleId = list[0]?.id || null;
    }

    const selected = list.find((article) => article.id === state.selectedArticleId);
    if (selected?.webzineId) {
      await loadIssueData(String(selected.webzineId));
    }
  }

  // KO: 코너 목록을 정렬하고 고정 코너를 맨 앞으로 배치합니다.
  // EN: Sort corner categories and pin the fixed corner to the top.
  function getCornerCategories() {
    const pinnedCorner = "도전님 훈시";
    const categories = [...new Set(getCategoryEntries().map((entry) => entry.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
    const pinnedIndex = categories.indexOf(pinnedCorner);
    if (pinnedIndex > 0) {
      categories.splice(pinnedIndex, 1);
      categories.unshift(pinnedCorner);
    }
    return categories;
  }

  // KO: 현재 필터 기준으로 노출할 코너 목록을 계산합니다.
  // EN: Compute visible corner categories based on the current filter.
  function getVisibleCornerCategories() {
    const pinnedCorner = "도전님 훈시";
    const categories = getCornerCategories();
    const filtered = state.cornerFilter === "all"
      ? categories
      : categories.filter((category) => category === pinnedCorner || category === state.cornerFilter);

    if (!state.query) {
      return filtered;
    }

    // KO: 검색어가 있으면 코너 이름이 맞거나, 이미 불러온 코너 기사 중 검색어가 맞는 코너만 남깁니다.
    // EN: With a query, keep corners whose name matches or whose loaded articles match.
    return filtered.filter((category) => {
      if (category.toLowerCase().includes(state.query)) return true;
      const articles = state.loadedCategoryArticles.get(category);
      return Array.isArray(articles) && articles.some((article) => article.searchBlob.includes(state.query));
    });
  }

  // KO: 코너 아코디언 항목의 펼침 여부를 판단합니다.
  // EN: Determine whether a corner accordion section should expand.
  function shouldExpandCorner(category) {
    const pinnedCorner = "도전님 훈시";
    return state.selectedCorner === category || (state.cornerFilter !== "all" && category === pinnedCorner);
  }

  // KO: 기본 선택 코너를 반환합니다.
  // EN: Return the default corner selection.
  function getDefaultCorner() {
    const categories = getCornerCategories();
    return categories[0] || "";
  }

  // KO: 현재 선택된 호수 메타를 반환합니다.
  // EN: Return metadata for the currently selected issue.
  function currentIssue() {
    if (state.selectedIssueId === "all") {
      return null;
    }

    return state.issues.find((issue) => String(issue.webzineId) === state.selectedIssueId) || null;
  }

  // KO: 현재 모드 기준의 기사 원본 목록을 반환합니다.
  // EN: Return the base article list for the current mode.
  function filteredArticlesForIssue() {
    if (state.viewMode === "corner") {
      if (!state.selectedCorner) {
        return [];
      }
      return state.loadedCategoryArticles.get(state.selectedCorner) || [];
    }
    return state.articles;
  }

  // KO: 카테고리/검색 조건을 적용한 기사 목록을 반환합니다.
  // EN: Return articles filtered by category and search query.
  function filteredArticles() {
    return filteredArticlesForIssue().filter((article) => {
      if (state.viewMode === "issue" && state.selectedCategory !== "all" && article.category !== state.selectedCategory) {
        return false;
      }

      if (state.query && !article.searchBlob.includes(state.query)) {
        return false;
      }

      return true;
    });
  }

  return {
    loadData,
    switchIssue,
    loadIssueData,
    ensureSearchIndexLoaded,
    globalSearchResults,
    updateSearchPlaceholder,
    switchViewMode,
    initializeCornerMode,
    loadCategoryIndex,
    getCategoryEntries,
    findCategoryEntryByName,
    loadCategoryArticlesByName,
    ensureSelectedCornerLoaded,
    getCornerCategories,
    getVisibleCornerCategories,
    shouldExpandCorner,
    getDefaultCorner,
    currentIssue,
    filteredArticlesForIssue,
    filteredArticles
  };
}