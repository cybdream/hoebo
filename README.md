# 대순회보 뷰어

대순진리회 웹진 [대순회보](https://webzine.daesoon.org/)를 JSON 데이터로 수집해, 호수별·코너별로 찾아 읽을 수 있게 만든 정적 뷰어입니다. 빌드 과정 없이 정적 서버(GitHub Pages 등)에서 바로 동작합니다.

## 주요 기능

- 호수별 보기: 이전/다음 호 이동, 표지, PDF 링크
- 코너별 보기: 같은 코너의 여러 표기(연재 회차 번호, 띄어쓰기 차이)를 하나로 묶어 표시
- 검색
  - 현재 호: 제목, 필자, 본문
  - 전체 호수: 제목, 필자, 코너 (`data/search-index.json`)
  - 코너별 보기: 코너 이름과 불러온 기사
- 공유 링크: 보고 있는 기사가 주소에 남습니다(`#a=<기사ID>`, 코너별은 `&c=<코너>`). "링크 복사" 버튼 제공
- 원문 보기 링크
- 앱으로 설치(PWA): 안드로이드/PC 크롬·엣지는 "앱 설치" 버튼, iPhone/iPad는 Safari 공유 → "홈 화면에 추가". 한 번 본 화면과 기사는 오프라인에서도 열립니다.
  - `sw.js`는 앱 화면과 데이터 모두 네트워크 우선이라 배포나 매일 갱신된 데이터가 바로 반영되고, 오프라인일 때만 저장본을 씁니다. 앱 화면 파일 목록을 바꾸면 `sw.js`의 `CACHE_VERSION`을 올려 주세요.

## 실행

```bash
npm run build:data          # 최신 1개 호 수집 + 코너/검색 색인 생성
python -m http.server 5600  # 정적 서버 실행
```

브라우저에서 http://localhost:5600 을 엽니다.

## 스크립트

| 명령 | 설명 |
| --- | --- |
| `npm run build:data` | 최신 1개 호 수집 후 코너·검색 색인 생성 |
| `npm run build:data:latest3` / `latest6` / `latest12` / `all` | 최신 N개 호(또는 전체) 수집 |
| `npm run build:categories` | `data/issues` 기준으로 코너 묶음과 검색 색인만 다시 생성 |
| `npm run clean:data:authors` | 기존 데이터의 필자 칸 정리(HTML 태그 제거, 날짜는 `dateNote`로 이동) 후 색인 재생성 |
| `npm run verify:data` | 최신 1개 호 수집 검증만 수행(파일 저장 안 함) |
| `npm run check:latest` | 원 사이트에 새 호가 있는지 확인 |
| `npm run test:smoke` | 실제 브라우저(Playwright Chromium)로 화면 동작 점검 |

`test:smoke`는 Playwright가 필요합니다.

```bash
npm install --no-save playwright@1
npx playwright install chromium
npm run test:smoke
```

## 자동화 (GitHub Actions)

- `auto-update-hoebo.yml`: 매일 09:15(KST)에 새 호를 확인하고, 있으면 수집 → 화면 점검 → `master`에 커밋합니다. 점검이 실패하면 커밋하지 않습니다.
- `smoke-test.yml`: PR과 `master` 푸시마다 화면 점검을 실행합니다.

## 데이터 구조

```
data/
  index.json                 # 호수 목록(호 번호, 날짜, 표지, PDF, 파일 경로)
  issues/<범위>/<호>.json     # 호별 기사 전체(본문 포함)
  categories/index.json      # 코너 목록
  categories/items/*.json    # 코너별 기사 목록
  search-index.json          # 전체 호수 검색 색인(제목·필자·코너)
```

기사 항목 예시(`data/issues/311-320/312.json`의 `articles[]`):

```json
{
  "id": "w356-b10850-m5791",
  "order": 1,
  "category": "도전님 훈시",
  "title": "우리의 진리를 바르게 인식하고 실천해 나가야 한다",
  "author": "",
  "dateNote": "1992. 2. 8(음 1. 5)",
  "summary": "...",
  "bodyText": "...",
  "bodyHtml": "...",
  "imageUrls": [],
  "sourceUrl": "https://webzine.daesoon.org/board/readcnt.asp?..."
}
```

`dateNote`는 필자 자리에 날짜만 있는 기사(예: 도전님 훈시의 훈시 일자)에만 있습니다.
