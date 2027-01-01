/*!
 * 책을 나누다 · 모두의 도서관 — modules/hb3-auth.js  (v3.0 Phase 2 · 2027-01-01)
 * ─────────────────────────────────────────────────────────────
 * 클래식 서재 스타일 계정 화면 (#/account)
 *   · 회원가입(선택) — 아이디·비밀번호·선택 이메일 · URL ?qr= 자동 감지 → 1회용 복구코드 XXXXX-XXXXX 1회 표시
 *   · 로그인 — 성공 시 POST /me/library/merge 로 비로그인 hb23.bookmarks.v1 책갈피·이어읽기 무손실 병합
 *   · 비밀번호 찾기 — ① 복구코드 재설정(즉시) ② 이메일 재설정(provider:none 이면 정직 안내) + ?hb3_reset=<token> 화면
 *   · 회원 탈퇴 — 비밀번호 재확인 후 DELETE /auth/account
 *   · 로그인 후 프로필(권한·가입 경로·내 소속·통계)
 * 규칙: 회원가입은 선택형 부가기능 — 비로그인 열람·오디오북·로컬 책갈피는 그대로 동작한다.
 */
(function () {
  "use strict";
  var V3 = window.HaebomV3, U = V3.ui, esc = U.esc;

  var A = { tab: "login", recoverMode: "code", busy: false, error: null, notice: null, me: null, meErr: null, withdrawMsg: null, resetDone: null,
            prefillUsername: "", focusPassword: false, remember: true, welcome: null };

  function qrInfo(qr) {
    if (!qr) return "";
    return '<div class="hb3-qrbadge" data-testid="qr-badge"><span class="hb3-qrbadge__ico" aria-hidden="true">▣</span>' +
      '<span class="hb3-qrbadge__txt"><b>도서관 QR 감지</b> · <code data-testid="qr-badge-code">' + esc(qr) + '</code>' +
      '<span class="hb3-qrbadge__sub">가입하면 이 QR이 <b>대구 달빛 작은도서관 (가상 예시 · LIB-DG-001)</b>과 자동 연결됩니다.</span></span></div>';
  }

  function alertEl(kind, text, testid) {
    if (!text) return "";
    return '<p class="hb3-alert hb3-alert--' + (kind === "ok" ? "ok" : kind === "info" ? "info" : "err") + '" role="' + (kind === "err" ? "alert" : "status") + '" data-testid="' + esc(testid || "auth-msg") + '">' + esc(text) + '</p>';
  }

  function pageShell(inner) {
    return '<section class="hb3-page hb3-account" data-testid="account-page">' +
      '<div class="wrap">' +
        '<header class="hb3-pagehead">' +
          '<p class="hb3-pagehead__eyebrow">CLASSIC LIBRARY · MY SHELF</p>' +
          '<h1 class="hb3-pagehead__title">내 서재 · 계정</h1>' +
          '<p class="hb3-pagehead__sub">회원가입은 <b>선택</b>입니다 — 로그인 없이도 56권 무료 열람 · 오디오북 · 책갈피가 그대로 동작하고, 로그인하면 내 서재가 서버에 안전하게 보관됩니다. <b>결제 0원</b>.</p>' +
        '</header>' +
        '<div class="hb3-authgrid">' +
          '<aside class="hb3-authside" aria-label="안내">' +
            '<div class="hb3-card hb3-card--pad hb3-authside__card">' +
              '<h2 class="hb3-h2">서재를 여는 세 가지 약속</h2>' +
              '<ul class="hb3-ticks">' +
                '<li><b>이름·전화번호 수집 0</b> — 아이디와 비밀번호만으로 가입합니다.</li>' +
                '<li><b>관리자 없는 셀프 재설정</b> — 가입 때 받은 1회용 복구코드 XXXXX-XXXXX 로 스스로 비밀번호를 다시 정합니다.</li>' +
                '<li><b>내 서재 통합</b> — 즐겨찾기·책갈피·이어읽기를 한곳에서 보고 1탭으로 정리합니다.</li>' +
              '</ul>' +
              '<p class="hb3-small hb3-muted">도서관 QR로 시작하면 가입 경로가 <b>대구 달빛 작은도서관 (가상 예시 · LIB-DG-001)</b>과 연결됩니다. 이 도서관은 시연용 가상 예시이며 실제 제휴 도서관이 아닙니다.</p>' +
              '<div class="hb3-authside__links">' +
                '<a class="hb3-linkbtn" href="#/my-library" data-testid="side-mylib">📚 내 서재</a>' +
                '<a class="hb3-linkbtn" href="#/lib/dg-dalbit">🏛️ 작은도서관 (예시)</a>' +
              '</div>' +
            '</div>' +
          '</aside>' +
          '<div class="hb3-authmain">' + inner + '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function tabsHtml(active) {
    function tab(id, label, testid) {
      return '<button type="button" class="hb3-tab' + (active === id ? ' is-on' : '') + '" role="tab" aria-selected="' + (active === id) + '" data-auth-tab="' + id + '" data-testid="' + testid + '">' + esc(label) + '</button>';
    }
    return '<div class="hb3-tabs" role="tablist">' + tab("login", "로그인", "auth-tab-login") + tab("register", "회원가입", "auth-tab-register") + tab("recover", "비밀번호 찾기", "auth-tab-recover") + '</div>';
  }

  function loginPanel() {
    var pre = A.prefillUsername || "";
    return '<div class="hb3-panel" data-testid="login-panel">' +
      '<h2 class="hb3-h2">다시 서재로 오신 것을 환영합니다</h2>' +
      '<p class="hb3-small hb3-muted">아이디(또는 이메일)와 비밀번호를 입력하면, 이 기기의 책갈피·이어읽기가 <b>내 서재</b>로 자동 병합됩니다.</p>' +
      alertEl("ok", A.withdrawMsg, "withdraw-done") +
      '<form class="hb3-form" id="hb3-login-form" data-testid="login-form" autocomplete="on" novalidate>' +
        '<label class="hb3-field"><span class="hb3-field__label">아이디 또는 이메일</span>' +
          '<input class="hb3-input" id="login-username" data-testid="login-username" name="username" type="text" inputmode="text" autocomplete="username" placeholder="독서왕303 또는 fan@example.com" maxlength="120" value="' + esc(pre) + '" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">비밀번호</span>' +
          '<input class="hb3-input" id="login-password" data-testid="login-password" name="password" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)" maxlength="128" required></label>' +
        '<label class="hb3-check hb3-check--remember" for="login-remember"><input type="checkbox" id="login-remember" data-testid="login-remember"' + (A.remember ? ' checked' : '') + '>' +
          '<span><b>자동 로그인 유지</b> <span class="hb3-small hb3-muted">— 이 브라우저에 로그인 상태를 안전하게 보관합니다. 공용 기기에서는 꺼 주세요. (비밀번호는 저장하지 않아요)</span></span></label>' +
        '<div class="hb3-form__error" data-login-error-slot aria-live="assertive"></div>' +
        '<div class="hb3-form__actions">' +
          '<button type="submit" class="btn btn--gold btn--xl hb3-submit" data-testid="login-submit">로그인</button>' +
          '<button type="button" class="hb3-linkbtn" data-auth-goto="recover" data-testid="login-forgot">비밀번호를 잊으셨나요?</button>' +
        '</div>' +
      '</form>' +
      '<p class="hb3-small hb3-muted hb3-divider">계정이 없으신가요? <button type="button" class="hb3-linkbtn hb3-linkbtn--inline" data-auth-goto="register" data-testid="login-goto-register">회원가입 (선택 · 0원)</button></p>' +
    '</div>';
  }

  function registerPanel() {
    var qr = V3.pendingQr();
    return '<div class="hb3-panel" data-testid="register-panel">' +
      '<h2 class="hb3-h2">새 서재 만들기 <span class="hb3-chip">선택 · 결제 0원</span></h2>' +
      '<p class="hb3-small hb3-muted" data-testid="register-lead">아이디·비밀번호만으로 10초 가입 · 이메일 선택 · 실명/전화 수집 0</p>' +
      '<p class="hb3-small hb3-muted">아이디는 <b>한글·영문·숫자·_ . - 2~30자</b>, 비밀번호는 <b>6자 이상</b>이면 됩니다. (영문·숫자 조합 강제 없음)</p>' +
      qrInfo(qr) +
      '<form class="hb3-form" id="hb3-register-form" data-testid="register-form" autocomplete="off" novalidate>' +
        '<label class="hb3-field"><span class="hb3-field__label">아이디 <em>(필수 · 실명 아님 · 한글 OK)</em></span>' +
          '<input class="hb3-input" id="reg-username" data-testid="reg-username" name="username" type="text" autocomplete="username" placeholder="예: 독서왕303 또는 captain_fan" maxlength="30" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">비밀번호 <em>(6자 이상 · 아무 글자나 가능)</em></span>' +
          '<input class="hb3-input" id="reg-password" data-testid="reg-password" name="password" type="password" autocomplete="new-password" placeholder="예: 482915 또는 smith2027" maxlength="128" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">비밀번호 확인</span>' +
          '<input class="hb3-input" id="reg-password2" data-testid="reg-password2" name="password2" type="password" autocomplete="new-password" placeholder="한 번 더 입력" maxlength="128" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">이메일 <em>(선택 · 비밀번호 재설정 안내용)</em></span>' +
          '<input class="hb3-input" id="reg-email" data-testid="reg-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="fan@example.com (비워도 됩니다)" maxlength="200"></label>' +
        (qr ? '<p class="hb3-small hb3-muted">QR 코드: <code data-testid="reg-qr-code">' + esc(qr) + '</code> — 가입과 함께 자동 연결됩니다.</p>' : '') +
        '<div class="hb3-form__error" data-reg-error-slot aria-live="assertive"></div>' +
        '<div class="hb3-form__actions">' +
          '<button type="submit" class="btn btn--gold btn--xl hb3-submit" data-testid="reg-submit">회원가입</button>' +
        '</div>' +
      '</form>' +
      '<p class="hb3-small hb3-muted hb3-divider">이미 계정이 있으신가요? <button type="button" class="hb3-linkbtn hb3-linkbtn--inline" data-auth-goto="login" data-testid="register-goto-login">로그인</button></p>' +
    '</div>';
  }

  function recoverPanel() {
    var m = A.recoverMode;
    function sub(id, label, testid) {
      return '<button type="button" class="hb3-subtab' + (m === id ? ' is-on' : '') + '" data-recover-mode="' + id + '" data-testid="' + testid + '" aria-pressed="' + (m === id) + '">' + esc(label) + '</button>';
    }
    var codeForm =
      '<form class="hb3-form" id="hb3-recover-form" data-testid="recover-code-form" autocomplete="off" novalidate>' +
        '<p class="hb3-small hb3-muted">가입 때 받은 1회용 복구코드(XXXXX-XXXXX)로 <b>관리자 개입 없이</b> 바로 비밀번호를 다시 정합니다. 성공하면 새 복구코드가 1회 다시 발급됩니다.</p>' +
        '<label class="hb3-field"><span class="hb3-field__label">아이디 또는 이메일</span>' +
          '<input class="hb3-input" id="rc-username" data-testid="rc-username" type="text" autocomplete="username" placeholder="captain_fan" maxlength="120" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">1회용 복구코드</span>' +
          '<input class="hb3-input hb3-input--code" id="rc-code" data-testid="rc-code" type="text" autocomplete="off" autocapitalize="characters" placeholder="XXXXX-XXXXX" maxlength="20" required></label>' +
        '<label class="hb3-field"><span class="hb3-field__label">새 비밀번호 <em>(6자 이상)</em></span>' +
          '<input class="hb3-input" id="rc-newpw" data-testid="rc-newpw" type="password" autocomplete="new-password" placeholder="새 비밀번호" maxlength="128" required></label>' +
        '<div class="hb3-form__error" data-recover-error-slot aria-live="assertive"></div>' +
        '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--xl hb3-submit" data-testid="rc-submit">복구코드로 비밀번호 재설정</button></div>' +
      '</form>';
    var emailForm =
      '<form class="hb3-form" id="hb3-email-reset-form" data-testid="recover-email-form" autocomplete="off" novalidate>' +
        '<p class="hb3-small hb3-muted">가입할 때 적어 둔 이메일(또는 아이디)로 재설정 링크를 받는 방법입니다. 메일 발송이 아직 준비되지 않은 경우에는 <b>복구코드</b>로 바로 재설정할 수 있다고 정직하게 알려 드립니다.</p>' +
        '<label class="hb3-field"><span class="hb3-field__label">이메일 또는 아이디</span>' +
          '<input class="hb3-input" id="re-email" data-testid="re-email" type="text" autocomplete="email" placeholder="fan@example.com 또는 captain_fan" maxlength="200" required></label>' +
        '<div class="hb3-form__error" data-recover-error-slot aria-live="assertive"></div>' +
        '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--xl hb3-submit" data-testid="re-submit">이메일로 재설정 요청</button></div>' +
      '</form>';
    return '<div class="hb3-panel" data-testid="recover-panel">' +
      '<h2 class="hb3-h2">비밀번호 찾기 <span class="hb3-chip">관리자 개입 0</span></h2>' +
      '<div class="hb3-subtabs">' + sub("code", "① 복구코드로 재설정", "recover-mode-code") + sub("email", "② 이메일로 재설정", "recover-mode-email") + '</div>' +
      (m === "code" ? codeForm : emailForm) +
      alertEl("info", A.notice, "recover-notice") +
      (m === "email" ? '<p class="hb3-small hb3-muted" data-testid="email-provider-note">현재 이메일 발송 제공자: <b>미설정(provider: none)</b> — 이 경우 복구코드 재설정을 기본 동선으로 안내합니다.</p>' : '') +
      '<p class="hb3-small hb3-muted hb3-divider"><button type="button" class="hb3-linkbtn hb3-linkbtn--inline" data-auth-goto="login" data-testid="recover-goto-login">← 로그인으로</button></p>' +
    '</div>';
  }

  function recoveryScreenHtml(code, notice, opts) {
    opts = opts || {};
    var isReset = opts.variant === "reset";
    var title = opts.title || (isReset ? "비밀번호를 재설정했어요" : "환영합니다! 회원가입이 완료됐어요.");
    var eyebrow = opts.eyebrow || (isReset ? "PASSWORD RESET · NEW RECOVERY CODE" : "WELCOME · MY SHELF IS READY");
    var enterLabel = opts.enterLabel || "내 서재로 바로 들어가기";
    var lead = opts.lead || (isReset ? "새 비밀번호로 바로 로그인되었어요. 내 서재가 그대로 기다리고 있습니다." : "아이디·비밀번호만으로 10초 가입 완료 · 이메일 선택 · 실명/전화 수집 0");
    var codeNotice = notice || "비밀번호를 잊으셨을 때 쓸 수 있는 비상 복구코드예요 (나중에 필요하면 메모해 두세요 · 지금 한 번만 표시)";
    return '<div class="hb3-card hb3-card--pad hb3-recovery" data-testid="recovery-screen" data-recovery-variant="' + (isReset ? "reset" : "signup") + '">' +
      '<p class="hb3-recovery__eyebrow">' + esc(eyebrow) + '</p>' +
      '<h2 class="hb3-h2" data-testid="recovery-title">' + esc(title) + '</h2>' +
      '<p class="hb3-recovery__lead" data-testid="recovery-lead">' + esc(lead) + '</p>' +
      '<div class="hb3-recovery__actions hb3-recovery__actions--primary">' +
        '<button type="button" class="btn btn--gold btn--xl" data-recovery-enter data-testid="recovery-enter">' + esc(enterLabel) + '</button>' +
      '</div>' +
      '<div class="hb3-recovery__codecard" data-testid="recovery-code-card">' +
        '<p class="hb3-recovery__codecard-title">비상 복구코드 <span class="hb3-recovery__codecard-tag">1회용</span></p>' +
        '<div class="hb3-recovery__code" data-testid="recovery-code" aria-label="1회용 복구코드">' + esc(code) + '</div>' +
        '<div class="hb3-recovery__tools">' +
          '<button type="button" class="btn btn--ghost" data-recovery-copy data-testid="recovery-copy">📋 복구코드 복사</button>' +
          '<span class="hb3-small hb3-muted" data-recovery-copy-state data-testid="recovery-copy-state"></span>' +
        '</div>' +
        '<p class="hb3-recovery__notice" data-testid="recovery-notice">' + esc(codeNotice) + '</p>' +
      '</div>' +
    '</div>';
  }

  function resetScreen() {
    return '<section class="hb3-page hb3-account" data-testid="reset-page">' +
      '<div class="wrap">' +
        '<header class="hb3-pagehead"><p class="hb3-pagehead__eyebrow">RESET PASSWORD</p><h1 class="hb3-pagehead__title">비밀번호 재설정</h1>' +
        '<p class="hb3-pagehead__sub">이메일로 받은 재설정 링크(20분 · 1회용)로 새 비밀번호를 정합니다.</p></header>' +
        '<div class="hb3-authgrid"><div class="hb3-authmain"><div class="hb3-card hb3-card--pad">' +
          (A.resetDone ? '<div data-testid="reset-done">' + alertEl("ok", A.resetDone, "reset-done-msg") + '<p><a class="btn btn--gold" href="#/account" data-reset-goto-login data-testid="reset-goto-login">로그인하러 가기 →</a></p></div>' :
            '<form class="hb3-form" id="hb3-reset-form" data-testid="reset-form" novalidate>' +
            '<label class="hb3-field"><span class="hb3-field__label">새 비밀번호 <em>(6자 이상)</em></span><input class="hb3-input" id="reset-pw" data-testid="reset-pw" type="password" autocomplete="new-password" maxlength="128" required></label>' +
            '<label class="hb3-field"><span class="hb3-field__label">새 비밀번호 확인</span><input class="hb3-input" id="reset-pw2" data-testid="reset-pw2" type="password" autocomplete="new-password" maxlength="128" required></label>' +
            '<div class="hb3-form__error" data-reset-error-slot aria-live="assertive"></div>' +
            '<div class="hb3-form__actions"><button type="submit" class="btn btn--gold btn--xl" data-testid="reset-submit">비밀번호 재설정</button></div>' +
          '</form>') +
        '</div></div></div>' +
      '</div></section>';
  }

  function roleLabel(role) {
    if (role === "SUPER_ADMIN") return "총괄 관리자 (SUPER_ADMIN)";
    if (role === "LIBRARY_ADMIN") return "도서관 관리자 (LIBRARY_ADMIN)";
    return "일반 회원 (MEMBER)";
  }

  function profilePanel() {
    var u = V3.user() || {};
    var me = A.me;
    var stats = (me && me.stats) || { books: 0, favorites: 0, bookmarks: 0 };
    var memberships = (me && me.memberships) || [];
    var origin = (me && me.origin) || { type: u.origin_type, library_id: u.origin_library_id };
    var memHtml = memberships.length ? memberships.map(function (m) {
      return '<li class="hb3-mem"><b>' + esc(m.libraryName || m.libraryId) + '</b> <span class="hb3-chip">' + esc(m.libraryId) + '</span>' +
        '<span class="hb3-mem__meta">QR ' + esc(m.qrId || "-") + ' · ' + (m.source === "signup_qr" ? "가입 때 QR 연결" : "기존 회원 QR 연결") + ' · ' + esc(m.status || "active") + '</span></li>';
    }).join("") : '<li class="hb3-muted hb3-small">아직 연결된 작은도서관이 없습니다 — 아래 QR 연결 또는 <a href="#/my-library">내 서재 › 내 소속/QR 연결</a>에서 연결할 수 있어요.</li>';
    return '<div class="hb3-panel" data-testid="account-profile">' +
      '<div class="hb3-profilehead">' +
        '<span class="hb3-avatar" aria-hidden="true">👤</span>' +
        '<div><h2 class="hb3-h2" data-testid="profile-username">@' + esc(u.username || "") + '</h2>' +
          '<p class="hb3-small hb3-muted"><span class="hb3-chip hb3-chip--gold" data-testid="profile-role">' + esc(roleLabel(u.role)) + '</span> · ' + esc((me && me.user && me.user.email) || "이메일 미등록") + '</p></div>' +
      '</div>' +
      '<dl class="hb3-kv">' +
        '<dt>가입 경로</dt><dd data-testid="profile-origin">' + (origin.type === "library_qr" ? "도서관 QR 가입 (library_qr)" : "직접 가입 (direct)") + (origin.library_id ? " · 귀속 " + esc(origin.library_id) : "") + '</dd>' +
        '<dt>내 서재</dt><dd data-testid="profile-stats">책 ' + (stats.books || 0) + '권 · 즐겨찾기 ' + (stats.favorites || 0) + ' · 책갈피 ' + (stats.bookmarks || 0) + '</dd>' +
        '<dt>내 소속</dt><dd><ul class="hb3-memlist" data-testid="profile-memberships">' + memHtml + '</ul></dd>' +
        '<dt>복구코드</dt><dd>' + ((me && me.recovery_code_set === false) ? "미설정" : "설정됨 (1회용 · 재설정 때 재발급)") + '</dd>' +
      '</dl>' +
      alertEl("ok", A.withdrawMsg, "account-notice") +
      alertEl("err", A.error, "account-error") +
      '<div class="hb3-form__actions hb3-form__actions--wrap">' +
        '<a class="btn btn--gold" href="#/my-library" data-testid="profile-goto-mylib">📚 내 서재로</a>' +
        '<a class="btn btn--ghost" href="#/lib/dg-dalbit" data-testid="profile-goto-lib">🏛️ 작은도서관 (예시)</a>' +
        (V3.isAdmin() ? '<a class="btn btn--ghost" href="#/lib/dg-dalbit/admin" data-testid="profile-goto-admin">🛠️ 관리자 CMS</a>' : '') +
        '<button type="button" class="btn btn--ghost" data-logout data-testid="logout-btn">로그아웃</button>' +
      '</div>' +
      '<details class="hb3-danger" data-testid="withdraw-box">' +
        '<summary>회원 탈퇴</summary>' +
        '<p class="hb3-small hb3-muted">현재 비밀번호를 다시 확인합니다. 탈퇴하면 아이디·이메일·복구코드·내 서재가 삭제·비식별화되고, 도서지원 원장의 익명 집계만 유지됩니다.</p>' +
        '<div class="hb3-inline">' +
          '<input class="hb3-input" id="withdraw-pw" data-testid="withdraw-pw" type="password" autocomplete="current-password" placeholder="현재 비밀번호" maxlength="128">' +
          '<button type="button" class="hb3-btn-danger" data-withdraw data-testid="withdraw-btn">회원 탈퇴</button>' +
        '</div>' +
      '</details>' +
    '</div>';
  }

  function renderAccount(opts) {
    opts = opts || {};
    if (A.busy && opts.keepBusy) return;
    var inner;
    if (V3.isLoggedIn() && !A.forceForm) {
      inner = profilePanel();
    } else {
      inner = '<div class="hb3-card hb3-card--pad hb3-authcard">' + tabsHtml(A.tab) +
        (A.tab === "login" ? loginPanel() : A.tab === "register" ? registerPanel() : recoverPanel()) + '</div>';
    }
    U.setView(pageShell(inner));
    document.title = "내 서재 · 계정 · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
    bind();
    // v3.0.3: 환영 안내 → [로그인하러 가기] 로 넘어온 경우 — 아이디 자동 프리필 + 비밀번호 칸 포커스
    if (A.tab === "login" && A.focusPassword) {
      var uEl = document.getElementById("login-username");
      var pwEl = document.getElementById("login-password");
      if (uEl && A.prefillUsername) uEl.value = A.prefillUsername;
      if (pwEl) { try { pwEl.focus({ preventScroll: true }); } catch (e) { try { pwEl.focus(); } catch (e2) {} } }
      var fEl = document.getElementById("hb3-login-form");
      try { if (fEl && fEl.scrollIntoView) fEl.scrollIntoView({ block: "center" }); } catch (e3) {}
      A.focusPassword = false;
    }
    if (V3.isLoggedIn()) loadMe();
  }

  function loadMe() {
    var tok = V3.token();
    if (!tok) return;
    V3.me().then(function (res) {
      if (V3.token() !== tok) return; // 그 사이 로그아웃·탈퇴됐으면 무시
      if (res && res.ok) { A.me = res; A.meErr = null; if (document.querySelector('[data-testid=account-profile]')) renderAccount(); }
      else if (res && res._status === 401) { A.me = null; renderAccount(); }
      else A.meErr = (res && res.message) || "내 정보를 불러오지 못했습니다.";
    });
  }

  function renderReset() {
    U.setView(resetScreen());
    document.title = "비밀번호 재설정 · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
    bindReset();
  }

  function setBusy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.__label = btn.textContent; btn.disabled = true; btn.textContent = label || "처리 중…"; }
    else { btn.disabled = false; if (btn.__label) btn.textContent = btn.__label; }
  }
  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }

  // ── v3.0.3: 폼 오류를 '버튼 바로 위'에 붉고 선명하게 — 입력값은 그대로 보존한다 ──
  function clearInvalid(rootEl) {
    U.qsa(".hb3-input.is-invalid", rootEl || document).forEach(function (el) { el.classList.remove("is-invalid"); try { el.removeAttribute("aria-invalid"); } catch (e) {} });
  }
  function showFormError(form, slotSel, text, fieldSel, testid) {
    A.error = text;
    if (form) clearInvalid(form);
    var slot = form ? form.querySelector(slotSel) : null;
    if (slot) slot.innerHTML = alertEl("err", text, testid || "form-error");
    var box = slot ? slot.firstElementChild : null;
    var f = fieldSel ? document.querySelector(fieldSel) : null;
    if (f) {
      f.classList.add("is-invalid");
      try { f.setAttribute("aria-invalid", "true"); } catch (e) {}
    }
    try { if (box && box.scrollIntoView) box.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e2) {}
    if (f) { try { f.focus({ preventScroll: true }); } catch (e3) { try { f.focus(); } catch (e4) {} } }
  }
  function bindClearInvalid(form) {
    if (!form) return;
    U.qsa(".hb3-input", form).forEach(function (el) {
      el.addEventListener("input", function () {
        el.classList.remove("is-invalid");
        try { el.removeAttribute("aria-invalid"); } catch (e) {}
      });
    });
  }

  // ── v3.0.3: 회원가입 직후 따뜬한 클래식 서재 환영·이용·공익·광고·복구코드 안내 화면 ──
  function welcomeScreenHtml(w) {
    w = w || {};
    var name = w.username || "";
    var code = w.code || "";
    var notice = w.notice || "이 1회용 복구코드는 지금 한 번만 표시됩니다. 안전한 곳에 적어 두세요. 비밀번호를 잊으면 관리자 없이 이 코드로 스스로 재설정할 수 있고, 사용하면 새 코드가 재발급됩니다.";
    var guide = [
      ["📖", "읽기 전용 큰 글자", "눈이 편한 큰 글씨로 고전 56권을 페이지를 넘기며 무료로 읽어요."],
      ["🎧", "오디오북 듣기", "성우 목소리로 담은 오디오북 7종 140트랙도 그대로 들을 수 있어요."],
      ["🔖", "책갈피·즐겨찾기 내 서재 저장", "읽던 곳·담아 둔 책을 내 서재에 모아 두고 어디서든 이어서 봐요."],
      ["🏛️", "도서관 QR 연결", "작은도서관 안내판의 QR을 스캔하면 내 서재와 도서관이 이어집니다."]
    ].map(function (g) {
      return '<li class="hb3-guide__item" data-guide-item><span class="hb3-guide__ico" aria-hidden="true">' + g[0] + '</span>' +
        '<span class="hb3-guide__body"><b>' + esc(g[1]) + '</b><span>' + esc(g[2]) + '</span></span></li>';
    }).join("");
    return '<div class="hb3-card hb3-welcome" data-testid="welcome-screen">' +
      '<button type="button" class="hb3-welcome__x" data-welcome-login data-testid="welcome-close" aria-label="닫고 로그인으로 이동">✕</button>' +
      '<p class="hb3-welcome__eyebrow">WELCOME · MY SHELF IS READY</p>' +
      '<h2 class="hb3-welcome__title" data-testid="welcome-title">🎉 회원가입을 진심으로 축하드립니다!</h2>' +
      '<p class="hb3-welcome__lead" data-testid="welcome-lead"><b>' + esc(name) + '</b> 님, 모두의 도서관에 오신 걸 환영해요. 나만의 서재가 준비되었습니다.</p>' +
      '<section class="hb3-welcome__sec">' +
        '<h3 class="hb3-welcome__h" data-testid="welcome-guide-title">📖 이렇게 이용하시면 됩니다</h3>' +
        '<ul class="hb3-guide" data-testid="welcome-guide">' + guide + '</ul>' +
      '</section>' +
      '<div class="hb3-welcome__cols">' +
        '<section class="hb3-welcome__sec hb3-welcome__sec--box" data-testid="welcome-public-card">' +
          '<h3 class="hb3-welcome__h">🌱 함께 만들어 가는 공익의 가치</h3>' +
          '<p data-testid="welcome-public">플랫폼 수익의 일부를 <b>공익 적립금 · 도서지원</b>으로 투명하게 적립하고 공개해, 작은도서관과 독서 환경에 보탭니다. 모두를 위한 열린 서재는 <b>결제 0원</b>으로 열려 있어요.</p>' +
        '</section>' +
        '<section class="hb3-welcome__sec hb3-welcome__sec--box" data-testid="welcome-ads-card">' +
          '<h3 class="hb3-welcome__h">☕ 중간 광고 양해 인사</h3>' +
          '<p data-testid="welcome-ads">무료로 더 많은 고전과 오디오북을 계속 열어 두기 위해 가끔 노출되는 중간 광고를 너그럽게 봐 주시면 큰 힘이 됩니다!</p>' +
        '</section>' +
      '</div>' +
      '<section class="hb3-welcome__codecard" data-testid="welcome-code-card">' +
        '<h3 class="hb3-welcome__h">🔑 1회용 복구코드 보관 안내</h3>' +
        '<p class="hb3-small hb3-welcome__codetip">비밀번호를 잊으셨을 때 관리자 없이 스스로 다시 설정할 수 있는 소중한 코드예요. 지금 한 번만 표시되니 안전한 곳에 적어 두세요.</p>' +
        '<div class="hb3-welcome__code" data-testid="welcome-code" aria-label="1회용 복구코드">' + esc(code) + '</div>' +
        '<div class="hb3-welcome__tools">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-welcome-copy data-testid="welcome-copy">📋 복구코드 복사</button>' +
          '<span class="hb3-small hb3-welcome__copystate" data-welcome-copy-state data-testid="welcome-copy-state"></span>' +
        '</div>' +
        '<p class="hb3-small hb3-welcome__notice" data-testid="welcome-notice">' + esc(notice) + '</p>' +
      '</section>' +
      '<div class="hb3-welcome__actions">' +
        '<button type="button" class="btn btn--gold btn--xl hb3-welcome__go" data-welcome-login data-testid="welcome-login">🔑 로그인하러 가기</button>' +
        '<a class="btn btn--ghost" href="#/" data-testid="welcome-browse">📚 도서관 둘러보기</a>' +
      '</div>' +
      '<p class="hb3-small hb3-welcome__hint" data-testid="welcome-hint">‘로그인하러 가기’를 누르면 로그인 칸에 방금 만든 아이디 <b>' + esc(name) + '</b> 가 자동으로 채워지고 비밀번호 칸에 커서가 놓입니다.</p>' +
    '</div>';
  }

  function renderWelcome() {
    var w = A.welcome;
    if (!w) { renderAccount(); return; }
    var v = document.getElementById("view");
    if (!v) return;
    v.innerHTML = '<section class="hb3-page hb3-account hb3-welcomepage" data-testid="welcome-page"><div class="wrap">' + welcomeScreenHtml(w) + '</div></section>';
    try { window.scrollTo(0, 0); } catch (e) {}
    document.title = "회원가입 환영 · " + ((window.HaebomI18n && window.HaebomI18n.t("brand.name")) || "책을 나누다");
    bindWelcome(v, w);
  }

  function bindWelcome(box, w) {
    var copyBtn = box.querySelector("[data-welcome-copy]");
    var copyState = box.querySelector("[data-welcome-copy-state]");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      U.copyText(w.code || "").then(function (ok) {
        if (copyState) copyState.textContent = ok ? "✓ 복사되었습니다." : "복사가 막혀 있으면 코드를 직접 적어 주세요.";
        copyBtn.textContent = ok ? "✓ 복사됨" : "📋 다시 복사";
        U.toast(ok ? "복구코드를 복사했습니다." : "복사할 수 없습니다 — 코드를 직접 적어 주세요.");
      });
    });
    U.qsa("[data-welcome-login]", box).forEach(function (b) {
      b.addEventListener("click", goLoginFromWelcome);
    });
  }

  function goLoginFromWelcome() {
    var un = (A.welcome && A.welcome.username) || "";
    A.welcome = null;
    A.tab = "login"; A.forceForm = true; A.error = null; A.notice = null; A.withdrawMsg = null;
    A.prefillUsername = un; A.focusPassword = true;
    if (location.hash !== "#/account") { location.hash = "#/account"; return; }
    renderAccount();
  }

  // 가입 완료 · 비밀번호 재설정 완료 화면 — 체크 없이 큰 버튼 1탭 입장 + 복구코드는 아래 보조 카드
  function bindRecoveryScreen(box, code) {
    var copyBtn = box.querySelector("[data-recovery-copy]");
    var enterBtn = box.querySelector("[data-recovery-enter]");
    var copyState = box.querySelector("[data-recovery-copy-state]");
    if (copyBtn) copyBtn.addEventListener("click", function () {
      U.copyText(code).then(function (ok) {
        if (copyState) copyState.textContent = ok ? "복사되었습니다." : "복사가 막혀 있으면 코드를 직접 적어 주세요.";
        copyBtn.textContent = ok ? "✓ 복사됨" : "📋 다시 복사";
        U.toast(ok ? "복구코드를 복사했습니다." : "복사할 수 없습니다 — 코드를 직접 적어 주세요.");
      });
    });
    if (enterBtn) enterBtn.addEventListener("click", function () {
      A.tab = "login"; A.error = null; A.notice = null; A.forceForm = false; A.me = null;
      if (location.hash === "#/my-library") {
        try { window.dispatchEvent(new Event("hashchange")); } catch (e) { location.hash = "#/my-library"; }
      } else location.hash = "#/my-library";
    });
  }

  function renderRecovery(code, notice, opts) {
    var v = document.getElementById("view");
    var wrap = document.createElement("div");
    wrap.className = "wrap";
    wrap.innerHTML = '<div class="hb3-page hb3-recoverypage">' + recoveryScreenHtml(code, notice, opts) + '</div>';
    v.innerHTML = "";
    v.appendChild(wrap);
    try { window.scrollTo(0, 0); } catch (e) {}
    bindRecoveryScreen(wrap, code);
  }

  function showRecovery(code, opts) { renderRecovery(code, null, opts); }

  function bind() {
    U.qsa("[data-auth-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        A.tab = b.getAttribute("data-auth-tab"); A.error = null; A.notice = null; A.withdrawMsg = null; A.forceForm = true;
        if (A.tab !== "login") { A.prefillUsername = ""; A.focusPassword = false; }
        renderAccount();
      });
    });
    U.qsa("[data-auth-goto]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = b.getAttribute("data-auth-goto");
        A.tab = g; A.error = null; A.notice = null; A.withdrawMsg = null; A.forceForm = true;
        if (g !== "login") { A.prefillUsername = ""; A.focusPassword = false; }
        renderAccount();
      });
    });
    var lf = document.getElementById("hb3-login-form");
    if (lf) {
      bindClearInvalid(lf);
      lf.addEventListener("submit", function (e) {
        e.preventDefault();
        var u = ((document.getElementById("login-username") || {}).value || "").trim();
        var p = (document.getElementById("login-password") || {}).value || "";
        var remEl = document.getElementById("login-remember");
        var remember = remEl ? !!remEl.checked : true;
        A.remember = remember; A.withdrawMsg = null;
        if (!u) { showFormError(lf, "[data-login-error-slot]", "아이디(또는 이메일)를 입력해 주세요.", "#login-username", "login-error"); return; }
        if (!p) { showFormError(lf, "[data-login-error-slot]", "비밀번호를 입력해 주세요.", "#login-password", "login-error"); return; }
        var btn = lf.querySelector('[data-testid=login-submit]');
        if (btn && btn.disabled) return;
        setBusy(btn, true, "로그인 중…");
        V3.login(u, p, remember).then(function (res) {
          if (res && res.ok) {
            A.forceForm = false; A.me = null; A.error = null; A.prefillUsername = ""; A.focusPassword = false;
            var merged = res.merged !== false;
            U.toast(merged ? "로그인되었습니다 · 이 기기의 책갈피·이어읽기를 내 서재로 병합했어요." : "로그인되었습니다.");
            if (location.hash !== "#/my-library") location.hash = "#/my-library"; else renderAccount();
          } else {
            setBusy(btn, false);
            var msg = (res && res.message) || "로그인하지 못했습니다.";
            if (res && res._status === 429) msg = "시도가 많아 잠시 제한되었습니다. " + ((res.retry_after ? res.retry_after + "초 " : "") + "후 다시 시도해 주세요.");
            showFormError(lf, "[data-login-error-slot]", msg, "#login-password", "login-error");
          }
        }, function () {
          setBusy(btn, false);
          showFormError(lf, "[data-login-error-slot]", "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", "#login-password", "login-error");
        });
      });
    }
    var rf = document.getElementById("hb3-register-form");
    if (rf) {
      bindClearInvalid(rf);
      rf.addEventListener("submit", function (e) {
        e.preventDefault();
        var un = V3.rules.normalizeUsername((document.getElementById("reg-username") || {}).value || "");
        var pw = (document.getElementById("reg-password") || {}).value || "";
        var pw2 = (document.getElementById("reg-password2") || {}).value || "";
        var em = ((document.getElementById("reg-email") || {}).value || "").trim();
        var uErr = V3.rules.usernameError(un);
        if (uErr) { showFormError(rf, "[data-reg-error-slot]", uErr, "#reg-username", "register-error"); return; }
        var pErr = V3.rules.passwordError(pw, un);
        if (pErr) { showFormError(rf, "[data-reg-error-slot]", pErr, "#reg-password", "register-error"); return; }
        if (pw !== pw2) { showFormError(rf, "[data-reg-error-slot]", "비밀번호 확인이 일치하지 않아요. 위의 비밀번호와 똑같이 한 번 더 적어 주세요.", "#reg-password2", "register-error"); return; }
        if (em && !isEmail(em)) { showFormError(rf, "[data-reg-error-slot]", "이메일 형식을 확인해 주세요. (비워 두어도 됩니다)", "#reg-email", "register-error"); return; }
        var payload = { username: un, password: pw };
        if (em) payload.email = em;
        var qr = V3.pendingQr(); if (qr) payload.qr_code = qr;
        var btn = rf.querySelector('[data-testid=reg-submit]');
        if (btn && btn.disabled) return;
        setBusy(btn, true, "가입 중…");
        V3.register(payload).then(function (res) {
          if (res && res.ok) {
            V3.clearPendingQr();
            A.forceForm = false; A.me = null; A.error = null; A.prefillUsername = ""; A.focusPassword = false;
            A.welcome = { username: (res.user && res.user.username) || un, code: res.recovery_code || "", notice: res.recovery_code_notice || "" };
            renderWelcome();
          } else {
            setBusy(btn, false);
            var msg = (res && res.message) || "회원가입에 실패했습니다.";
            var field = "#reg-username";
            if (res && res.error === "weak_password") field = "#reg-password";
            else if (res && (res.error === "invalid_email" || res.error === "email_taken")) field = "#reg-email";
            else if (res && res.error === "invalid_qr_code") field = "#reg-username";
            showFormError(rf, "[data-reg-error-slot]", msg, field, "register-error");
          }
        }, function () {
          setBusy(btn, false);
          showFormError(rf, "[data-reg-error-slot]", "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", null, "register-error");
        });
      });
    }
    U.qsa("[data-recover-mode]").forEach(function (b) {
      b.addEventListener("click", function () { A.recoverMode = b.getAttribute("data-recover-mode"); A.error = null; A.notice = null; A.forceForm = true; renderAccount(); });
    });
    var rcf = document.getElementById("hb3-recover-form");
    if (rcf) {
      bindClearInvalid(rcf);
      rcf.addEventListener("submit", function (e) {
        e.preventDefault();
        var un = ((document.getElementById("rc-username") || {}).value || "").trim();
        var code = ((document.getElementById("rc-code") || {}).value || "").trim();
        var np = (document.getElementById("rc-newpw") || {}).value || "";
        A.notice = null;
        if (!un) { showFormError(rcf, "[data-recover-error-slot]", "아이디(또는 이메일)를 입력해 주세요.", "#rc-username", "recover-error"); return; }
        if (!code) { showFormError(rcf, "[data-recover-error-slot]", "1회용 복구코드를 입력해 주세요.", "#rc-code", "recover-error"); return; }
        var npErr = V3.rules.passwordError(np, un.indexOf("@") >= 0 ? "" : un);
        if (npErr) { showFormError(rcf, "[data-recover-error-slot]", npErr, "#rc-newpw", "recover-error"); return; }
        var btn = rcf.querySelector('[data-testid=rc-submit]');
        if (btn && btn.disabled) return;
        setBusy(btn, true, "재설정 중…");
        V3.recoverWithCode(un, code, np).then(function (res) {
          if (res && res.ok) {
            A.forceForm = false; A.me = null; A.error = null;
            U.toast("비밀번호를 재설정했습니다 · 새 1회용 복구코드가 발급되었습니다.");
            renderRecovery(res.new_recovery_code || "", res.recovery_code_notice || "새 1회용 복구코드가 발급되었습니다. 이전 복구코드와 이전 로그인 세션은 모두 사용할 수 없습니다.", { variant: "reset" });
          } else {
            setBusy(btn, false);
            var msg = (res && res.message) || "재설정에 실패했습니다.";
            if (res && res._status === 429) msg = "시도가 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.";
            showFormError(rcf, "[data-recover-error-slot]", msg, "#rc-code", "recover-error");
          }
        }, function () {
          setBusy(btn, false);
          showFormError(rcf, "[data-recover-error-slot]", "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", null, "recover-error");
        });
      });
    }
    var ref = document.getElementById("hb3-email-reset-form");
    if (ref) {
      bindClearInvalid(ref);
      ref.addEventListener("submit", function (e) {
        e.preventDefault();
        var val = ((document.getElementById("re-email") || {}).value || "").trim();
        A.notice = null;
        if (!val) { showFormError(ref, "[data-recover-error-slot]", "이메일 또는 아이디를 입력해 주세요.", "#re-email", "recover-error"); return; }
        var btn = ref.querySelector('[data-testid=re-submit]');
        if (btn && btn.disabled) return;
        setBusy(btn, true, "요청 중…");
        V3.requestEmailReset(isEmail(val) ? { email: val } : { username: val }).then(function (res) {
          if (res && res.ok) {
            if (res.sent === true) {
              A.notice = (res.message || "메일을 보냈습니다.") + " 메일함과 스팸함을 확인해 주세요. 메일이 오지 않으면 1회용 복구코드를 사용해 주세요.";
            } else if (res.code === "email_provider_not_configured") {
              A.notice = "현재 이메일 발송은 준비 중입니다. 가입 시 받은 1회용 복구코드를 사용해 주세요. (" + (res.message || "") + ")";
            } else {
              A.notice = (res.message || "이메일을 보내지 못했습니다.") + " 대신 가입 시 받은 1회용 복구코드로 재설정해 주세요.";
            }
            A.error = null; A.forceForm = true;
            A.recoverMode = (res.sent === true) ? "email" : "code";
            renderAccount();
            if (res.sent !== true) {
              var note = document.querySelector('[data-testid=recover-notice]');
              if (note && res.code === "email_provider_not_configured") {
                note.innerHTML = esc("현재 이메일 발송은 준비 중입니다. 가입 시 받은 1회용 복구코드를 사용해 주세요.") + '<br><span class="hb3-small">' + esc(res.message || "") + '</span>';
              }
            }
          } else {
            setBusy(btn, false);
            showFormError(ref, "[data-recover-error-slot]", (res && res.message) || "요청하지 못했습니다.", "#re-email", "recover-error");
          }
        }, function () {
          setBusy(btn, false);
          showFormError(ref, "[data-recover-error-slot]", "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", null, "recover-error");
        });
      });
    }
    var logoutBtn = document.querySelector("[data-logout]");
    if (logoutBtn) logoutBtn.addEventListener("click", function () {
      setBusy(logoutBtn, true, "로그아웃 중…");
      V3.logout().then(function () {
        A.me = null; A.forceForm = false; A.tab = "login"; A.error = null; A.notice = null;
        U.toast("로그아웃되었습니다. 이 기기의 책갈피·즐겨찾기는 그대로 남아 있어요.");
        renderAccount();
      });
    });
    var wBtn = document.querySelector("[data-withdraw]");
    if (wBtn) wBtn.addEventListener("click", function () {
      var pw = ((document.getElementById("withdraw-pw") || {}).value || "");
      A.error = null; A.withdrawMsg = null;
      if (!pw) { A.error = "현재 비밀번호를 입력해 주세요."; renderAccount(); return; }
      setBusy(wBtn, true, "탈퇴 처리 중…");
      V3.deleteAccount(pw).then(function (res) {
        if (res && res.ok) {
          var msg = res.message || "회원 탈퇴가 완료되었습니다.";
          A.me = null; A.forceForm = false; A.tab = "login"; A.withdrawMsg = msg; A.error = null;
          U.toast("회원 탈퇴가 완료되었습니다.");
          renderAccount();
        } else {
          A.error = (res && res.message) || "회원 탈퇴에 실패했습니다.";
          renderAccount();
        }
      });
    });
  }

  function showRecoveryWithNotice(code, notice, opts) { renderRecovery(code, notice, opts); }

  function bindReset() {
    var f = document.getElementById("hb3-reset-form");
    if (f) {
      bindClearInvalid(f);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var p1 = (document.getElementById("reset-pw") || {}).value || "";
        var p2 = (document.getElementById("reset-pw2") || {}).value || "";
        var pErr = V3.rules.passwordError(p1, null);
        if (pErr) { showFormError(f, "[data-reset-error-slot]", pErr, "#reset-pw", "reset-error"); return; }
        if (p1 !== p2) { showFormError(f, "[data-reset-error-slot]", "새 비밀번호 확인이 일치하지 않습니다.", "#reset-pw2", "reset-error"); return; }
        var btn = f.querySelector('[data-testid=reset-submit]');
        if (btn && btn.disabled) return;
        setBusy(btn, true, "재설정 중…");
        V3.resetPassword(V3.resetToken(), p1).then(function (res) {
          if (res && res.ok) {
            A.resetDone = res.message || "비밀번호가 재설정되었습니다. 새 비밀번호로 로그인해 주세요.";
            A.error = null;
            V3.stripResetToken();
            renderReset();
          } else {
            setBusy(btn, false);
            showFormError(f, "[data-reset-error-slot]", (res && res.message) || "재설정에 실패했습니다.", "#reset-pw", "reset-error");
          }
        }, function () {
          setBusy(btn, false);
          showFormError(f, "[data-reset-error-slot]", "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", null, "reset-error");
        });
      });
    }
    var g = document.querySelector("[data-reset-goto-login]");
    if (g) g.addEventListener("click", function () { A.resetDone = null; A.tab = "login"; A.forceForm = false; });
  }

  // 라우터 등록: #/account (+ ?hb3_reset=<token>)
  V3.registerPage("account", function (route) {
    if ((route && route.reset) || V3.hasResetToken()) {
      if (!A.resetDone) { A.error = null; }
      renderReset();
      return;
    }
    if (route && route.tab) { A.tab = route.tab; A.forceForm = true; }
    A.busy = false;
    renderAccount();
  });

  V3.account = { renderReset: renderReset, state: A };
})();
