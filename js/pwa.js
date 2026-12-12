// [KO] 설치형 웹앱(PWA) 지원: 서비스 워커 등록과 "앱 설치" 버튼을 담당합니다.
//      - Chrome/Edge/안드로이드: 브라우저가 설치를 허용하면 버튼을 보여주고, 누르면 설치 창을 띄웁니다.
//      - iPhone/iPad Safari: 설치 창 API가 없어서 "공유 → 홈 화면에 추가" 안내를 보여줍니다.
//      - 이미 설치된 앱으로 열었으면 버튼을 숨깁니다.
// [EN] PWA support: registers the service worker and drives the "install app" button
//      (native prompt where available, Add-to-Home-Screen hint on iOS, hidden when already installed).
const installBtn = document.querySelector("#installAppBtn");
const installHint = document.querySelector("#installHint");
let deferredPrompt = null;

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIos() {
  const ua = window.navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && window.navigator.maxTouchPoints > 1);
}

function hideInstallUi() {
  if (installBtn) installBtn.hidden = true;
  if (installHint) installHint.hidden = true;
}

function showHint(text) {
  if (!installHint) return;
  installHint.textContent = text;
  installHint.hidden = false;
  installBtn?.setAttribute("aria-expanded", "true");
}

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

if (installBtn && !isStandalone()) {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installBtn.hidden = false;
  });

  if (isIos()) {
    installBtn.hidden = false;
    installBtn.setAttribute("aria-expanded", "false");
  }

  installBtn.addEventListener("click", async () => {
    if (deferredPrompt) {
      const prompt = deferredPrompt;
      deferredPrompt = null;
      prompt.prompt();
      const { outcome } = await prompt.userChoice.catch(() => ({ outcome: "dismissed" }));
      if (outcome === "accepted") hideInstallUi();
      return;
    }
    if (installHint && !installHint.hidden) {
      installHint.hidden = true;
      installBtn.setAttribute("aria-expanded", "false");
      return;
    }
    showHint(isIos()
      ? "Safari 아래쪽(아이패드는 위쪽)의 공유 버튼을 누른 뒤 \"홈 화면에 추가\"를 고르면 앱처럼 설치됩니다."
      : "브라우저 메뉴에서 \"앱 설치\" 또는 \"홈 화면에 추가\"를 고르면 앱처럼 설치됩니다.");
  });

  window.addEventListener("appinstalled", hideInstallUi);
}
