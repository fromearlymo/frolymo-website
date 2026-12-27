const categories = ['공수 기록', '급여·정산', '앱 사용', '현장 생활', '기타'];
const statuses = ['접수', '검토 중', '개선 예정', '반영 완료', '보류'];
const messages = {
  category: '의견을 남길 주제를 하나 골라 주세요.',
  length: '앞뒤 공백을 빼고 5자에서 800자 사이로 적어 주세요.',
  consent: '의견을 보내려면 필수 이용 안내를 확인하고 동의해 주세요.',
  personal: '연락처나 개인을 알아볼 수 있는 정보는 지운 뒤 보내 주세요.',
  invalid: '입력 내용을 확인해 주세요. 주제와 의견이 모두 필요합니다.',
  busy: '지금은 접수가 몰리고 있어요. 잠시 후 같은 내용으로 다시 시도해 주세요.',
  quota: '현재 접수 한도에 도달했어요. 나중에 다시 시도해 주세요.',
  duplicate: '이미 사용한 접수번호입니다. 중복으로 접수하지 않았습니다.',
  unavailable: '지금은 의견을 받을 수 없어요. 잠시 후 다시 시도해 주세요.',
  uncertain: '서버에서 접수 여부를 확인하지 못했어요. 이 화면에서 같은 내용으로 다시 보내면 같은 번호로 확인합니다.'
};

export function endpointUrl(config) {
  const url = config?.url;
  return typeof url === 'string' && /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url) ? url : '';
}

// 눈에 띄는 연락처와 주민번호 패턴을 먼저 막습니다. 공개 전 운영자 검토도 필요합니다.
function hasPersonalData(value) {
  const normalized = value.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'');
  return /[^\s@]+@\S+\.\S+/.test(normalized) ||
    /(?:^|\D)(?:0|\+?82[\s.-]?0?)(?:1[016789]|2|[3-6][1-5]|70)[\s.)-]?\d{3,4}[\s.-]?\d{4}(?!\d)/.test(normalized) ||
    /(?:^|\D)\d{6}[\s-]?[1-8]\d{6}(?!\d)/.test(normalized);
}

export function validateOpinion(data) {
  if (data.website !== '') return 'invalid';
  if (!categories.includes(data.category)) return 'category';
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  const length = [...text].length;
  if (length < 5 || length > 800) return 'length';
  if (hasPersonalData(text)) return 'personal';
  return data.consent === true ? '' : 'consent';
}

export function koreanDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul', year:'numeric', month:'long', day:'numeric'});
}

async function requestJson(fetcher, url, init = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetcher(url, {
      credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store',
      signal:controller.signal, ...init
    });
    if (!response.ok) throw new Error('unavailable');
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

// 응답이 끊긴 경우에만 같은 탭에서 직전 요청의 번호를 재사용합니다.
export function createSender(url, fetcher = fetch) {
  let busy = false;
  let previous = null;
  return async function send(data) {
    if (busy) throw new Error('busy');
    if (!endpointUrl({url}) || !globalThis.crypto?.randomUUID) throw new Error('unavailable');
    const problem = validateOpinion(data);
    if (problem) throw new Error(problem);
    const fields = {
      action:'submit', category:data.category, text:data.text.trim(),
      consent:true, publicConsent:data.publicConsent === true, website:''
    };
    const signature = JSON.stringify(fields);
    const id = previous?.signature === signature ? previous.id : crypto.randomUUID();
    previous = {signature, id};
    busy = true;
    try {
      const result = await requestJson(fetcher, url, {
        method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({...fields,id})
      }).catch(() => { throw new Error('uncertain'); });
      if (result?.ok === false) {
        const code = Object.hasOwn(messages, result.error) ? result.error : 'unavailable';
        throw new Error(code);
      }
      if (result?.ok !== true || result.id !== id || !koreanDate(result.createdAt)) throw new Error('uncertain');
      previous = null;
      return {id, createdAt:result.createdAt};
    } finally {
      busy = false;
    }
  };
}

export async function readPublic(url, fetcher = fetch) {
  if (!endpointUrl({url})) throw new Error('unavailable');
  const result = await requestJson(fetcher, url + '?action=public');
  if (result?.ok !== true || !Array.isArray(result.items)) throw new Error('unavailable');
  const rows = [];
  for (const item of result.items) {
    if (!item || !categories.includes(item.category) || !statuses.includes(item.status)) continue;
    const {category, status, updatedAt, summary, reply = ''} = item;
    if (typeof summary !== 'string' || !summary.trim() || typeof reply !== 'string') continue;
    if (hasPersonalData(summary) || hasPersonalData(reply) || !koreanDate(updatedAt)) continue;
    rows.push({category, status, updatedAt, summary:summary.trim(), reply:reply.trim()});
  }
  if (result.items.length && !rows.length) throw new Error('unavailable');
  return rows;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function publicArticle(row) {
  const article = document.createElement('article');
  article.className = 'lab-entry';
  const header = document.createElement('header');
  const time = element('time', koreanDate(row.updatedAt));
  time.dateTime = row.updatedAt;
  header.append(element('strong',row.status), element('span',row.category), time);
  article.append(header, element('h3',row.summary));
  if (row.reply) {
    const reply = document.createElement('p');
    reply.append(element('b','프롤리모 답변'), element('span',row.reply));
    article.append(reply);
  }
  return article;
}

async function startLab() {
  const get = id => document.getElementById(id);
  const form = get('feedback');
  const text = get('opinion');
  const counter = get('counter');
  const fields = get('fields');
  const submit = get('submit-opinion');
  const error = get('error');
  const receipt = get('receipt');
  const connection = get('connection');
  const status = get('list-status');
  const reload = get('reload');
  const list = get('list');
  let send;
  let pending = false;
  let invalid;

  function count() {
    const length = [...text.value.trim()].length;
    counter.textContent = length + ' / 800자';
    counter.classList.toggle('lab-over',length > 800);
  }

  function clearError() {
    if (invalid) {
      invalid.removeAttribute('aria-invalid');
      invalid.removeAttribute('aria-errormessage');
      invalid = null;
    }
    error.hidden = true;
    error.textContent = '';
  }

  function warn(code) {
    error.hidden = false;
    error.textContent = messages[code] || messages.unavailable;
    if (code === 'category') invalid = form.elements.category[0];
    if (code === 'length' || code === 'personal') invalid = text;
    if (code === 'consent') invalid = get('consent');
    if (invalid) {
      invalid.setAttribute('aria-invalid','true');
      invalid.setAttribute('aria-errormessage','error');
    }
    (invalid || error).focus();
  }

  text.addEventListener('input',count);
  form.addEventListener('input',clearError);
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (!send || pending || form.hidden) return;
    clearError();
    const data = {
      category:form.elements.category.value, text:text.value, consent:get('consent').checked,
      publicConsent:get('public-consent').checked, website:get('website').value
    };
    const problem = validateOpinion(data);
    if (problem) return warn(problem);
    pending = true;
    fields.disabled = true;
    submit.disabled = true;
    submit.textContent = '보내는 중입니다…';
    form.setAttribute('aria-busy','true');
    let result;
    let failure;
    try {
      result = await send(data);
    } catch (caught) {
      failure = caught.message;
    } finally {
      pending = false;
      fields.disabled = false;
      submit.disabled = false;
      submit.textContent = '의견 보내기';
      form.removeAttribute('aria-busy');
    }
    if (!result) return warn(failure);
    get('received-id').textContent = result.id;
    get('received-date').textContent = koreanDate(result.createdAt);
    get('received-privacy').textContent = data.publicConsent
      ? '운영자가 검토한 익명 요약만 공개할 수 있습니다. 원문은 공개하지 않습니다.'
      : '이 의견은 비공개입니다. 원문과 요약 모두 공개하지 않습니다.';
    form.reset();
    count();
    form.hidden = true;
    receipt.hidden = false;
    receipt.focus();
  });

  get('another').addEventListener('click',() => {
    receipt.hidden = true;
    get('received-id').textContent = '';
    get('received-date').textContent = '';
    get('received-privacy').textContent = '';
    form.hidden = false;
    get('write-title').focus();
  });

  const config = await requestJson(fetch,'./endpoint.json').catch(() => null);
  const url = endpointUrl(config);
  if (!url) {
    connection.textContent = '지금은 의견 접수를 준비하고 있어요. 이 화면에서는 의견을 보낼 수 없습니다.';
    submit.textContent = '접수 준비 중';
    status.textContent = '아직 공개 목록에 연결되지 않았습니다.';
    return;
  }

  if (globalThis.crypto?.randomUUID) {
    send = createSender(url);
    fields.disabled = false;
    submit.disabled = false;
    connection.hidden = true;
    count();
  } else {
    connection.textContent = '이 브라우저에서는 접수번호를 만들 수 없어요. 최신 브라우저에서 공식 홈페이지를 열어 주세요.';
    submit.textContent = '의견을 보낼 수 없습니다';
  }

  async function refresh() {
    reload.hidden = true;
    status.textContent = '공개 의견을 확인하고 있어요.';
    try {
      const rows = await readPublic(url);
      list.replaceChildren(...rows.map(publicArticle));
      status.textContent = rows.length ? '' : '아직 공개된 의견이 없습니다.';
    } catch {
      status.textContent = '공개 의견을 불러오지 못했어요. 잠시 후 다시 확인해 주세요.';
      reload.hidden = false;
    }
  }
  reload.addEventListener('click',refresh);
  await refresh();
}

if (typeof document !== 'undefined') startLab();
