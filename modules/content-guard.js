/*!
 * 책을 나누다 — content-guard.js  (v2.2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * 웹 수준 콘텐츠 보호 (모바일 브라우저에서 가능한 범위까지)
 *   · 우클릭(contextmenu)·복사·잘라내기·드래그·선택 차단 (입력칸은 예외)
 *   · Ctrl/Cmd + S·P·U·C·Shift+I/J/C · F12 · PrintScreen 가로채기 + 토스트 안내
 *   · blur / visibilitychange 즉시 가림막(privacy veil) — focus 복귀 시 해제
 *   · @media print 인쇄 차단은 app.css 담당
 * 한계: OS 하드웨어 스크린샷 자체는 네이티브 앱(FLAG_SECURE 등)만 막을 수 있다.
 *
 *   HaebomGuard.toast(text) · .veil(on) · .isVeiled() · .debug()
 */
(function (root) {
  "use strict";
  var toastEl = null, veilEl = null, toastTm = null, veiled = false, armed = false;

  function t(key, fallback) {
    try {
      if (root.HaebomI18n && root.HaebomI18n.t) {
        var v = root.HaebomI18n.t(key, null, undefined);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fallback;
  }
  function msg(key, fallback) { return t(key, fallback); }

  function ensure() {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "guard-toast";
      toastEl.id = "guard-toast";
      toastEl.setAttribute("data-testid", "guard-toast");
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    if (!veilEl) {
      veilEl = document.createElement("div");
      veilEl.className = "guard-veil";
      veilEl.id = "guard-veil";
      veilEl.setAttribute("data-testid", "guard-veil");
      veilEl.setAttribute("aria-hidden", "true");
      document.body.appendChild(veilEl);
    }
    veilEl.textContent = msg("reader.veil", "열람 화면으로 돌아오면 이어서 볼 수 있습니다.");
  }

  function toast(text) {
    ensure();
    toastEl.textContent = text || msg("protect.toast", "콘텐츠 보호를 위해 복사·저장이 제한됩니다.");
    toastEl.classList.add("is-on");
    clearTimeout(toastTm);
    toastTm = setTimeout(function () { toastEl.classList.remove("is-on"); }, 1900);
  }

  function veil(on) {
    ensure();
    veiled = !!on;
    try { document.body.classList.toggle("guard-veiled", veiled); } catch (e) {}
    if (veilEl) veilEl.setAttribute("aria-hidden", veiled ? "false" : "true");
  }

  function isEditable(target) {
    if (!target || !target.tagName) return false;
    var tag = target.tagName.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
  }

  function block(e, why) {
    try { e.preventDefault(); e.stopPropagation(); } catch (err) {}
    toast(why || msg("protect.toast", "콘텐츠 보호를 위해 복사·저장이 제한됩니다."));
    return false;
  }

  function install() {
    ensure();

    document.addEventListener("contextmenu", function (e) {
      if (isEditable(e.target)) return;
      block(e);
    }, true);

    document.addEventListener("selectstart", function (e) { if (!isEditable(e.target)) block(e); }, true);
    document.addEventListener("dragstart", function (e) { block(e); }, true);

    document.addEventListener("copy", function (e) {
      if (isEditable(e.target)) return;
      block(e);
    }, true);
    document.addEventListener("cut", function (e) {
      if (isEditable(e.target)) return;
      block(e);
    }, true);

    document.addEventListener("keydown", function (e) {
      var key = e.key || "";
      var k = key.toLowerCase();
      var mod = e.ctrlKey || e.metaKey;
      // 인쇄 / 저장 / 소스보기 / 복사
      if (mod && !e.altKey && (k === "s" || k === "p" || k === "u")) return block(e);
      if (mod && !e.altKey && (k === "c" || k === "x" || k === "a") && !isEditable(e.target)) return block(e);
      if (mod && e.shiftKey && (k === "i" || k === "j" || k === "c")) return block(e);
      if (k === "f12") return block(e);
      if (key === "PrintScreen" || e.code === "PrintScreen") {
        // OS 캡처 자체는 막을 수 없지만, 같은 순간 클립보드에 담기는 것을 최대한 비운다.
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(""); } catch (err) {}
        toast(msg("protect.toast", "콘텐츠 보호를 위해 복사·저장이 제한됩니다."));
        return false;
      }
    }, true);

    // 포커스 이탈 / 백그라운드 전환 즉시 가림막
    root.addEventListener("blur", function () { armed = true; veil(true); });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") { armed = true; veil(true); }
      else { veil(false); }
    });
    root.addEventListener("focus", function () { veil(false); });
    // 최초 상호작용 후부터 blur 가림막 본격 동작(로드 직후 오작동 방지)
    ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
      document.addEventListener(ev, function () { armed = true; }, { once: true, passive: true });
    });

    document.addEventListener("beforeprint", function () { veil(true); });
    root.addEventListener("afterprint", function () { veil(false); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();

  root.HaebomGuard = {
    version: "2.2.0",
    toast: toast,
    veil: veil,
    isVeiled: function () { return veiled; },
    debug: function () { return { veiled: veiled, armed: armed }; }
  };
})(typeof window !== "undefined" ? window : globalThis);
