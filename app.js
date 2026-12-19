(() => {
  'use strict';

  const CFG = window.HINO_CONFIG || { API_URL: '', APP_TITLE: '희노애락', APP_SUBTITLE: '喜怒哀樂', CURRENT_YEAR: 2026 };
  const STORAGE = {
    KEY: 'hino_entry_key',
    ME: 'hino_me',
    OFFICER: 'hino_officer_pass',
    CACHE: 'hino_cache_v1',
    DEMO: 'hino_demo_state_v1'
  };

  const EVENT_STANDARDS = {
    '결혼': { clause: '1-1', amount: 300000, target: '본인' },
    '돌 첫째': { clause: '1-2', amount: 200000, target: '첫째 자녀' },
    '돌 둘째 이후': { clause: '1-2', amount: 100000, target: '둘째 자녀' },
    '거상': { clause: '1-3', amount: 500000, target: '부모/처가 부모' },
    '학위·자격': { clause: '1-4-1', amount: 200000, target: '본인' },
    '중병': { clause: '1-4-2', amount: 300000, target: '본인' }
  };

  function getActiveYear() {
    return Math.max(CFG.CURRENT_YEAR || 2027, new Date().getFullYear());
  }

  const state = {
    demoMode: !CFG.API_URL || location.search.includes('demo=1'),
    entryKey: '',
    me: '',
    officerPass: '',
    isOfficer: false,
    data: null,
    syncText: '불러오는 중',
    syncError: '',
    tab: 'home',
    subview: null, // null | 'pickMember' | 'entryGate' | 'meetingDetail' | 'meetingForm' | 'ledgerForm' | 'eventForm'
    selectedMeetingId: null,
    editId: null,
    cancelTarget: null, // { kind: 'ledger' | 'event', id: string, title: string, warn: string }
    prefillMeetingId: '',
    prefillEventId: '',
    prefillDues: null, // { member, year, amount, reason }
    meetingFilter: '전체',
    ledgerYear: getActiveYear(),
    showCanceled: false,
    historySub: 'events', // 'events' | 'officers'
    eventMemberFilter: '전체',
    eventTypeFilter: '전체',
    ruleQuery: '',
    ruleTag: 'all',
    pendingOfficerCallback: null
  };

  const $ = (id) => document.getElementById(id);

  /* ==================== 유틸 ==================== */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function num(v) {
    const n = Number(String(v == null ? '0' : v).replace(/[^0-9-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  function won(v) {
    return num(v).toLocaleString('ko-KR');
  }

  function safeLsGet(k) {
    try { return localStorage.getItem(k) || ''; } catch (_) { return ''; }
  }
  function safeLsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (_) {}
  }
  function safeLsDel(k) {
    try { localStorage.removeItem(k); } catch (_) {}
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function copyText(text, okMsg) {
    const done = () => toast(okMsg || '단톡방용 문구를 복사했습니다.');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (_) { toast('복사에 실패했습니다. 직접 선택해 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  function shortDate(iso) {
    const s = String(iso || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(5, 7) + '.' + s.slice(8, 10);
    return s || '미정';
  }

  function yearMonth(iso) {
    const s = String(iso || '');
    if (/^\d{4}-\d{2}/.test(s)) return s.slice(2, 4) + '.' + s.slice(5, 7);
    return s || '—';
  }

  function koreanDate(iso) {
    const s = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '날짜 미정';
    const [y, m, d] = s.split('-').map(Number);
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const wd = days[new Date(y, m - 1, d).getDay()];
    return `${m}월 ${d}일 (${wd})`;
  }

  function weekdayKo(iso) {
    const s = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const [y, m, d] = s.split('-').map(Number);
    return ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][new Date(y, m - 1, d).getDay()];
  }

  function todayIso() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function nowStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function isSafeHttpUrl(url) {
    return /^https?:\/\//i.test(String(url || '').trim());
  }

  function getShareUrl() {
    const base = location.origin + location.pathname;
    if (state.entryKey) return base + '#key=' + encodeURIComponent(state.entryKey);
    return location.href;
  }

  /* ==================== 입장키 (#key= 유지 · localStorage 백업) ==================== */

  function readKeyFromHash() {
    const h = String(location.hash || '').replace(/^#/, '');
    if (!h) return '';
    const params = new URLSearchParams(h);
    if (params.get('key')) return params.get('key').trim();
    if (/^[a-f0-9]{16,}$/i.test(h)) return h.trim();
    return '';
  }

  function initEntryKey() {
    const fromHash = readKeyFromHash();
    if (fromHash) {
      state.entryKey = fromHash;
      safeLsSet(STORAGE.KEY, fromHash);
    } else {
      state.entryKey = safeLsGet(STORAGE.KEY);
    }
    // V9: 주소창의 #key=는 의도적으로 지우지 않는다 (외부 브라우저 열기 시 키 전달)
  }

  /* ==================== API / 데모 저장소 ==================== */

  function loadDemoData() {
    const saved = safeLsGet(STORAGE.DEMO);
    if (saved) {
      try { return JSON.parse(saved); } catch (_) {}
    }
    const base = JSON.parse(JSON.stringify(window.HINO_DEMO_DATA || {}));
    return base;
  }

  function saveDemoData(data) {
    data.meta = { updatedAt: nowStamp(), demo: true };
    safeLsSet(STORAGE.DEMO, JSON.stringify(data));
  }

  async function apiCall(action, body = {}) {
    if (state.demoMode) {
      return demoApiCall(action, body);
    }
    const payload = Object.assign({}, body, {
      action,
      entryKey: state.entryKey,
      officerPass: body.officerPass !== undefined ? body.officerPass : state.officerPass,
      actor: state.me || '회원'
    });
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!json.ok) {
      if (json.error === 'UNAUTHORIZED') {
        safeLsDel(STORAGE.CACHE);
        safeLsDel(STORAGE.KEY);
        safeLsDel(STORAGE.OFFICER);
        state.entryKey = '';
        state.officerPass = '';
        state.isOfficer = false;
        state.data = null;
        state.subview = 'entryGate';
        render();
      }
      throw new Error(json.message || '요청 처리에 실패했습니다.');
    }
    const hadOfficerPass = !!(body.officerPass !== undefined ? body.officerPass : state.officerPass);
    state.isOfficer = !!json.isOfficer;
    if (action === 'bootstrap' && hadOfficerPass && !state.isOfficer) {
      state.officerPass = '';
      safeLsDel(STORAGE.OFFICER);
      toast('임원 암호가 변경되어 임원 모드가 해제되었습니다. 다시 입력해 주세요.');
    }
    if (json.data) {
      state.data = json.data;
      safeLsSet(STORAGE.CACHE, JSON.stringify(json.data));
    }
    return json;
  }

  function nextDemoId(rows, col, prefix) {
    let maxN = 0;
    rows.forEach((r) => {
      const v = String(r[col] || '');
      if (v.startsWith(prefix)) {
        const n = parseInt(v.slice(prefix.length), 10);
        if (!Number.isNaN(n) && n > maxN) maxN = n;
      }
    });
    return prefix + String(maxN + 1).padStart(3, '0');
  }

  async function demoApiCall(action, body) {
    const d = loadDemoData();
    const actor = state.me || '총무';
    if (action === 'bootstrap') {
      state.isOfficer = !!state.officerPass;
      state.data = d;
      return { ok: true, isOfficer: state.isOfficer, data: d };
    }
    if (action === 'verifyOfficer') {
      if (!String(body.officerPass || '').trim()) throw new Error('임원 암호를 입력해 주세요.');
      state.isOfficer = true;
      state.data = d;
      return { ok: true, isOfficer: true, data: d };
    }
    if (action === 'rsvp') {
      const idx = d.attendance.findIndex((a) => a['모임번호'] === body.meetingId && a['이름'] === body.memberName);
      if (idx >= 0) {
        d.attendance[idx]['응답'] = body.response;
        d.attendance[idx]['응답 시각'] = nowStamp();
      } else {
        d.attendance.push({
          '모임번호': body.meetingId,
          '이름': body.memberName,
          '응답': body.response,
          '실제 참석': '',
          '메모': body.memo || '',
          '응답 시각': nowStamp()
        });
      }
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: state.isOfficer, data: d };
    }
    if (action === 'saveMeeting') {
      const p = body.payload;
      let mid = p['모임번호'];
      if (!mid) {
        const yr = (p['시작일'] || todayIso()).slice(0, 4);
        mid = nextDemoId(d.meetings, '모임번호', `M${yr}-`);
        d.meetings.push(Object.assign({}, p, { '모임번호': mid }));
      } else {
        const idx = d.meetings.findIndex((m) => m['모임번호'] === mid);
        if (idx >= 0) d.meetings[idx] = Object.assign({}, d.meetings[idx], p);
      }
      if (Array.isArray(body.actualAttendees)) {
        const setIn = new Set(body.actualAttendees);
        d.members.forEach((m) => {
          const name = m['이름'];
          const mark = setIn.has(name) ? 'O' : 'X';
          const aIdx = d.attendance.findIndex((a) => a['모임번호'] === mid && a['이름'] === name);
          if (aIdx >= 0) d.attendance[aIdx]['실제 참석'] = mark;
          else d.attendance.push({ '모임번호': mid, '이름': name, '응답': setIn.has(name) ? '참석' : '불참', '실제 참석': mark, '메모': '', '응답 시각': nowStamp() });
        });
      }
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, result: { meetingId: mid }, data: d };
    }
    if (action === 'saveLedger') {
      const p = body.payload;
      const yr = num(p['귀속연도']) || Number((p['거래일'] || todayIso()).slice(0, 4));
      let tid = p['거래번호'];
      if (!tid) {
        tid = nextDemoId(d.ledger, '거래번호', `T${yr}-`);
        d.ledger.push(Object.assign({}, p, {
          '거래번호': tid, '귀속연도': yr, '금액': num(p['금액']),
          '상태': '정상', '입력자': actor, '입력 시각': nowStamp(), '수정 시각': '', '수정 사유': ''
        }));
      } else {
        if (!body.reason) throw new Error('수정 사유를 입력해 주세요.');
        const idx = d.ledger.findIndex((r) => r['거래번호'] === tid);
        if (idx >= 0) {
          d.ledger[idx] = Object.assign({}, d.ledger[idx], p, {
            '귀속연도': yr, '금액': num(p['금액']), '수정 시각': nowStamp(), '수정 사유': body.reason
          });
        }
      }
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, result: { transactionId: tid }, data: d };
    }
    if (action === 'cancelLedger') {
      const idx = d.ledger.findIndex((r) => r['거래번호'] === body.transactionId);
      if (idx >= 0) {
        d.ledger[idx]['상태'] = '취소';
        d.ledger[idx]['수정 시각'] = nowStamp();
        d.ledger[idx]['수정 사유'] = '취소: ' + body.reason;
      }
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, data: d };
    }
    if (action === 'saveEvent') {
      const p = body.payload;
      let eid = p['번호'];
      if (!eid) {
        const yr = (p['날짜'] || todayIso()).slice(0, 4);
        eid = nextDemoId(d.events, '번호', `E${yr}-`);
        d.events.push(Object.assign({}, p, { '번호': eid, '당시 기준 금액': num(p['당시 기준 금액']), '상태': '정상' }));
      } else {
        const idx = d.events.findIndex((e) => e['번호'] === eid);
        if (idx >= 0) d.events[idx] = Object.assign({}, d.events[idx], p, { '당시 기준 금액': num(p['당시 기준 금액']) });
      }
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, result: { eventId: eid }, data: d };
    }
    if (action === 'deleteMeeting') {
      const mid = body.meetingId;
      const linked = d.ledger.filter((r) => r['모임번호'] === mid && r['상태'] !== '취소').length;
      if (linked > 0) throw new Error(`연결된 장부 내역이 ${linked}건 있어 삭제할 수 없습니다.`);
      d.meetings = d.meetings.filter((m) => m['모임번호'] !== mid);
      d.attendance = d.attendance.filter((a) => a['모임번호'] !== mid);
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, data: d };
    }
    if (action === 'cancelEvent') {
      const idx = d.events.findIndex((e) => e['번호'] === body.eventId);
      if (idx >= 0) d.events[idx]['상태'] = '취소';
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, data: d };
    }
    if (action === 'deleteEvent') {
      const eid = body.eventId;
      const linked = d.ledger.filter((r) => r['경조사번호'] === eid && r['상태'] !== '취소').length;
      if (linked > 0) throw new Error(`연결된 장부 내역이 ${linked}건 있어 삭제할 수 없습니다.`);
      d.events = d.events.filter((e) => e['번호'] !== eid);
      saveDemoData(d);
      state.data = d;
      return { ok: true, isOfficer: true, data: d };
    }
    return { ok: true, data: d };
  }

  /* ==================== 계산 헬퍼 ==================== */

  function activeLedger() {
    return (state.data?.ledger || []).filter((r) => r['상태'] !== '취소');
  }

  function calcBalances() {
    let bank = 0, deposit = 0, adjustment = 0;
    activeLedger().forEach((r) => {
      const a = num(r['금액']);
      const signed = r['구분'] === '입금' ? a : -a;
      if (r['계좌'] === '정기예금') deposit += signed;
      else bank += signed;
      if (r['분류'] === '조정') adjustment += signed;
    });
    return { bank, deposit, total: bank + deposit, adjustment };
  }

  function calcYearSummary(year) {
    let income = 0, expense = 0, adjustment = 0;
    const byCatIn = {}, byCatOut = {};
    activeLedger().forEach((r) => {
      if (num(r['귀속연도']) !== year) return;
      const a = num(r['금액']);
      const cat = r['분류'];
      if (cat === '계좌간이체' || cat === '이월') return;
      if (cat === '조정') {
        adjustment += (r['구분'] === '입금' ? a : -a);
        return;
      }
      if (r['구분'] === '입금') {
        income += a;
        byCatIn[cat] = (byCatIn[cat] || 0) + a;
      } else {
        expense += a;
        byCatOut[cat] = (byCatOut[cat] || 0) + a;
      }
    });
    return { income, expense, adjustment, byCatIn, byCatOut };
  }

  function calcDuesStatus(year) {
    const members = state.data?.members || [];
    const criteria = (state.data?.duesCriteria || []).filter((c) => num(c['연도']) === year);
    const critMap = {};
    criteria.forEach((c) => { critMap[c['이름']] = { expected: num(c['낼 금액']), reason: c['사유'] || '' }; });

    const paidMap = {};
    activeLedger().forEach((r) => {
      if (num(r['귀속연도']) !== year || !r['대상회원']) return;
      if (r['분류'] === '회비' && r['구분'] === '입금') {
        paidMap[r['대상회원']] = (paidMap[r['대상회원']] || 0) + num(r['금액']);
      } else if (r['분류'] === '반환' && r['구분'] === '출금') {
        paidMap[r['대상회원']] = (paidMap[r['대상회원']] || 0) - num(r['금액']);
      }
    });

    const items = members.map((m) => {
      const name = m['이름'];
      const crit = critMap[name];
      const expected = crit ? crit.expected : 240000;
      const reason = crit ? crit.reason : '일반';
      const paid = Math.max(0, paidMap[name] || 0);
      let mark = '×';
      if (expected === 0 || paid >= expected) mark = '○';
      else if (paid > 0) mark = '△';
      return { name, expected, paid, reason, mark };
    });
    const paidCount = items.filter((i) => i.mark === '○').length;
    const unpaidNames = items.filter((i) => i.mark !== '○');
    return { items, paidCount, totalCount: items.length, unpaidNames };
  }

  function getMeetingAttendance(meetingId) {
    const members = state.data?.members || [];
    const rows = (state.data?.attendance || []).filter((a) => a['모임번호'] === meetingId);
    const map = {};
    rows.forEach((r) => { map[r['이름']] = r; });
    const list = members.map((m) => {
      const r = map[m['이름']] || {};
      return {
        name: m['이름'],
        response: r['응답'] || '',
        actual: r['실제 참석'] || '',
        memo: r['메모'] || ''
      };
    });
    const yes = list.filter((x) => x.response === '참석');
    const no = list.filter((x) => x.response === '불참');
    const maybe = list.filter((x) => x.response === '미정');
    const none = list.filter((x) => !x.response);
    return { list, yes, no, maybe, none };
  }

  function getNextMeeting() {
    const list = (state.data?.meetings || [])
      .filter((m) => m['종류'] !== '의결' && (m['상태'] === '확정' || m['상태'] === '계획'));
    list.sort((a, b) => {
      if (a['상태'] !== b['상태']) return a['상태'] === '확정' ? -1 : 1;
      return String(a['시작일'] || '9999').localeCompare(String(b['시작일'] || '9999'));
    });
    return list[0] || null;
  }

  function getAvailableYears() {
    const baseYr = getActiveYear();
    const set = new Set([2022, 2023, 2024, 2025, 2026, baseYr, baseYr + 1]);
    (state.data?.ledger || []).forEach((r) => { const y = num(r['귀속연도']); if (y) set.add(y); });
    (state.data?.duesCriteria || []).forEach((c) => { const y = num(c['연도']); if (y) set.add(y); });
    return [...set].sort((a, b) => a - b);
  }

  function getEventPaidTotal(eventId) {
    return activeLedger()
      .filter((r) => r['경조사번호'] === eventId && r['구분'] === '출금')
      .reduce((acc, r) => acc + num(r['금액']), 0);
  }

  /* ==================== 단톡방 내보내기 문구 생성 ==================== */

  function buildMeetingNotice(m) {
    const link = getShareUrl();
    const when = m['시작일'] ? koreanDate(m['시작일']) + (m['종료일'] && m['종료일'] !== m['시작일'] ? ` ~ ${koreanDate(m['종료일'])}` : '') : '일정 조율 중';
    const where = [m['지역'], m['장소']].filter(Boolean).join(' · ') || '장소 미정';
    const cost = m['비용 부담'] + (num(m['1인 부담금']) > 0 ? ` (1인 ${won(m['1인 부담금'])}원)` : '');
    return `[희노애락 ${m['종류']} 안내]\n- 모임: ${m['제목']}\n- 일시: ${when}\n- 장소: ${where}\n- 비용: ${cost}\n- 참석 응답: ${link}`;
  }

  function buildRsvpReminder(m) {
    const att = getMeetingAttendance(m['모임번호']);
    const pending = att.none.map((x) => x.name).join(', ') || '없음';
    const maybe = att.maybe.map((x) => x.name).join(', ');
    let out = `[희노애락 참석 확인]\n${m['제목']} (${koreanDate(m['시작일'])})\n참석 ${att.yes.length} · 불참 ${att.no.length}`;
    if (att.maybe.length) out += ` · 미정 ${att.maybe.length}(${maybe})`;
    out += `\n미응답(${att.none.length}): ${pending}\n응답 링크: ${getShareUrl()}`;
    return out;
  }

  function buildMeetingSettlement(m) {
    const att = getMeetingAttendance(m['모임번호']);
    const attendees = att.list.filter((x) => x.actual === 'O' || (!x.actual && x.response === '참석')).map((x) => x.name);
    const items = activeLedger().filter((r) => r['모임번호'] === m['모임번호'] && r['구분'] === '출금');
    const sum = items.reduce((a, r) => a + num(r['금액']), 0);
    const lines = [
      `[희노애락 모임 결산] ${m['제목']} (${koreanDate(m['시작일'])})`,
      `- 참석 (${attendees.length}명): ${attendees.join(', ') || '미기록'}`,
      `- 회비 지출 합계: ${won(sum)}원`
    ];
    items.forEach((r) => lines.push(`  · ${r['내용']}: ${won(r['금액'])}원`));
    if (num(m['1인 부담금']) > 0) lines.push(`- 1인 부담금: ${won(m['1인 부담금'])}원`);
    if (m['결정사항']) lines.push(`- 결정사항: ${m['결정사항']}`);
    lines.push(`상세 내역: ${getShareUrl()}`);
    return lines.join('\n');
  }

  function buildFinanceReport(year) {
    const bal = calcBalances();
    const ys = calcYearSummary(year);
    const dues = calcDuesStatus(year);
    const unpaid = dues.unpaidNames.map((u) => `${u.name}(${u.reason === '해외' ? '해외' : u.mark})`).join(', ') || '없음';
    return [
      `[희노애락 ${year}년 회계 보고]`,
      `- 현재 총자산: ${won(bal.total)}원 (통장 ${won(bal.bank)} / 예금 ${won(bal.deposit)})`,
      `- ${year}년 수입: ${won(ys.income)}원 / 지출: ${won(ys.expense)}원`,
      `- 회비 납부: ${dues.paidCount}/${dues.totalCount}명 (미납: ${unpaid})`,
      `장부 보기: ${getShareUrl()}`
    ].join('\n');
  }

  /* ==================== 임원 인증 모달 ==================== */

  function openOfficerModal(descText, onVerified) {
    state.pendingOfficerCallback = onVerified || null;
    $('officer-modal-desc').textContent = descText || '모임·장부·경조사 입력과 대리 참석 체크는 임원 암호가 필요합니다. 한 번 확인하면 이 기기가 기억합니다.';
    $('officer-demo-hint').hidden = !state.demoMode;
    $('officer-pass-input').value = '';
    $('officer-modal').hidden = false;
    setTimeout(() => $('officer-pass-input').focus(), 20);
  }

  function closeOfficerModal() {
    $('officer-modal').hidden = true;
    state.pendingOfficerCallback = null;
  }

  function requireOfficerAction(desc, fn) {
    if (state.isOfficer) {
      fn();
    } else {
      openOfficerModal(desc, fn);
    }
  }

  /* ==================== 렌더링 ==================== */

  function render() {
    const chromeVisible = state.subview !== 'entryGate' && state.subview !== 'pickMember';
    $('chrome-top').hidden = !chromeVisible;
    $('chrome-foot').hidden = !chromeVisible;

    // 상단 제목·우측 내 이름
    const tabNames = { home: `${CFG.APP_TITLE}<span>${CFG.APP_SUBTITLE}</span>`, meetings: '모임', ledger: '장부', history: '이력', rules: '회칙' };
    $('top-title').innerHTML = tabNames[state.tab] || CFG.APP_TITLE;
    $('top-aside').innerHTML =
      (state.isOfficer ? '<span class="officer-tag">임원</span>' : '') +
      `<span>${esc(state.me || '미선택')}</span>` +
      `<button type="button" class="link" id="btn-change-me">변경</button>`;
    const changeBtn = $('btn-change-me');
    if (changeBtn) {
      changeBtn.onclick = () => { state.subview = 'pickMember'; render(); };
    }

    // 탭 활성화
    document.querySelectorAll('#top-tabs button').forEach((b) => {
      b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false');
    });

    // 상단 상태 띠 (데모 모드 또는 오류)
    const strip = $('status-strip');
    if (state.syncError) {
      strip.hidden = false;
      strip.className = 'status-strip error';
      $('status-text').textContent = state.syncError;
      $('status-action').hidden = false;
      $('status-action').textContent = '다시 시도';
      $('status-action').onclick = () => syncBootstrap(true);
    } else if (state.demoMode && chromeVisible) {
      strip.hidden = false;
      strip.className = 'status-strip';
      $('status-text').textContent = '로컬 미리보기(데모) · 이 기기에만 저장됨';
      $('status-action').hidden = false;
      $('status-action').textContent = '초기화';
      $('status-action').onclick = () => {
        safeLsDel(STORAGE.DEMO);
        state.data = loadDemoData();
        toast('초기 2022–2026 데이터로 되돌렸습니다.');
        render();
      };
    } else {
      strip.hidden = true;
    }

    // 푸터 갱신 시각 & 임원 토글
    $('sync-stamp').textContent = state.syncText;
    $('btn-officer').textContent = state.isOfficer ? '임원 해제' : '임원 모드';

    // 본문 라우팅
    const view = $('view');
    if (state.subview === 'entryGate') {
      view.innerHTML = renderEntryGate();
      bindEntryGate();
      return;
    }
    if (!state.data) {
      view.innerHTML = `<section><div class="label">자료 불러오는 중</div><div class="plain">잠시만 기다려 주세요.</div></section>`;
      return;
    }
    if (state.subview === 'pickMember') {
      view.innerHTML = renderPickMember();
      bindPickMember();
      return;
    }
    if (state.subview === 'meetingDetail') {
      view.innerHTML = renderMeetingDetail();
      bindMeetingDetail();
      return;
    }
    if (state.subview === 'meetingForm') {
      view.innerHTML = renderMeetingForm();
      bindMeetingForm();
      return;
    }
    if (state.subview === 'ledgerForm') {
      view.innerHTML = renderLedgerForm();
      bindLedgerForm();
      return;
    }
    if (state.subview === 'eventForm') {
      view.innerHTML = renderEventForm();
      bindEventForm();
      return;
    }
    if (state.subview === 'cancelForm') {
      view.innerHTML = renderCancelForm();
      bindCancelForm();
      return;
    }

    if (state.tab === 'home') { view.innerHTML = renderHome(); bindHome(); }
    else if (state.tab === 'meetings') { view.innerHTML = renderMeetings(); bindMeetings(); }
    else if (state.tab === 'ledger') { view.innerHTML = renderLedger(); bindLedger(); }
    else if (state.tab === 'history') { view.innerHTML = renderHistory(); bindHistory(); }
    else if (state.tab === 'rules') { view.innerHTML = renderRules(); bindRules(); }
  }

  /* ==================== 0. 입장키 / 본인 선택 화면 ==================== */

  function renderEntryGate() {
    return `
      <section>
        <div class="label">${esc(CFG.APP_TITLE)} · ${esc(CFG.APP_SUBTITLE)}</div>
        <div class="figure" style="margin-top:6px">입장키 입력</div>
        <div class="plain">단톡방 공지에 고정된 링크로 들어오면 자동으로 열립니다. 주소만 직접 여신 경우 공지의 입장키를 넣어 주세요.</div>
        <form id="entry-form" class="form-stack">
          <div class="field">
            <label for="entry-key-input">입장키</label>
            <input id="entry-key-input" type="text" autocomplete="off" required placeholder="공지 링크의 #key= 뒤 문자열">
          </div>
          <div class="act-row">
            <button type="submit" class="act primary">입장하기</button>
          </div>
        </form>
      </section>`;
  }

  function bindEntryGate() {
    $('entry-form').onsubmit = (e) => {
      e.preventDefault();
      const k = $('entry-key-input').value.trim();
      if (!k) return;
      state.entryKey = k;
      safeLsSet(STORAGE.KEY, k);
      location.hash = 'key=' + encodeURIComponent(k);
      state.subview = null;
      syncBootstrap(true);
    };
  }

  function renderPickMember() {
    const members = state.data?.members || [];
    return `
      <section>
        <div class="label">${esc(CFG.APP_TITLE)} · 처음 한 번만 선택</div>
        <div class="figure" style="margin-top:6px">본인 이름을 고르세요</div>
        <div class="plain">이 기기에 기억해 두고 참석 응답과 내 회비 현황을 바로 보여 드립니다. 언제든 상단에서 바꿀 수 있습니다.</div>
        <div class="chips" style="margin-top:18px;gap:8px">
          ${members.map((m) => `
            <button type="button" data-pick="${esc(m['이름'])}" aria-pressed="${m['이름'] === state.me ? 'true' : 'false'}" style="min-height:48px;min-width:96px;font-size:1rem">
              ${esc(m['이름'])}
            </button>`).join('')}
        </div>
        ${state.me ? `<div class="act-row"><button type="button" class="act" id="pick-cancel">닫기</button></div>` : ''}
      </section>`;
  }

  function bindPickMember() {
    document.querySelectorAll('[data-pick]').forEach((b) => {
      b.onclick = () => {
        state.me = b.dataset.pick;
        safeLsSet(STORAGE.ME, state.me);
        state.subview = null;
        toast(`${state.me} 님으로 설정되었습니다.`);
        render();
      };
    });
    const cancel = $('pick-cancel');
    if (cancel) cancel.onclick = () => { state.subview = null; render(); };
  }

  /* ==================== 1. 홈 ==================== */

  function renderHome() {
    const bal = calcBalances();
    const activeDep = (state.data.deposits || []).find((d) => d['상태'] === '유지중');
    const nextM = getNextMeeting();
    const baseYear = getActiveYear();
    const duesYear = baseYear;
    const dues = calcDuesStatus(duesYear);
    const myDues = dues.items.find((i) => i.name === state.me);
    const myDuesTxt = myDues ? (myDues.mark === '○' ? '내 회비 납부' : (myDues.mark === '△' ? `내 회비 일부(${won(myDues.paid)}원)` : '내 회비 미납')) : '';
    const unpaidTxt = dues.unpaidNames.length === 0
      ? '전원 완납'
      : (dues.unpaidNames.length <= 4
        ? '미납 ' + dues.unpaidNames.map((u) => u.name + (u.reason === '해외' ? ' (해외체류)' : '')).join(', ')
        : `미납 ${dues.unpaidNames.length}명`);

    const offNext = (state.data.officers || []).find((o) => num(o['연도']) === baseYear + 1);
    const offCur = (state.data.officers || []).find((o) => num(o['연도']) === baseYear);
    const offPrev = (state.data.officers || []).find((o) => num(o['연도']) === baseYear - 1);
    const curOff = offNext ? offCur : offPrev;
    const nextOff = offNext || offCur;

    let nextMeetingHtml = '<div class="plain">확정된 모임이 없습니다.</div>';
    if (nextM) {
      const att = getMeetingAttendance(nextM['모임번호']);
      const myResp = (att.list.find((x) => x.name === state.me) || {}).response || '';
      nextMeetingHtml = `
        <button type="button" class="link-row" id="home-open-next">
          <span class="v"><b>${esc(nextM['제목'])}</b>
            <em>${esc(koreanDate(nextM['시작일']))} · ${esc([nextM['지역'], nextM['장소']].filter(Boolean).join(' ') || '장소 미정')} · ${esc(nextM['상태'])}</em>
          </span>
          <span class="go">상세 ›</span>
        </button>
        ${nextM['상태'] === '확정' ? `
          <div style="margin-top:12px">
            <div class="label">${esc(state.me)} 님, 참석하시나요 · 참석 ${att.yes.length} · 미응답 ${att.none.length}</div>
            <div class="rsvp" role="group" aria-label="다음 모임 참석 응답">
              ${['참석', '불참', '미정'].map((v) => `
                <button type="button" data-home-rsvp="${v}" data-mid="${esc(nextM['모임번호'])}" aria-pressed="${myResp === v ? 'true' : 'false'}">${v}</button>
              `).join('')}
            </div>
          </div>` : ''}`;
    }

    return `
      <section>
        <div class="label">총자산</div>
        <div class="figure">${won(bal.total)}<small>원</small></div>
        <div style="margin-top:12px;border-top:1px solid var(--rule)">
          <div class="pair"><span class="v">통장</span><span class="x">${won(bal.bank)}</span></div>
          <div class="pair">
            <span class="v">정기예금<em>${activeDep ? `${esc(activeDep['금융사'])} · ${esc(activeDep['명의자'])} · 만기 ${esc(activeDep['만기일'] || '확인필요')}` : '유지중 예금 없음'}</em></span>
            <span class="x">${won(bal.deposit)}</span>
          </div>
          ${bal.adjustment !== 0 ? `<div class="pair"><span class="v"><em>포함된 조정액 (2025 미확인 차액)</em></span><span class="x" style="font-size:0.875rem;color:var(--sub)">${bal.adjustment > 0 ? '+' : ''}${won(bal.adjustment)}</span></div>` : ''}
        </div>
      </section>

      ${state.isOfficer ? `
      <section>
        <h2>임원 바로 입력</h2>
        <div class="act-row">
          <button type="button" class="act primary" id="home-add-ledger">+ 장부 입력</button>
          <button type="button" class="act" id="home-add-meeting">+ 모임 등록</button>
          <button type="button" class="act" id="home-add-event">+ 경조사 등록</button>
        </div>
      </section>` : ''}

      <section>
        <h2>다음 모임</h2>
        ${nextMeetingHtml}
      </section>

      <section>
        <h2>${duesYear}년 회비</h2>
        <button type="button" class="link-row" id="home-open-dues">
          <span class="v">${dues.paidCount} / ${dues.totalCount}명 납부<em>${esc([myDuesTxt, unpaidTxt].filter(Boolean).join(' · '))}</em></span>
          <span class="go">납부표 ›</span>
        </button>
      </section>

      <section>
        <h2>임원</h2>
        <ul class="rows">
          ${curOff ? `<li><span class="n">${esc(curOff['연도'])}</span><span class="t">회장 ${esc(curOff['회장'])} · 총무 ${esc(curOff['총무'])}</span><span class="a"></span></li>` : ''}
          ${nextOff ? `<li class="next"><span class="n">${esc(nextOff['연도'])}</span><span class="t"><b>회장 ${esc(nextOff['회장'])} · 총무 ${esc(nextOff['총무'])}</b><em>${esc(nextOff['비고'] || '확정')}</em></span><span class="a"></span></li>` : ''}
        </ul>
      </section>`;
  }

  function bindHome() {
    const openNext = $('home-open-next');
    if (openNext) {
      openNext.onclick = () => {
        const m = getNextMeeting();
        if (m) { state.tab = 'meetings'; state.selectedMeetingId = m['모임번호']; state.subview = 'meetingDetail'; render(); }
      };
    }
    document.querySelectorAll('[data-home-rsvp]').forEach((b) => {
      b.onclick = () => submitRsvp(b.dataset.mid, state.me, b.dataset.homeRsvp);
    });
    const openDues = $('home-open-dues');
    if (openDues) {
      openDues.onclick = () => { state.tab = 'ledger'; state.ledgerYear = getActiveYear(); state.subview = null; render(); };
    }
    if ($('home-add-ledger')) $('home-add-ledger').onclick = () => openLedgerForm(null);
    if ($('home-add-meeting')) $('home-add-meeting').onclick = () => openMeetingForm(null);
    if ($('home-add-event')) $('home-add-event').onclick = () => openEventForm(null);
  }

  /* ==================== 2. 모임 목록 & 상세 ==================== */

  function renderMeetings() {
    const kinds = ['전체', '정기모임', '회식·번개', '경조사 참석', '의결'];
    const list = (state.data.meetings || [])
      .filter((m) => state.meetingFilter === '전체' || m['종류'] === state.meetingFilter)
      .slice()
      .sort((a, b) => String(b['시작일'] || '9999').localeCompare(String(a['시작일'] || '9999')));

    return `
      <section>
        <div class="chips" style="margin-top:0" role="group" aria-label="모임 종류 필터">
          ${kinds.map((k) => `<button type="button" data-mfilter="${k}" aria-pressed="${state.meetingFilter === k ? 'true' : 'false'}">${k}</button>`).join('')}
        </div>
        ${state.isOfficer ? `<div class="act-row"><button type="button" class="act primary" id="btn-new-meeting">+ 새 모임 등록</button></div>` : ''}
      </section>

      <section>
        <h2>모임 · 의결 목록<span class="meta">${list.length}건</span></h2>
        ${list.length ? `<ul class="rows">
          ${list.map((m) => {
            const att = getMeetingAttendance(m['모임번호']);
            const cost = activeLedger().filter((r) => r['모임번호'] === m['모임번호'] && r['구분'] === '출금').reduce((s, r) => s + num(r['금액']), 0);
            const sub = [m['종류'], m['지역'], m['상태'], m['종류'] !== '의결' ? `참석 ${att.yes.length}` : ''].filter(Boolean).join(' · ');
            return `
              <li class="${m['상태'] === '확정' ? 'next' : ''}${m['상태'] === '취소' ? ' canceled' : ''}">
                <span class="n dim">${esc(yearMonth(m['시작일']))}</span>
                <span class="t">
                  <button type="button" data-open-meeting="${esc(m['모임번호'])}" style="text-align:left;width:100%">
                    <b>${esc(m['제목'])}</b>
                    <em>${esc(sub)}</em>
                  </button>
                </span>
                <span class="a"><button type="button" class="link" data-open-meeting="${esc(m['모임번호'])}">${cost ? won(cost) + ' ›' : '보기 ›'}</button></span>
                ${state.isOfficer ? `
                <div class="row-actions">
                  <button type="button" class="link" data-edit-meeting="${esc(m['모임번호'])}" style="min-height:36px">수정</button>
                  <button type="button" class="link" data-delete-meeting="${esc(m['모임번호'])}" style="min-height:36px;color:var(--danger)">삭제</button>
                </div>` : ''}
              </li>`;
          }).join('')}
        </ul>` : '<div class="plain">등록된 모임이 없습니다.</div>'}
      </section>`;
  }

  function openDeleteMeeting(mid) {
    requireOfficerAction('모임을 삭제하려면 임원 암호가 필요합니다.', () => {
      const m = (state.data.meetings || []).find((x) => x['모임번호'] === mid);
      const linked = activeLedger().filter((r) => r['모임번호'] === mid).length;
      const warn = linked ? `연결된 장부 내역이 ${linked}건 있어 삭제할 수 없습니다. 장부 연결을 먼저 해제하거나 모임 상태를 '취소'로 변경해 주세요.` : '';
      state.cancelTarget = {
        kind: 'meeting',
        id: mid,
        title: m ? `${m['제목']} (${m['시작일'] || '날짜 미정'})` : mid,
        warn,
        blocked: linked > 0
      };
      state.subview = 'cancelForm';
      render();
      window.scrollTo(0, 0);
    });
  }

  function bindMeetings() {
    document.querySelectorAll('[data-mfilter]').forEach((b) => {
      b.onclick = () => { state.meetingFilter = b.dataset.mfilter; render(); };
    });
    document.querySelectorAll('[data-open-meeting]').forEach((b) => {
      b.onclick = () => { state.selectedMeetingId = b.dataset.openMeeting; state.subview = 'meetingDetail'; render(); window.scrollTo(0, 0); };
    });
    document.querySelectorAll('[data-edit-meeting]').forEach((b) => {
      b.onclick = () => openMeetingForm(b.dataset.editMeeting);
    });
    document.querySelectorAll('[data-delete-meeting]').forEach((b) => {
      b.onclick = () => openDeleteMeeting(b.dataset.deleteMeeting);
    });
    if ($('btn-new-meeting')) $('btn-new-meeting').onclick = () => openMeetingForm(null);
  }

  function renderMeetingDetail() {
    const m = (state.data.meetings || []).find((x) => x['모임번호'] === state.selectedMeetingId);
    if (!m) return `<section><div class="plain">모임을 찾을 수 없습니다.</div></section>`;

    const att = getMeetingAttendance(m['모임번호']);
    const myResp = (att.list.find((x) => x.name === state.me) || {}).response || '';
    const expenses = activeLedger().filter((r) => r['모임번호'] === m['모임번호'] && r['구분'] === '출금');
    const expTotal = expenses.reduce((s, r) => s + num(r['금액']), 0);
    const mapQuery = [m['지역'], m['장소']].filter((x) => x && x !== '미확인').join(' ');
    const isDecision = m['종류'] === '의결';

    const actualIn = att.list.filter((x) => x.actual === 'O').map((x) => x.name);
    const actualOut = att.list.filter((x) => x.actual === 'X').map((x) => x.name);

    return `
      <div class="back-bar">
        <button type="button" class="link" id="btn-back-meetings">‹ 목록으로</button>
        ${state.isOfficer ? `<div style="display:flex;gap:12px"><button type="button" class="link" id="btn-edit-meeting">수정</button><button type="button" class="link" id="btn-delete-meeting" style="color:var(--danger)">삭제</button></div>` : ''}
      </div>

      <div class="date-head">
        <div class="d">${esc(shortDate(m['시작일']))}</div>
        <div class="w">
          ${esc([(m['시작일'] || '').slice(0, 4), weekdayKo(m['시작일']), m['종류'], m['상태']].filter(Boolean).join(' · '))}
          <b>${esc(m['제목'])}${m['지역'] && m['지역'] !== '미확인' ? ' · ' + esc(m['지역']) : ''}</b>
        </div>
      </div>

      ${mapQuery ? `
      <div style="padding:14px var(--pad) 0">
        <div class="label" style="margin-bottom:8px">장소: ${esc(m['장소'] || m['지역'])}</div>
        <a class="act" href="https://map.kakao.com/link/search/${encodeURIComponent(mapQuery)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;color:var(--ink)">지도 열기</a>
      </div>` : ''}

      ${!isDecision && (m['상태'] === '확정' || m['상태'] === '계획') ? `
      <section>
        <div class="label">${esc(state.me)} 님, 참석하시나요</div>
        <div class="rsvp" role="group" aria-label="참석 응답">
          ${['참석', '불참', '미정'].map((v) => `
            <button type="button" data-rsvp="${v}" aria-pressed="${myResp === v ? 'true' : 'false'}">${v}</button>
          `).join('')}
        </div>
      </section>
      <section>
        <h2>참석 ${att.yes.length} · 불참 ${att.no.length}${att.maybe.length ? ` · 미정 ${att.maybe.length}` : ''} · 미응답 ${att.none.length}</h2>
        <div class="who">
          ${att.list.map((u) => {
            const cls = [u.name === state.me ? 'me' : '', u.response === '참석' ? 'yes' : ''].filter(Boolean).join(' ');
            return `<button type="button" class="${cls}" data-member-rsvp="${esc(u.name)}">${esc(u.name)}<i>${esc(u.response)}</i></button>`;
          }).join('')}
        </div>
        <div class="hint" style="font-size:0.8125rem;color:var(--sub);margin-top:6px">다른 회원 이름을 누르면 임원 대리 체크로 전환됩니다.</div>
      </section>` : ''}

      ${!isDecision && m['상태'] === '완료' ? `
      <section>
        <h2>참석 ${actualIn.length ? actualIn.length + '명' : '기록 미확인'}</h2>
        <p class="plain">
          ${actualIn.length ? esc(actualIn.join(' ')) : '참석자 명단 기록 없음'}
          ${actualOut.length ? `<em>불참 ${esc(actualOut.join(' '))}</em>` : ''}
        </p>
      </section>` : ''}

      <section>
        <h2>비용 · ${esc(m['비용 부담'] || '회비')}${num(m['1인 부담금']) > 0 ? `<span class="meta">1인 ${won(m['1인 부담금'])}원</span>` : ''}</h2>
        ${expenses.length ? `<ul class="rows">
          ${expenses.map((r) => `
            <li>
              <span class="n dim">${esc(shortDate(r['거래일']))}</span>
              <span class="t">${esc(r['내용'])}<em>${esc([r['분류'], r['대상회원']].filter(Boolean).join(' · '))}</em></span>
              <span class="a">${won(r['금액'])}</span>
            </li>`).join('')}
          <li><span class="n"></span><span class="t"><b>합계</b></span><span class="a"><b>${won(expTotal)}</b></span></li>
        </ul>` : '<div class="plain">연결된 지출 내역이 없습니다.</div>'}
        ${state.isOfficer ? `<div class="act-row"><button type="button" class="act" id="btn-add-meeting-cost">+ 이 모임 지출 입력</button></div>` : ''}
      </section>

      <section>
        <h2>결정사항</h2>
        <div class="plain">${m['결정사항'] ? esc(m['결정사항']) : '기록 없음'}</div>
      </section>

      ${m['후기'] || m['장소 메모'] || m['사진 링크'] ? `
      <section>
        <h2>후기 · 장소 메모</h2>
        ${m['후기'] ? `<div class="plain">${esc(m['후기'])}</div>` : ''}
        ${m['장소 메모'] ? `<div class="plain"><em>장소 메모</em>${esc(m['장소 메모'])}</div>` : ''}
        ${isSafeHttpUrl(m['사진 링크']) ? `<div class="plain"><a class="link" href="${esc(m['사진 링크'])}" target="_blank" rel="noopener noreferrer">공유 사진 앨범 열기 ›</a></div>` : ''}
      </section>` : ''}

      <section>
        <h2>단톡방 문구 복사</h2>
        <div class="act-row">
          <button type="button" class="act" id="copy-notice">공지 복사</button>
          ${!isDecision ? `<button type="button" class="act" id="copy-remind">미응답 독려</button>` : ''}
          <button type="button" class="act" id="copy-settle">결산 복사</button>
        </div>
      </section>`;
  }

  function bindMeetingDetail() {
    const m = (state.data.meetings || []).find((x) => x['모임번호'] === state.selectedMeetingId);
    if (!m) return;
    $('btn-back-meetings').onclick = () => { state.subview = null; render(); };
    if ($('btn-edit-meeting')) $('btn-edit-meeting').onclick = () => openMeetingForm(m['모임번호']);
    if ($('btn-delete-meeting')) $('btn-delete-meeting').onclick = () => openDeleteMeeting(m['모임번호']);
    if ($('btn-add-meeting-cost')) $('btn-add-meeting-cost').onclick = () => openLedgerForm(null, { meetingId: m['모임번호'] });

    document.querySelectorAll('[data-rsvp]').forEach((b) => {
      b.onclick = () => submitRsvp(m['모임번호'], state.me, b.dataset.rsvp);
    });
    document.querySelectorAll('[data-member-rsvp]').forEach((b) => {
      b.onclick = () => {
        const targetName = b.dataset.memberRsvp;
        const att = getMeetingAttendance(m['모임번호']);
        const cur = (att.list.find((x) => x.name === targetName) || {}).response || '';
        const order = ['', '참석', '불참', '미정'];
        const nextVal = order[(order.indexOf(cur) + 1) % order.length] || '참석';
        if (targetName === state.me) {
          submitRsvp(m['모임번호'], targetName, nextVal);
        } else {
          requireOfficerAction(`${targetName} 님의 참석 응답을 대신 바꾸려면 임원 암호가 필요합니다.`, () => {
            submitRsvp(m['모임번호'], targetName, nextVal);
          });
        }
      };
    });

    $('copy-notice').onclick = () => copyText(buildMeetingNotice(m), '모임 공지 문구를 복사했습니다.');
    if ($('copy-remind')) $('copy-remind').onclick = () => copyText(buildRsvpReminder(m), '미응답 독려 문구를 복사했습니다.');
    $('copy-settle').onclick = () => copyText(buildMeetingSettlement(m), '모임 결산 문구를 복사했습니다.');
  }

  async function submitRsvp(meetingId, memberName, nextResp) {
    // 즉시 화면 반영 (Optimistic UI) 후 실패 시 원복
    const rows = state.data.attendance;
    const idx = rows.findIndex((a) => a['모임번호'] === meetingId && a['이름'] === memberName);
    const prevSnapshot = idx >= 0 ? Object.assign({}, rows[idx]) : null;
    if (idx >= 0) rows[idx]['응답'] = nextResp;
    else rows.push({ '모임번호': meetingId, '이름': memberName, '응답': nextResp, '실제 참석': '', '메모': '', '응답 시각': nowStamp() });
    state.syncText = '저장 중…';
    render();

    try {
      await apiCall('rsvp', { meetingId, memberName, response: nextResp });
      state.syncText = '방금 갱신';
      toast(`${memberName}: ${nextResp || '응답 해제'} 저장됨`);
      render();
    } catch (err) {
      // 원복
      const rIdx = state.data.attendance.findIndex((a) => a['모임번호'] === meetingId && a['이름'] === memberName);
      if (prevSnapshot && rIdx >= 0) state.data.attendance[rIdx] = prevSnapshot;
      else if (!prevSnapshot && rIdx >= 0) state.data.attendance.splice(rIdx, 1);
      state.syncText = '저장 실패';
      toast(err.message || '저장에 실패해 원래대로 되돌렸습니다.');
      render();
    }
  }

  /* ==================== 3. 장부 ==================== */

  function renderLedger() {
    const years = getAvailableYears();
    const yIdx = years.indexOf(state.ledgerYear);
    const dues = calcDuesStatus(state.ledgerYear);
    const ys = calcYearSummary(state.ledgerYear);
    const deposits = state.data.deposits || [];

    const rows = (state.data.ledger || [])
      .filter((r) => num(r['귀속연도']) === state.ledgerYear)
      .filter((r) => state.showCanceled || r['상태'] !== '취소')
      .slice()
      .sort((a, b) => String(b['거래일']).localeCompare(String(a['거래일'])) || String(b['거래번호']).localeCompare(String(a['거래번호'])));

    const catEntries = [
      ...Object.entries(ys.byCatIn).map(([k, v]) => ({ label: k + ' (수입)', val: v, isIn: true })),
      ...Object.entries(ys.byCatOut).map(([k, v]) => ({ label: k + ' (지출)', val: v, isIn: false }))
    ];

    return `
      <div class="year">
        <button type="button" id="yr-prev" aria-label="이전 연도" ${yIdx <= 0 ? 'disabled style="opacity:0.25"' : ''}>‹</button>
        <b>${state.ledgerYear}</b>
        <button type="button" id="yr-next" aria-label="다음 연도" ${yIdx >= years.length - 1 ? 'disabled style="opacity:0.25"' : ''}>›</button>
      </div>

      <section style="padding-top:18px">
        <h2>회비 납부${state.isOfficer ? ' · 이름 눌러 체크' : ''}<span class="meta">${dues.paidCount} / ${dues.totalCount}명</span></h2>
        <div class="who">
          ${dues.items.map((u) => {
            const cls = [
              u.name === state.me ? 'me' : '',
              u.mark === '×' ? 'unpaid' : (u.mark === '△' ? 'partial' : '')
            ].filter(Boolean).join(' ');
            const tip = `${u.reason} 기준 ${won(u.expected)}원 / 납부 ${won(u.paid)}원`;
            if (state.isOfficer) {
              return `<button type="button" class="${cls}" data-dues-member="${esc(u.name)}" title="${esc(tip)}" style="text-decoration:underline;text-decoration-color:var(--rule);text-underline-offset:4px">${esc(u.name)}<i>${u.mark}</i></button>`;
            }
            return `<span class="${cls}" title="${esc(tip)}">${esc(u.name)}<i>${u.mark}</i></span>`;
          }).join('')}
        </div>
        ${state.isOfficer ? `<div class="hint" style="font-size:0.8125rem;color:var(--sub);margin-top:6px">회원 이름을 누르면 회비 입금(×/△) 또는 수정·취소(○)가 바로 열립니다.</div>` : ''}
      </section>

      <div class="sum">
        <div><div class="label">수입</div><div class="figure">${won(ys.income)}</div></div>
        <div><div class="label">지출</div><div class="figure">${won(ys.expense)}</div></div>
      </div>

      ${ys.adjustment !== 0 ? `
      <section style="padding-top:12px">
        <div class="plain"><em>별도 조정액 (수입·지출 합계 제외, 총자산 포함)</em>${ys.adjustment > 0 ? '+' : ''}${won(ys.adjustment)}원</div>
      </section>` : ''}

      <section>
        <div class="act-row" style="margin-top:0">
          ${state.isOfficer ? `<button type="button" class="act primary" id="btn-new-ledger">+ 장부 입력</button>` : ''}
          <button type="button" class="act" id="copy-finance">회계 보고 복사</button>
        </div>
      </section>

      ${catEntries.length ? `
      <section>
        <h2>분류별 합계</h2>
        ${catEntries.map((c) => `
          <div class="pair">
            <span class="v">${esc(c.label)}</span>
            <span class="x" style="${c.isIn ? 'color:var(--accent);font-weight:600' : ''}">${c.isIn ? '+' : '−'}${won(c.val)}</span>
          </div>`).join('')}
      </section>` : ''}

      <section>
        <h2>내역<span class="meta">${rows.length}건 · <button type="button" class="link" id="toggle-canceled" style="min-height:28px;font-size:0.8125rem">${state.showCanceled ? '취소 숨기기' : '취소 포함'}</button></span></h2>
        ${rows.length ? `<ul class="rows">
          ${rows.map((r) => {
            const isIn = r['구분'] === '입금';
            const metaParts = [r['분류'], r['계좌'] === '정기예금' ? '정기예금' : '', r['모임번호'] ? '모임 ' + r['모임번호'] : '', r['수정 사유'] ? '수정됨(' + r['수정 사유'] + ')' : ''].filter(Boolean);
            return `
              <li class="${r['상태'] === '취소' ? 'canceled' : ''}">
                <span class="n dim">${esc(shortDate(r['거래일']))}</span>
                <span class="t">${esc(r['내용'])}<em>${esc(metaParts.join(' · '))}</em></span>
                <span class="a ${isIn ? 'in' : ''}">${isIn ? '+' : '−'}${won(r['금액'])}</span>
                ${state.isOfficer && r['상태'] !== '취소' ? `
                <div class="row-actions">
                  ${isSafeHttpUrl(r['증빙 링크']) ? `<a class="link" href="${esc(r['증빙 링크'])}" target="_blank" rel="noopener noreferrer" style="min-height:36px">증빙 ›</a>` : ''}
                  <button type="button" class="link" data-edit-ledger="${esc(r['거래번호'])}" style="min-height:36px">수정</button>
                  <button type="button" class="link" data-cancel-ledger="${esc(r['거래번호'])}" style="min-height:36px;color:var(--danger)">취소</button>
                </div>` : ''}
              </li>`;
          }).join('')}
        </ul>` : '<div class="plain">이 연도에 기록된 내역이 없습니다.</div>'}
      </section>

      <section>
        <h2>정기예금 현황</h2>
        <ul class="rows">
          ${deposits.slice().reverse().map((d) => `
            <li class="${d['상태'] === '유지중' ? 'next' : ''}">
              <span class="n dim">${esc(yearMonth(d['가입일']))}</span>
              <span class="t"><b>${esc(d['금융사'])} ${esc(d['상품'])}</b><em>명의 ${esc(d['명의자'])} · 만기 ${esc(d['만기일'] || '미기재')} · ${esc(d['상태'])}</em></span>
              <span class="a">${won(d['원금'])}</span>
            </li>`).join('')}
        </ul>
      </section>`;
  }

  function bindLedger() {
    const years = getAvailableYears();
    const yIdx = years.indexOf(state.ledgerYear);
    if ($('yr-prev') && yIdx > 0) $('yr-prev').onclick = () => { state.ledgerYear = years[yIdx - 1]; render(); };
    if ($('yr-next') && yIdx < years.length - 1) $('yr-next').onclick = () => { state.ledgerYear = years[yIdx + 1]; render(); };
    if ($('btn-new-ledger')) $('btn-new-ledger').onclick = () => openLedgerForm(null);
    $('copy-finance').onclick = () => copyText(buildFinanceReport(state.ledgerYear), `${state.ledgerYear}년 회계 보고 문구를 복사했습니다.`);
    $('toggle-canceled').onclick = () => { state.showCanceled = !state.showCanceled; render(); };

    document.querySelectorAll('[data-dues-member]').forEach((b) => {
      b.onclick = () => {
        const name = b.dataset.duesMember;
        const dues = calcDuesStatus(state.ledgerYear);
        const u = dues.items.find((x) => x.name === name);
        if (!u) return;
        if (u.mark === '○') {
          const paidRows = activeLedger()
            .filter((r) => num(r['귀속연도']) === state.ledgerYear && r['분류'] === '회비' && r['구분'] === '입금' && r['대상회원'] === name)
            .sort((a, b2) => String(b2['거래일']).localeCompare(String(a['거래일'])));
          if (paidRows.length) {
            openLedgerForm(paidRows[0]['거래번호']);
          } else {
            toast(`${name} 님은 ${state.ledgerYear}년 기준 0원(면제) 처리되어 있습니다.`);
          }
        } else {
          openLedgerForm(null, {
            dues: {
              member: name,
              year: state.ledgerYear,
              amount: Math.max(0, u.expected - u.paid),
              reason: u.reason
            }
          });
        }
      };
    });

    document.querySelectorAll('[data-edit-ledger]').forEach((b) => {
      b.onclick = () => openLedgerForm(b.dataset.editLedger);
    });
    document.querySelectorAll('[data-cancel-ledger]').forEach((b) => {
      b.onclick = () => {
        const tid = b.dataset.cancelLedger;
        const row = (state.data.ledger || []).find((r) => r['거래번호'] === tid);
        const warn = row && (row['모임번호'] || row['경조사번호'])
          ? `주의: 이 거래는 ${row['모임번호'] || row['경조사번호']}에 연결되어 있습니다.`
          : '';
        state.cancelTarget = { kind: 'ledger', id: tid, title: row ? `${row['내용']} (${won(row['금액'])}원)` : tid, warn };
        state.subview = 'cancelForm';
        render();
        window.scrollTo(0, 0);
      };
    });
  }

  /* ==================== 4. 이력 ==================== */

  function renderHistory() {
    const members = state.data.members || [];
    const officers = (state.data.officers || []).slice().sort((a, b) => num(b['연도']) - num(a['연도']));
    const events = (state.data.events || [])
      .filter((e) => e['상태'] !== '취소')
      .filter((e) => state.eventMemberFilter === '전체' || e['회원'] === state.eventMemberFilter)
      .filter((e) => state.eventTypeFilter === '전체' || e['유형'] === state.eventTypeFilter);

    const turnYearMap = {};
    (state.data.officers || []).forEach((o) => {
      if (num(o['연도']) >= 2024) turnYearMap[o['회장']] = String(o['연도']).slice(2);
    });
    const maxOffYear = officers.length ? num(officers[0]['연도']) : (CFG.CURRENT_YEAR || 2026) + 1;
    const latestOff = officers[0] || null;
    const latestShortYr = String(maxOffYear).slice(2);

    const eventTypes = ['전체', '거상', '돌 첫째', '돌 둘째 이후', '결혼', '학위·자격', '중병'];

    return `
      <section>
        <div class="seg" role="group" aria-label="이력 보기 선택">
          <button type="button" data-hsub="events" aria-pressed="${state.historySub === 'events' ? 'true' : 'false'}">경조사 원장</button>
          <button type="button" data-hsub="officers" aria-pressed="${state.historySub === 'officers' ? 'true' : 'false'}">임원 · 회장 순번</button>
        </div>
      </section>

      ${state.historySub === 'events' ? `
      <section style="padding-top:16px">
        <div class="grid-2">
          <div class="field">
            <label for="ev-member-f">회원별</label>
            <select id="ev-member-f">
              <option value="전체">전체 (13명)</option>
              ${members.map((m) => `<option value="${esc(m['이름'])}" ${state.eventMemberFilter === m['이름'] ? 'selected' : ''}>${esc(m['이름'])}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="ev-type-f">유형별</label>
            <select id="ev-type-f">
              ${eventTypes.map((t) => `<option value="${t}" ${state.eventTypeFilter === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
        </div>
        ${state.isOfficer ? `<div class="act-row"><button type="button" class="act primary" id="btn-new-event">+ 경조사 등록</button></div>` : ''}
      </section>

      <section>
        <h2>경조사 지원 내역<span class="meta">${events.length}건</span></h2>
        ${events.length ? `<ul class="rows">
          ${events.map((e) => {
            const paid = getEventPaidTotal(e['번호']);
            const amtTxt = paid > 0 ? won(paid) : `기준 ${won(e['당시 기준 금액'])}`;
            const sub = [e['대상'], e['근거 조항'] ? '회칙 ' + e['근거 조항'] : '', e['비고']].filter(Boolean).join(' · ');
            return `
              <li>
                <span class="n dim">${esc(yearMonth(e['날짜']))}</span>
                <span class="t"><b>${esc(e['회원'])} ${esc(e['유형'])}</b><em>${esc(sub)}</em></span>
                <span class="a">${esc(amtTxt)}</span>
                ${state.isOfficer ? `
                <div class="row-actions">
                  <button type="button" class="link" data-event-ledger="${esc(e['번호'])}" style="min-height:36px">+ 송금 장부 연결</button>
                  <button type="button" class="link" data-cancel-event="${esc(e['번호'])}" style="min-height:36px;color:var(--danger)">삭제</button>
                </div>` : ''}
              </li>`;
          }).join('')}
        </ul>` : '<div class="plain">조건에 맞는 경조사 내역이 없습니다.</div>'}
      </section>` : `
      <section>
        <h2>회장 순번<span class="meta">2바퀴째 · ${maxOffYear} ${latestOff ? esc(latestOff['회장']) : ''}</span></h2>
        <div class="who">
          ${members.map((m) => {
            const yr = turnYearMap[m['이름']] || '';
            const isNext = yr === latestShortYr;
            return `<span class="${isNext ? 'next-turn' : ''}">${esc(m['번호'])} ${esc(m['이름'])}<i>${esc(yr)}</i></span>`;
          }).join('')}
        </div>
      </section>
      <section>
        <h2>역대 회장 · 총무<span class="meta">2011–${maxOffYear}</span></h2>
        <ul class="rows">
          ${officers.map((o) => {
            const isNext = num(o['연도']) === maxOffYear;
            return `
              <li class="${isNext ? 'next' : ''}">
                <span class="n ${num(o['연도']) < 2022 ? 'dim' : ''}">${esc(o['연도'])}</span>
                <span class="t">${isNext ? `<b>회장 ${esc(o['회장'])} · 총무 ${esc(o['총무'])}</b>` : `회장 ${esc(o['회장'])} · 총무 ${esc(o['총무'])}`}${o['비고'] ? `<em>${esc(o['비고'])}</em>` : ''}</span>
                <span class="a"></span>
              </li>`;
          }).join('')}
        </ul>
      </section>`}`;
  }

  function bindHistory() {
    document.querySelectorAll('[data-hsub]').forEach((b) => {
      b.onclick = () => { state.historySub = b.dataset.hsub; render(); };
    });
    if ($('ev-member-f')) $('ev-member-f').onchange = (e) => { state.eventMemberFilter = e.target.value; render(); };
    if ($('ev-type-f')) $('ev-type-f').onchange = (e) => { state.eventTypeFilter = e.target.value; render(); };
    if ($('btn-new-event')) $('btn-new-event').onclick = () => openEventForm(null);

    document.querySelectorAll('[data-event-ledger]').forEach((b) => {
      b.onclick = () => openLedgerForm(null, { eventId: b.dataset.eventLedger });
    });
    document.querySelectorAll('[data-cancel-event]').forEach((b) => {
      b.onclick = () => {
        const eid = b.dataset.cancelEvent;
        const ev = (state.data.events || []).find((e) => e['번호'] === eid);
        const linked = activeLedger().filter((r) => r['경조사번호'] === eid).length;
        const warn = linked ? `주의: 연결된 장부 줄이 ${linked}건 있어 행을 완전히 지우지 않고 '취소' 처리합니다. 장부 줄도 각각 취소해 주세요.` : '';
        state.cancelTarget = {
          kind: linked ? 'event' : 'eventDelete',
          id: eid,
          title: ev ? `${ev['회원']} ${ev['유형']}` : eid,
          warn
        };
        state.subview = 'cancelForm';
        render();
        window.scrollTo(0, 0);
      };
    });
  }

  /* ==================== 5. 회칙 ==================== */

  const RULE_SHORTCUTS = [
    { tag: 'all', label: '전체', kw: '' },
    { tag: '돌잔치', label: '돌잔치', kw: '돌' },
    { tag: '거상', label: '부모·처가 상', kw: '거상' },
    { tag: '결혼중병', label: '결혼·중병', kw: '결혼 중병' },
    { tag: '학위', label: '박사·전문직', kw: '박사' },
    { tag: '교통비', label: '교통비', kw: '교통비' },
    { tag: '회비', label: '회비·감면', kw: '회비' },
    { tag: '판공비', label: '판공비', kw: '판공비' }
  ];

  function filterRulesList() {
    const rules = (state.data.rules || []).filter((r) => r['상태'] !== '삭제');
    const raw = state.ruleQuery.trim();
    const cleaned = raw.replace(/(얼마|지원|규정|회칙|금액|비용|인가요|나요|해요|은|는|이|가|을|를)/g, ' ').trim().toLowerCase();
    const terms = cleaned ? cleaned.split(/\s+/).filter(Boolean) : [];

    return rules.filter((r) => {
      const hay = `${r['조항번호']} ${r['구분']} ${r['제목']} ${r['한줄요약']} ${r['본문']} ${r['별칭 키워드']}`.toLowerCase();
      if (state.ruleTag !== 'all') {
        const sc = RULE_SHORTCUTS.find((x) => x.tag === state.ruleTag);
        const tagTerms = sc ? sc.kw.split(' ') : [];
        if (!tagTerms.some((t) => hay.includes(t))) return false;
      }
      if (terms.length && !terms.every((t) => hay.includes(t))) return false;
      return true;
    });
  }

  function renderRulesResultsInner() {
    const matched = filterRulesList();
    return `
      <h2>조항<span class="meta">${matched.length}건 · Rev.10 기준</span></h2>
      ${matched.length ? `<ul class="rule-list">
        ${matched.map((r, i) => `
          <li class="rule-item">
            <div class="rule-grid">
              <span class="rule-no">${esc(r['조항번호'])}</span>
              <div class="rule-body">
                <div class="rule-title">${esc(r['제목'])}${r['상태'] === '확인필요' ? '<span class="rule-flag">확인 필요</span>' : ''}</div>
                <div class="rule-ans">${esc(r['한줄요약'])}</div>
                <details class="rule-details" ${i === 0 && (state.ruleQuery || state.ruleTag !== 'all') ? 'open' : ''}>
                  <summary>원문 · 개정 이력 ›</summary>
                  <div class="rule-orig">${esc(r['본문'])}<div class="rule-rev">최종 ${esc(r['최종 Rev'])}</div></div>
                </details>
              </div>
            </div>
          </li>`).join('')}
      </ul>` : `
      <div class="plain">
        <p style="color:var(--sub)">해당하는 회칙 조항이 없습니다.</p>
        <div class="act-row"><button type="button" class="act" id="ask-treasurer">총무에게 묻기 문구 복사</button></div>
      </div>`}`;
  }

  function renderRules() {
    const revisions = (state.data.revisions || []).slice().reverse();

    return `
      <section>
        <div class="search-box">
          <input id="rule-q" type="search" value="${esc(state.ruleQuery)}" placeholder="예: 돌잔치, 빙부상, KTX, 판공비" aria-label="회칙 검색">
          <button type="button" id="rule-clear" class="search-clear" ${state.ruleQuery ? '' : 'hidden'}>지우기</button>
        </div>
        <div class="chips" role="group" aria-label="회칙 바로가기">
          ${RULE_SHORTCUTS.map((sc) => `
            <button type="button" data-rtag="${sc.tag}" aria-pressed="${state.ruleTag === sc.tag ? 'true' : 'false'}">${sc.label}</button>
          `).join('')}
        </div>
      </section>

      <section id="rule-results">${renderRulesResultsInner()}</section>

      <section>
        <h2>개정 이력<span class="meta">Rev.0 – Rev.10 (${revisions.length}건)</span></h2>
        <details class="rule-details">
          <summary>전체 개정 이력 펼치기 ›</summary>
          <ul class="rows" style="margin-top:4px">
            ${revisions.map((rv) => `
              <li>
                <span class="n ${rv['Rev'] === 'Rev.10' ? '' : 'dim'}">${esc(rv['Rev'])}</span>
                <span class="t">${esc(rv['변경 후'])}<em>${esc([rv['개정일'], rv['대상 조항']].filter(Boolean).join(' · '))}</em></span>
                <span class="a"></span>
              </li>`).join('')}
          </ul>
        </details>
      </section>`;
  }

  function bindRulesResultsOnly() {
    if ($('ask-treasurer')) {
      $('ask-treasurer').onclick = () => {
        const q = state.ruleQuery.trim() || '해당 항목';
        copyText(`[희노애락 회칙 문의] "${q}" 관련 기준이 회칙 검색에 안 보여 총무님께 여쭤봅니다.`, '문의 문구를 복사했습니다.');
      };
    }
  }

  function updateRulesInPlace() {
    // 한글 IME 조합이 끊기지 않도록 <input>은 건드리지 않고 결과 영역만 갱신한다
    const box = $('rule-results');
    if (box) {
      box.innerHTML = renderRulesResultsInner();
      bindRulesResultsOnly();
    }
    if ($('rule-clear')) $('rule-clear').hidden = !state.ruleQuery;
    document.querySelectorAll('[data-rtag]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.rtag === state.ruleTag ? 'true' : 'false');
    });
  }

  function bindRules() {
    const qEl = $('rule-q');
    qEl.oninput = () => {
      state.ruleQuery = qEl.value;
      if (state.ruleQuery.trim()) state.ruleTag = 'all';
      updateRulesInPlace();
    };
    $('rule-clear').onclick = () => {
      state.ruleQuery = '';
      qEl.value = '';
      updateRulesInPlace();
      qEl.focus();
    };
    document.querySelectorAll('[data-rtag]').forEach((b) => {
      b.onclick = () => {
        state.ruleTag = b.dataset.rtag;
        state.ruleQuery = '';
        qEl.value = '';
        updateRulesInPlace();
      };
    });
    bindRulesResultsOnly();
  }

  /* ==================== 6. 임원 전체 화면 폼 (U9) ==================== */

  function openMeetingForm(editId) {
    requireOfficerAction('모임을 등록·수정하려면 임원 암호가 필요합니다.', () => {
      state.editId = editId || null;
      state.subview = 'meetingForm';
      render();
      window.scrollTo(0, 0);
    });
  }

  function renderMeetingForm() {
    const existing = state.editId ? (state.data.meetings || []).find((m) => m['모임번호'] === state.editId) : null;
    const m = existing || { '종류': '회식·번개', '제목': '', '시작일': todayIso(), '종료일': '', '지역': '', '장소': '', '상태': '확정', '비용 부담': '회비', '1인 부담금': 0, '결정사항': '', '후기': '', '장소 메모': '', '사진 링크': '' };
    const att = existing ? getMeetingAttendance(existing['모임번호']) : null;
    const checkedSet = new Set((att ? att.list : []).filter((x) => x.actual === 'O' || (!x.actual && x.response === '참석')).map((x) => x.name));

    return `
      <div class="back-bar"><button type="button" class="link" id="mf-cancel">‹ 취소</button><span class="label">${existing ? esc(existing['모임번호']) : '새 모임'}</span></div>
      <section>
        <h2>${existing ? '모임 수정' : '모임 등록'}</h2>
        <form id="meeting-form" class="form-stack">
          <div class="grid-2">
            <div class="field">
              <label for="mf-kind">종류</label>
              <select id="mf-kind">${['정기모임', '회식·번개', '경조사 참석', '의결', '기타'].map((k) => `<option ${m['종류'] === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label for="mf-status">상태</label>
              <select id="mf-status">${['계획', '확정', '완료', '취소'].map((s) => `<option ${m['상태'] === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            </div>
          </div>
          <div class="field">
            <label for="mf-title">제목</label>
            <input id="mf-title" type="text" required value="${esc(m['제목'])}" placeholder="예: 2027 봄 정기모임 / 대전 번개">
          </div>
          <div class="grid-2">
            <div class="field"><label for="mf-start">시작일</label><input id="mf-start" type="date" value="${esc(m['시작일'])}"></div>
            <div class="field"><label for="mf-end">종료일 (선택)</label><input id="mf-end" type="date" value="${esc(m['종료일'])}"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label for="mf-region">지역</label><input id="mf-region" type="text" value="${esc(m['지역'])}" placeholder="예: 대전 · 서울"></div>
            <div class="field"><label for="mf-place">장소 (상호)</label><input id="mf-place" type="text" value="${esc(m['장소'])}" placeholder="예: 식당 이름"></div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="mf-costby">비용 부담</label>
              <select id="mf-costby">${['회비', '판공비', '각자', '혼합'].map((c) => `<option ${m['비용 부담'] === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
            </div>
            <div class="field"><label for="mf-per">1인 부담금 (원)</label><input id="mf-per" type="number" min="0" step="1000" value="${num(m['1인 부담금'])}"></div>
          </div>
          <div class="field">
            <label>실제 참석자 (완료 처리 시 체크)</label>
            <div class="check-grid">
              ${(state.data.members || []).map((u) => `
                <label><input type="checkbox" name="actual" value="${esc(u['이름'])}" ${checkedSet.has(u['이름']) ? 'checked' : ''}>${esc(u['이름'])}</label>
              `).join('')}
            </div>
          </div>
          <div class="field"><label for="mf-dec">결정사항</label><textarea id="mf-dec" placeholder="모임·의결에서 정한 내용">${esc(m['결정사항'])}</textarea></div>
          <div class="field"><label for="mf-rev">후기</label><textarea id="mf-rev" placeholder="간단한 후기">${esc(m['후기'])}</textarea></div>
          <div class="field"><label for="mf-memo">장소 메모 (주차·방·재방문 여부)</label><input id="mf-memo" type="text" value="${esc(m['장소 메모'])}"></div>
          <div class="field"><label for="mf-photo">공유 사진 앨범 링크</label><input id="mf-photo" type="url" value="${esc(m['사진 링크'])}" placeholder="https://..."></div>
          <div class="act-row">
            <button type="submit" class="act primary" style="flex:1">저장</button>
            ${existing ? `<button type="button" class="act danger" id="mf-delete">이 모임 삭제</button>` : ''}
          </div>
        </form>
      </section>`;
  }

  function bindMeetingForm() {
    $('mf-cancel').onclick = () => { state.subview = state.editId ? 'meetingDetail' : null; render(); };
    if ($('mf-delete')) $('mf-delete').onclick = () => openDeleteMeeting(state.editId);
    $('meeting-form').onsubmit = async (e) => {
      e.preventDefault();
      const subBtn = e.target.querySelector('button[type="submit"]');
      if (subBtn.disabled) return;
      subBtn.disabled = true;
      subBtn.textContent = '저장 중…';
      const payload = {
        '모임번호': state.editId || '',
        '종류': $('mf-kind').value,
        '상태': $('mf-status').value,
        '제목': $('mf-title').value.trim(),
        '시작일': $('mf-start').value,
        '종료일': $('mf-end').value,
        '지역': $('mf-region').value.trim(),
        '장소': $('mf-place').value.trim(),
        '비용 부담': $('mf-costby').value,
        '1인 부담금': num($('mf-per').value),
        '결정사항': $('mf-dec').value.trim(),
        '후기': $('mf-rev').value.trim(),
        '장소 메모': $('mf-memo').value.trim(),
        '사진 링크': $('mf-photo').value.trim()
      };
      const actualAttendees = payload['상태'] === '완료'
        ? [...document.querySelectorAll('input[name="actual"]:checked')].map((x) => x.value)
        : undefined;
      try {
        const res = await apiCall('saveMeeting', { payload, actualAttendees });
        state.tab = 'meetings';
        state.selectedMeetingId = res.result?.meetingId || state.editId;
        state.subview = 'meetingDetail';
        toast('모임이 저장되었습니다.');
        render();
      } catch (err) {
        subBtn.disabled = false;
        subBtn.textContent = '저장';
        toast(err.message);
      }
    };
  }

  function openLedgerForm(editId, opts = {}) {
    requireOfficerAction('장부를 입력·수정하려면 임원 암호가 필요합니다.', () => {
      state.editId = editId || null;
      state.prefillMeetingId = opts.meetingId || '';
      state.prefillEventId = opts.eventId || '';
      state.prefillDues = opts.dues || null;
      state.subview = 'ledgerForm';
      render();
      window.scrollTo(0, 0);
    });
  }

  function renderLedgerForm() {
    const existing = state.editId ? (state.data.ledger || []).find((r) => r['거래번호'] === state.editId) : null;
    const preEvent = state.prefillEventId ? (state.data.events || []).find((e) => e['번호'] === state.prefillEventId) : null;
    const preDues = state.prefillDues;
    const duesLabel = preDues ? `${preDues.member} ${preDues.year}년 회비${preDues.reason && preDues.reason !== '일반' ? ' (' + preDues.reason + ')' : ''}` : '';
    const r = existing || {
      '거래일': todayIso(),
      '계좌': '모임통장',
      '구분': preDues ? '입금' : '출금',
      '분류': preDues ? '회비' : (state.prefillMeetingId ? '모임비' : (preEvent ? '경조사' : '모임비')),
      '금액': preDues ? preDues.amount : (preEvent ? num(preEvent['당시 기준 금액']) : ''),
      '대상회원': preDues ? preDues.member : (preEvent ? preEvent['회원'] : ''),
      '귀속연도': preDues ? preDues.year : state.ledgerYear,
      '모임번호': state.prefillMeetingId || '',
      '경조사번호': state.prefillEventId || '',
      '내용': preDues ? duesLabel : (preEvent ? `${preEvent['회원']} ${preEvent['유형']}` : ''),
      '증빙 링크': ''
    };
    const meetings = (state.data.meetings || []).slice().reverse();
    const events = (state.data.events || []).filter((e) => e['상태'] !== '취소').slice(0, 20);
    const cats = ['회비', '모임비', '교통비', '경조사', '판공비', '이자', '반환', '계좌간이체', '조정', '기타'];

    return `
      <div class="back-bar"><button type="button" class="link" id="lf-cancel">‹ 취소</button><span class="label">${existing ? esc(existing['거래번호']) : '새 장부 입력'}</span></div>
      <section>
        <h2>${existing ? '장부 수정' : '장부 입력 (30초)'}</h2>
        <form id="ledger-form" class="form-stack">
          <div class="grid-2">
            <div class="field"><label for="lf-date">거래일</label><input id="lf-date" type="date" required value="${esc(r['거래일'])}"></div>
            <div class="field"><label for="lf-year">귀속연도</label><input id="lf-year" type="number" required value="${num(r['귀속연도']) || state.ledgerYear}"></div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="lf-io">구분</label>
              <select id="lf-io">${['출금', '입금'].map((v) => `<option ${r['구분'] === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label for="lf-acct">계좌</label>
              <select id="lf-acct">${['모임통장', '정기예금'].map((v) => `<option ${r['계좌'] === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="lf-cat">분류</label>
              <select id="lf-cat">${cats.map((c) => `<option ${r['분류'] === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
            </div>
            <div class="field"><label for="lf-amt">금액 (원)</label><input id="lf-amt" type="number" min="1" required value="${r['금액'] ? num(r['금액']) : ''}" placeholder="예: 240000"></div>
          </div>
          <div class="field"><label for="lf-desc">내용</label><input id="lf-desc" type="text" required value="${esc(r['내용'])}" placeholder="예: 저녁 식사 / 홍길동 회비"></div>
          <div class="field">
            <label for="lf-member">대상회원 (회비·교통비·경조사 시 선택)</label>
            <select id="lf-member">
              <option value="">해당 없음</option>
              ${(state.data.members || []).map((m) => `<option value="${esc(m['이름'])}" ${r['대상회원'] === m['이름'] ? 'selected' : ''}>${esc(m['이름'])}</option>`).join('')}
            </select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="lf-mid">연결 모임 (선택)</label>
              <select id="lf-mid">
                <option value="">없음</option>
                ${meetings.map((m) => `<option value="${esc(m['모임번호'])}" ${r['모임번호'] === m['모임번호'] ? 'selected' : ''}>${esc(m['모임번호'])} ${esc(m['제목'])}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="lf-eid">연결 경조사 (선택)</label>
              <select id="lf-eid">
                <option value="">없음</option>
                ${events.map((e) => `<option value="${esc(e['번호'])}" ${r['경조사번호'] === e['번호'] ? 'selected' : ''}>${esc(e['번호'])} ${esc(e['회원'])} ${esc(e['유형'])}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="lf-ev">증빙 링크 (선택 · 임원에게만 표시)</label>
            <input id="lf-ev" type="url" value="${esc(r['증빙 링크'] || '')}" placeholder="공용 드라이브 비공개 영수증 링크">
          </div>
          ${existing ? `
          <div class="field">
            <label for="lf-reason">수정 사유 (필수)</label>
            <input id="lf-reason" type="text" required placeholder="예: 영수증 재확인으로 금액 정정">
            <div class="hint">수정 사유는 회원 장부 화면에 '수정됨(사유)'로 표시됩니다.</div>
          </div>` : ''}
          <div class="act-row">
            <button type="submit" class="act primary" style="flex:1">저장</button>
            ${existing && existing['상태'] !== '취소' ? `<button type="button" class="act danger" id="lf-go-cancel">이 거래 취소</button>` : ''}
          </div>
        </form>
      </section>`;
  }

  function bindLedgerForm() {
    $('lf-cancel').onclick = () => {
      state.prefillDues = null;
      state.subview = state.prefillMeetingId ? 'meetingDetail' : null;
      render();
    };
    if ($('lf-go-cancel')) {
      $('lf-go-cancel').onclick = () => {
        const row = (state.data.ledger || []).find((r) => r['거래번호'] === state.editId);
        const warn = row && (row['모임번호'] || row['경조사번호'])
          ? `주의: 이 거래는 ${row['모임번호'] || row['경조사번호']}에 연결되어 있습니다.`
          : '';
        state.cancelTarget = { kind: 'ledger', id: state.editId, title: row ? `${row['내용']} (${won(row['금액'])}원)` : state.editId, warn };
        state.subview = 'cancelForm';
        render();
        window.scrollTo(0, 0);
      };
    }
    $('lf-date').onchange = () => {
      if (!state.prefillDues && $('lf-date').value) $('lf-year').value = $('lf-date').value.slice(0, 4);
    };
    if (!state.editId) {
      $('lf-cat').onchange = () => {
        const cat = $('lf-cat').value;
        if (cat === '회비' || cat === '이자') $('lf-io').value = '입금';
        else if (['모임비', '교통비', '경조사', '판공비'].includes(cat)) $('lf-io').value = '출금';
      };
    }
    $('ledger-form').onsubmit = async (e) => {
      e.preventDefault();
      const subBtn = e.target.querySelector('button[type="submit"]');
      if (subBtn.disabled) return;
      subBtn.disabled = true;
      subBtn.textContent = '저장 중…';
      const payload = {
        '거래번호': state.editId || '',
        '거래일': $('lf-date').value,
        '귀속연도': num($('lf-year').value),
        '구분': $('lf-io').value,
        '계좌': $('lf-acct').value,
        '분류': $('lf-cat').value,
        '금액': num($('lf-amt').value),
        '내용': $('lf-desc').value.trim(),
        '대상회원': $('lf-member').value,
        '모임번호': $('lf-mid').value,
        '경조사번호': $('lf-eid').value,
        '증빙 링크': $('lf-ev').value.trim()
      };
      const reason = $('lf-reason') ? $('lf-reason').value.trim() : '장부 입력';
      try {
        await apiCall('saveLedger', { payload, reason });
        state.ledgerYear = payload['귀속연도'];
        const backToMeeting = state.prefillMeetingId;
        state.prefillDues = null;
        state.prefillMeetingId = '';
        state.prefillEventId = '';
        if (backToMeeting) {
          state.tab = 'meetings';
          state.selectedMeetingId = backToMeeting;
          state.subview = 'meetingDetail';
        } else {
          state.tab = 'ledger';
          state.subview = null;
        }
        toast('장부에 저장되었습니다.');
        render();
      } catch (err) {
        subBtn.disabled = false;
        subBtn.textContent = '저장';
        toast(err.message);
      }
    };
  }

  function openEventForm(editId) {
    requireOfficerAction('경조사를 등록하려면 임원 암호가 필요합니다.', () => {
      state.editId = editId || null;
      state.subview = 'eventForm';
      render();
      window.scrollTo(0, 0);
    });
  }

  function renderEventForm() {
    const def = EVENT_STANDARDS['거상'];
    return `
      <div class="back-bar"><button type="button" class="link" id="ef-cancel">‹ 취소</button><span class="label">새 경조사</span></div>
      <section>
        <h2>경조사 등록</h2>
        <form id="event-form" class="form-stack">
          <div class="grid-2">
            <div class="field"><label for="ef-date">날짜</label><input id="ef-date" type="date" required value="${todayIso()}"></div>
            <div class="field">
              <label for="ef-member">회원</label>
              <select id="ef-member" required>
                ${(state.data.members || []).map((m) => `<option value="${esc(m['이름'])}">${esc(m['이름'])}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label for="ef-type">유형</label>
              <select id="ef-type">
                ${Object.keys(EVENT_STANDARDS).map((k) => `<option value="${k}" ${k === '거상' ? 'selected' : ''}>${k}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label for="ef-target">대상 (자녀 실명 금지)</label><input id="ef-target" type="text" value="${esc(def.target)}" placeholder="예: 첫째 자녀 / 장인"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label for="ef-clause">근거 조항</label><input id="ef-clause" type="text" value="${esc(def.clause)}"></div>
            <div class="field"><label for="ef-std">회칙 기준 금액 (원)</label><input id="ef-std" type="number" value="${def.amount}"></div>
          </div>
          <div class="field">
            <label for="ef-note">비고</label>
            <input id="ef-note" type="text" placeholder="화환·발인 참석 등 메모">
            <div class="hint">경조사 등록만으로는 장부 금액이 빠지지 않습니다. 실제 송금 시 '+ 송금 장부 연결'로 각 거래를 넣어 주세요.</div>
          </div>
          <div class="act-row"><button type="submit" class="act primary" style="width:100%">등록</button></div>
        </form>
      </section>`;
  }

  function bindEventForm() {
    $('ef-cancel').onclick = () => { state.subview = null; render(); };
    $('ef-type').onchange = () => {
      const s = EVENT_STANDARDS[$('ef-type').value];
      if (s) {
        $('ef-clause').value = s.clause;
        $('ef-std').value = s.amount;
        $('ef-target').value = s.target;
      }
    };
    $('event-form').onsubmit = async (e) => {
      e.preventDefault();
      const subBtn = e.target.querySelector('button[type="submit"]');
      if (subBtn.disabled) return;
      subBtn.disabled = true;
      subBtn.textContent = '저장 중…';
      const payload = {
        '날짜': $('ef-date').value,
        '회원': $('ef-member').value,
        '유형': $('ef-type').value,
        '대상': $('ef-target').value.trim(),
        '근거 조항': $('ef-clause').value.trim(),
        '당시 기준 금액': num($('ef-std').value),
        '참석 모임번호': '',
        '비고': $('ef-note').value.trim()
      };
      try {
        await apiCall('saveEvent', { payload });
        state.tab = 'history';
        state.historySub = 'events';
        state.subview = null;
        toast('경조사가 등록되었습니다. 송금 시 장부에 연결해 주세요.');
        render();
      } catch (err) {
        subBtn.disabled = false;
        subBtn.textContent = '등록';
        toast(err.message);
      }
    };
  }

  function renderCancelForm() {
    const t = state.cancelTarget;
    if (!t) return '<section><div class="plain">대상이 없습니다.</div></section>';
    const isHardDelete = t.kind === 'meeting' || t.kind === 'eventDelete';
    const heading = t.kind === 'meeting' ? '모임 삭제' : (t.kind === 'eventDelete' ? '경조사 삭제' : (t.kind === 'ledger' ? '장부 거래 취소' : '경조사 기록 취소'));
    const desc = isHardDelete
      ? '목록과 시트에서 삭제되며, 변경로그에 삭제 기록과 사유가 남습니다.'
      : "행을 삭제하지 않고 상태를 '취소'로 바꾸며 목록에서 숨겨집니다(변경로그에 사유 기록).";
    return `
      <div class="back-bar"><button type="button" class="link" id="cf-back">‹ 돌아가기</button><span class="label">${esc(t.id)}</span></div>
      <section>
        <h2>${heading}</h2>
        <div class="plain">
          <b>${esc(t.title)}</b>
          <em>${desc}</em>
        </div>
        ${t.warn ? `<div class="plain" style="color:var(--danger);font-weight:600">${esc(t.warn)}</div>` : ''}
        <form id="cancel-form" class="form-stack">
          <div class="field">
            <label for="cf-reason">${isHardDelete ? '삭제 사유 (필수)' : '취소 사유 (필수)'}</label>
            <input id="cf-reason" type="text" required value="${isHardDelete ? '중복 등록' : ''}" placeholder="예: 중복 등록 / 오입력">
          </div>
          <div class="act-row">
            <button type="submit" class="act danger" style="width:100%" ${t.blocked ? 'disabled' : ''}>${isHardDelete ? '삭제 확정' : '취소 확정'}</button>
          </div>
        </form>
      </section>`;
  }

  function bindCancelForm() {
    $('cf-back').onclick = () => { state.cancelTarget = null; state.subview = null; render(); };
    $('cancel-form').onsubmit = async (e) => {
      e.preventDefault();
      const subBtn = e.target.querySelector('button[type="submit"]');
      if (subBtn.disabled) return;
      const t = state.cancelTarget;
      const reason = $('cf-reason').value.trim();
      if (!t || !reason || t.blocked) return;
      const isHardDelete = t.kind === 'meeting' || t.kind === 'eventDelete';
      subBtn.disabled = true;
      subBtn.textContent = '처리 중…';
      try {
        if (t.kind === 'meeting') {
          await apiCall('deleteMeeting', { meetingId: t.id, reason });
          state.selectedMeetingId = null;
          state.tab = 'meetings';
          toast('모임이 삭제되었습니다.');
        } else if (t.kind === 'eventDelete') {
          await apiCall('deleteEvent', { eventId: t.id, reason });
          state.tab = 'history';
          toast('경조사가 삭제되었습니다.');
        } else if (t.kind === 'ledger') {
          await apiCall('cancelLedger', { transactionId: t.id, reason });
          toast('거래가 취소 처리되었습니다.');
        } else {
          await apiCall('cancelEvent', { eventId: t.id, reason });
          toast('경조사가 취소되었습니다.');
        }
        state.cancelTarget = null;
        state.subview = null;
        render();
      } catch (err) {
        subBtn.disabled = false;
        subBtn.textContent = isHardDelete ? '삭제 확정' : '취소 확정';
        toast(err.message);
      }
    };
  }

  /* ==================== 초기화 및 동기화 ==================== */

  async function syncBootstrap(forceToast) {
    state.syncError = '';
    state.syncText = '동기화 중…';
    render();
    try {
      await apiCall('bootstrap');
      state.syncText = state.demoMode ? '로컬 데모' : '방금 갱신';
      if (!state.me) {
        state.me = safeLsGet(STORAGE.ME) || (state.demoMode && state.data?.members?.[0]?.['이름'] ? state.data.members[0]['이름'] : '');
        if (!state.me) state.subview = 'pickMember';
      }
      if (forceToast) toast('최신 자료로 갱신했습니다.');
      render();
    } catch (err) {
      state.syncError = err.message || '서버에 연결하지 못했습니다.';
      state.syncText = state.data ? '이전 자료 표시 중' : '연결 실패';
      render();
    }
  }

  function bindGlobalChrome() {
    document.querySelectorAll('#top-tabs button').forEach((b) => {
      b.onclick = () => {
        state.tab = b.dataset.tab;
        state.subview = null;
        render();
        window.scrollTo(0, 0);
      };
    });

    $('btn-refresh').onclick = () => syncBootstrap(true);

    $('btn-officer').onclick = () => {
      if (state.isOfficer) {
        state.isOfficer = false;
        state.officerPass = '';
        safeLsDel(STORAGE.OFFICER);
        toast('임원 모드를 해제했습니다.');
        render();
      } else {
        openOfficerModal('임원 암호를 입력하면 모임·장부·경조사 입력과 대리 참석 체크가 열립니다.');
      }
    };

    $('officer-cancel').onclick = closeOfficerModal;
    $('officer-modal').onclick = (e) => { if (e.target === $('officer-modal')) closeOfficerModal(); };
    $('officer-form').onsubmit = async (e) => {
      e.preventDefault();
      const subBtn = e.target.querySelector('button[type="submit"]');
      if (subBtn.disabled) return;
      const pass = $('officer-pass-input').value.trim();
      if (!pass) return;
      subBtn.disabled = true;
      subBtn.textContent = '확인 중…';
      try {
        await apiCall('verifyOfficer', { officerPass: pass });
        state.officerPass = pass;
        state.isOfficer = true;
        safeLsSet(STORAGE.OFFICER, pass);
        const cb = state.pendingOfficerCallback;
        closeOfficerModal();
        toast('임원 모드가 켜졌습니다.');
        if (cb) cb();
        else render();
      } catch (err) {
        toast(err.message || '임원 암호가 맞지 않습니다.');
      } finally {
        subBtn.disabled = false;
        subBtn.textContent = '확인';
      }
    };
  }

  function boot() {
    initEntryKey();
    state.me = safeLsGet(STORAGE.ME);
    state.officerPass = safeLsGet(STORAGE.OFFICER);
    bindGlobalChrome();

    window.addEventListener('hashchange', () => {
      const k = readKeyFromHash();
      if (k && k !== state.entryKey) {
        state.entryKey = k;
        safeLsSet(STORAGE.KEY, k);
        state.subview = null;
        syncBootstrap(false);
      }
    });

    // 실제 배포 모드에서 입장키가 없으면 입력 화면
    if (!state.demoMode && !state.entryKey) {
      state.subview = 'entryGate';
      render();
      return;
    }

    // SWR: 캐시된 자료를 0ms로 먼저 띄우고 백그라운드 갱신
    if (!state.demoMode) {
      const cached = safeLsGet(STORAGE.CACHE);
      if (cached) {
        try {
          state.data = JSON.parse(cached);
          state.syncText = '이전 자료 · 갱신 중';
          if (!state.me) state.subview = 'pickMember';
          render();
        } catch (_) {}
      }
    }

    syncBootstrap(false);
  }

  boot();
})();
