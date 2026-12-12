#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

const args = parseArgs(process.argv.slice(2));
const outputDir = path.resolve(args.output || "data");

main().catch((error) => {
  console.error(`[build-categories] failed: ${error.message}`);
  process.exit(1);
});

// [KO] 카테고리별 기사 묶음을 만들고 카테고리 인덱스 파일을 생성합니다.
// [EN] Build category-wise article bundles and write category index files.
async function main() {
  const indexPath = path.join(outputDir, "index.json");
  const indexRaw = await fs.readFile(indexPath, "utf-8");
  const index = JSON.parse(indexRaw);
  const issues = Array.isArray(index.issues) ? [...index.issues] : [];

  if (issues.length === 0) {
    throw new Error("no issues found in data/index.json");
  }

  issues.sort((a, b) => Number(b.issueNo || 0) - Number(a.issueNo || 0));

  const categoryMap = new Map();
  // [KO] 전체 호수 검색용 가벼운 색인(제목·필자·코너)입니다. 본문은 너무 커서 넣지 않습니다.
  // [EN] Lightweight cross-issue search index (title/author/corner). Bodies are too large to include.
  const searchEntries = [];

  for (const issue of issues) {
    if (!issue?.filePath) {
      continue;
    }

    const issueFilePath = path.join(outputDir, issue.filePath);
    const issueRaw = await fs.readFile(issueFilePath, "utf-8");
    const issueData = JSON.parse(issueRaw);
    const articles = Array.isArray(issueData.articles) ? issueData.articles : [];

    for (const article of articles) {
      searchEntries.push({
        id: article.id,
        w: Number(issue.webzineId || 0),
        n: Number(issue.issueNo || 0),
        o: Number(article.order || 0),
        t: article.title || "",
        a: article.author || "",
        c: article.category || ""
      });

      const originalCategory = normalizeCategory(article.category);
      const { key, label } = groupCategory(originalCategory);
      if (!categoryMap.has(key)) {
        categoryMap.set(key, {
          labelCounts: new Map(),
          latestIssueNo: Number(issue.issueNo || 0),
          articles: []
        });
      }

      const bucket = categoryMap.get(key);
      bucket.labelCounts.set(label, (bucket.labelCounts.get(label) || 0) + 1);
      bucket.latestIssueNo = Math.max(bucket.latestIssueNo, Number(issue.issueNo || 0));
      bucket.articles.push({
        id: article.id,
        issueNo: Number(issue.issueNo || 0),
        issueLabel: issue.issueLabel || "",
        issueDateLabel: issue.dateLabel || "",
        webzineId: Number(issue.webzineId || 0),
        order: Number(article.order || 0),
        originalCategory,
        title: article.title || "",
        author: article.author || "",
        summary: article.summary || "",
        sourceUrl: article.sourceUrl || ""
      });
    }
  }

  // [KO] 묶인 코너의 표시 이름은 가장 많이 쓰인 표기로 정하고, 기사에도 같은 이름을 붙입니다.
  // [EN] Name each grouped corner after its most-used spelling and stamp it on its articles.
  for (const bucket of categoryMap.values()) {
    const [label] = [...bucket.labelCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))[0];
    bucket.category = label;
    bucket.categoryId = makeCategoryId(label);
    for (const article of bucket.articles) {
      article.category = label;
    }
  }

  const categories = [...categoryMap.values()].sort((a, b) => {
    if (b.latestIssueNo !== a.latestIssueNo) {
      return b.latestIssueNo - a.latestIssueNo;
    }
    return a.category.localeCompare(b.category, "ko");
  });

  const categoriesDir = path.join(outputDir, "categories");
  const itemsDir = path.join(categoriesDir, "items");
  // [KO] 묶음 규칙이 바뀌면 예전 코너 파일이 남지 않도록 items 폴더를 비우고 다시 만듭니다.
  // [EN] Recreate the items folder so files from old grouping rules do not linger.
  await fs.rm(itemsDir, { recursive: true, force: true });
  await fs.mkdir(itemsDir, { recursive: true });

  const indexItems = [];

  for (const item of categories) {
    item.articles.sort((a, b) => {
      if (b.issueNo !== a.issueNo) {
        return b.issueNo - a.issueNo;
      }
      return a.order - b.order;
    });

    const fileName = `${item.categoryId}.json`;
    const filePath = path.join(itemsDir, fileName);

    const payload = {
      version: index.version,
      generatedAt: new Date().toISOString(),
      source: index.source || "https://webzine.daesoon.org/",
      category: item.category,
      categoryId: item.categoryId,
      articleCount: item.articles.length,
      latestIssueNo: item.latestIssueNo,
      articles: item.articles
    };

    await fs.writeFile(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf-8");

    indexItems.push({
      category: item.category,
      categoryId: item.categoryId,
      articleCount: item.articles.length,
      latestIssueNo: item.latestIssueNo,
      filePath: `categories/items/${fileName}`
    });
  }

  const categoriesIndex = {
    version: index.version,
    generatedAt: new Date().toISOString(),
    source: index.source || "https://webzine.daesoon.org/",
    totalCategories: indexItems.length,
    categories: indexItems
  };

  await fs.writeFile(path.join(categoriesDir, "index.json"), `${JSON.stringify(categoriesIndex, null, 2)}\n`, "utf-8");

  searchEntries.sort((a, b) => b.n - a.n || a.o - b.o);
  const searchIndex = {
    version: index.version,
    fields: { id: "article id", w: "webzineId", n: "issueNo", o: "order", t: "title", a: "author", c: "category" },
    articles: searchEntries.map(({ o, ...rest }) => rest)
  };
  // [KO] 용량을 줄이려고 들여쓰기 없이 저장합니다.
  // [EN] Written without indentation to keep the file small.
  await fs.writeFile(path.join(outputDir, "search-index.json"), `${JSON.stringify(searchIndex)}\n`, "utf-8");

  console.log(`[build-categories] done: ${indexItems.length} categories, ${searchEntries.length} search entries`);
}

// [KO] 비어 있거나 누락된 카테고리를 기본 라벨로 정규화합니다.
// [EN] Normalize empty or missing categories to a default label.
function normalizeCategory(value) {
  const text = String(value || "").trim();
  return text.length > 0 ? text : "미분류";
}

// [KO] 같은 코너의 여러 표기를 하나로 묶습니다.
//      - 연재 회차 "(71)", 끝 숫자, 로마 숫자(Ⅱ, (II))를 떼고 띄어쓰기 차이는 무시합니다.
//      - 캠프 공지·일정·소감문은 "대순청소년 캠프", 문예공모전 안내·발표는 "대순문예공모전"으로 모읍니다.
// [EN] Group spelling variants of the same corner: drop serial numbers and roman numerals,
//      ignore spacing, and fold camp and literary-contest notices into one corner each.
function groupCategory(category) {
  let label = category.replace(/\s+/g, " ").trim();
  label = label.replace(/\s*[([]\s*(\d+|[IVX]+)\s*[)\]]\s*$/i, "");
  label = label.replace(/\s*[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*$/, "");
  label = label.replace(/([가-힣])\s*\d+$/, "$1");
  label = label.trim() || category;

  if (label.includes("캠프")) {
    label = "대순청소년 캠프";
  } else if (/문예\s*공모/.test(label)) {
    label = "대순문예공모전";
  }

  return { key: label.replace(/\s+/g, ""), label };
}

// [KO] 카테고리 이름에서 안정적인 짧은 카테고리 ID를 생성합니다.
// [EN] Generate a stable short category id from category name.
function makeCategoryId(name) {
  let hash = 5381;
  for (const ch of name) {
    hash = ((hash << 5) + hash) ^ ch.codePointAt(0);
  }
  return `cat-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

// [KO] --key value 또는 --flag 형태의 CLI 인자를 파싱합니다.
// [EN] Parse CLI flags like --key value or --flag.
function parseArgs(argv) {
  const output = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      continue;
    }

    const key = token.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      output[key] = true;
      continue;
    }

    output[key] = next;
    index += 1;
  }

  return output;
}
