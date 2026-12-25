const API = 'https://gwddnlfkwkjnpitlfjkb.supabase.co/functions/v1/mobile';
const KEY = 'devforge-device-token';
const $ = (id) => document.getElementById(id);
const STATE = { ci_waiting: 'CI待ち', ci_failed: 'CI失敗', approval_waiting: '承認待ち' };
const REASON = { stopped: '停止中', not_approved: '未承認', approval_expired: '承認の期限切れ', head_changed: '承認後に変更あり', ci_failed: 'CI失敗', ci_waiting: 'CI待ち' };
const ERROR = {
  code: '登録コードが違うか、期限が切れています。',
  changed: '画面を開いたあとに変更がありました。内容を確かめてください。',
  stopped: '停止中のため承認できません。',
  network: '通信できませんでした。電波を確かめて、もう一度押してください。',
};
let data = null;
let confirming = null;
let focused = Number(new URLSearchParams(location.search).get('pr')) || null;

const token = () => localStorage.getItem(KEY);
function message(text) { $('message').textContent = text ?? ''; $('message').hidden = !text; }

async function call(body, deviceToken = token()) {
  let res;
  try {
    res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-device-token': deviceToken }, body: JSON.stringify(body) });
  } catch { throw new Error('network'); }
  const json = await res.json().catch(() => ({ error: 'server' }));
  if (!res.ok) throw new Error(json.error);
  return json;
}

function element(tag, text, className) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function card(pull) {
  const e = element('article');
  e.id = `pr-${pull.number}`;
  if (pull.number === focused) e.classList.add('focused');
  e.append(element('h2', `PR ${pull.number}: ${STATE[pull.state] ?? pull.state}`));
  e.append(element('p', pull.merge.ok ? 'マージできます（承認は1時間有効）' : `マージ不可: ${pull.merge.reasons.map((r) => REASON[r] ?? r).join('、')}`));
  e.append(element('p', `コミット ${pull.head_sha.slice(0, 7)}`, 'sub'));
  const link = element('a', 'GitHubで変更を見る', 'link');
  link.href = `https://github.com/${data.repo}/pull/${pull.number}`;
  link.target = '_blank';
  link.rel = 'noopener';
  e.append(link);
  if (pull.state === 'approval_waiting' && !pull.merge.ok && !data.stopped) {
    const asked = confirming === pull.head_sha;
    const b = element('button', asked ? 'もう一度押すと承認します' : '承認する', 'primary');
    b.dataset.pr = pull.number;
    b.onclick = () => {
      if (!asked) { confirming = pull.head_sha; render(); document.querySelector(`[data-pr="${pull.number}"]`)?.focus(); return; }
      confirming = null;
      act({ action: 'approve', number: pull.number, head_sha: pull.head_sha });
    };
    e.append(b);
  }
  return e;
}

async function render() {
  const paired = Boolean(token());
  $('pair').hidden = paired;
  $('work').hidden = !paired || !data;
  $('controls').hidden = !paired || !data;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('install-hint').hidden = standalone;
  $('run-state').textContent = !paired ? '未登録の端末' : !data ? '読み込み中' : data.stopped ? '■ 停止中' : '▶ 動作中';
  if (!data) return;
  $('stop').hidden = data.stopped;
  $('resume').hidden = !data.stopped;
  $('pulls').replaceChildren(...(data.pulls.length ? data.pulls.map(card) : [element('p', '確認が必要なPRはありません。')]));
  const sub = 'PushManager' in window && (await (await navigator.serviceWorker.ready).pushManager.getSubscription());
  $('notify').hidden = !('PushManager' in window) || Boolean(sub);
}

async function act(body) {
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach((b) => { b.disabled = true; });
  try {
    data = await call(body);
    message(null);
  } catch (error) {
    if (error.message === 'device') { localStorage.removeItem(KEY); data = null; }
    message(ERROR[error.message] ?? 'うまくいきませんでした。もう一度試してください。');
    if (error.message === 'changed') data = await call({ action: 'list' }).catch(() => data);
  }
  buttons.forEach((b) => { b.disabled = false; });
  await render();
}

async function open(number) {
  focused = number;
  await act({ action: 'list' });
  $(`pr-${number}`)?.scrollIntoView({ block: 'start' });
}

$('pair-form').onsubmit = async (event) => {
  event.preventDefault();
  const fresh = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try {
    await call({ action: 'pair', code: $('code').value }, fresh);
  } catch (error) {
    message(ERROR[error.message] ?? '登録できませんでした。もう一度試してください。');
    return;
  }
  localStorage.setItem(KEY, fresh);
  await act({ action: 'list' });
};
$('stop').onclick = () => act({ action: 'stop' });
$('resume').onclick = () => act({ action: 'resume' });
$('reload').onclick = () => act({ action: 'list' });
$('notify').onclick = async () => {
  if ((await Notification.requestPermission()) !== 'granted') { message('通知が許可されていません。設定アプリの「通知」で許可してください。'); return; }
  const key = Uint8Array.from(atob(data.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await act({ action: 'subscribe', subscription: subscription.toJSON() });
  } catch { message('通知を登録できませんでした。もう一度試してください。'); }
};
navigator.serviceWorker.addEventListener('message', (event) => { if (event.data?.pr) open(event.data.pr); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && token() && data) act({ action: 'list' }); });

await navigator.serviceWorker.register('sw.js');
if (token()) await (focused ? open(focused) : act({ action: 'list' })); else await render();
