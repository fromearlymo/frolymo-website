const categories = ['공수 기록', '급여·정산', '앱 사용', '현장 생활', '기타'];
const statuses = ['접수', '검토 중', '개선 예정', '반영 완료', '보류'];
const messages = {
  like_login:'로그인 시간이 끝났습니다. 좋아요를 다시 누르고 이메일을 확인해 주세요.',
  like_input:'이메일 주소와 좋아요 이용 동의를 확인해 주세요.',
  gift_denied:'신청 상태가 달라졌습니다. 같은 이메일로 다시 인증해 확인해 주세요.',
  event_closed: '지금은 이벤트 의견을 접수하지 않습니다. 참여 선택을 해제하면 일반 의견을 보낼 수 있어요.',
  event_input: '이메일 주소와 이벤트 정보 이용 동의를 확인해 주세요.',
  event_auth: '이메일을 인증한 뒤 15분 안에 보내 주세요. 인증 시간이 지났다면 다시 인증해 주세요.',
  cooldown: '가장 최근에 받은 번호를 확인해 주세요. 재발송은 90초가 지난 뒤 가능합니다.',
  mail_limit: '지금은 인증번호를 더 보낼 수 없습니다. 나중에 다시 시도하거나 이벤트 선택을 해제하고 일반 의견을 보내 주세요.',
  mail_failed: '인증 처리를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  code_invalid: '인증번호가 다르거나 만료됐습니다. 가장 최근에 받은 번호를 확인해 주세요.',
  nickname: '이미 사용 중이거나 쓸 수 없는 별명입니다. 본명과 연락처를 빼고 다른 별명을 써 주세요.',
  category: '의견을 남길 주제를 하나 골라 주세요.',
  length: '앞뒤 공백을 빼고 5자에서 800자 사이로 적어 주세요.',
  consent: '의견을 보내려면 수집·이용과 익명 공개에 동의해 주세요.',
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
  return data.consent === true && data.publicConsent === true ? '' : 'consent';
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
      consent:true, publicConsent:true, notice:'public-v2', website:''
    };
    if (data.event) {
      const {token,nickname,consent}=data.event;
      if(consent!==true || !token || !nickname)throw new Error('event_auth');
      fields.event={token,nickname,consent:true};
    }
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
      if(fields.event && !/^FL-[0-9A-F]{12}$/.test(result.number||''))throw new Error('uncertain');
      previous=null;
      return {id,createdAt:result.createdAt,...(fields.event?{number:result.number}:{})};
    } finally {
      busy = false;
    }
  };
}

export async function readPublic(url, fetcher = fetch, onEvent = () => {},before = '') {
  if (!endpointUrl({url})) throw new Error('unavailable');
  const result = await requestJson(fetcher, url + '?action=public' + (before ? '&before='+encodeURIComponent(before) : ''));
  if (result?.error === 'cursor') throw new Error('cursor');
  if (result?.more && (!/^[0-9a-f-]{36}$/.test(result.next||'') || before===result.next)) throw new Error('cursor');
  if (result?.ok !== true || !Array.isArray(result.items)) throw new Error('unavailable');
  const rows = [];
  for (const item of result.items) {
    if (!item || !categories.includes(item.category) || !statuses.includes(item.status)) continue;
    const {category, status, updatedAt, summary, reply = ''} = item;
    if (typeof summary !== 'string' || !summary.trim() || typeof reply !== 'string') continue;
    if (hasPersonalData(summary) || hasPersonalData(reply) || !koreanDate(updatedAt)) continue;
    rows.push({id:typeof item.id==="string"&&/^[0-9a-f-]{36}$/.test(item.id)?item.id:null, category, status, updatedAt, summary:summary.trim(), reply:reply.trim()});
  }
  if (result.items.length && !rows.length) throw new Error('unavailable');
  onEvent(result.event, url, result);
  return rows;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

// A screenshot is eligible only after review and only for its own completed answer.
// No visitor-provided filenames, links, attachments or free-text image matching.
const verifiedScreens = new Map([
  ['guide-pay', ['../assets/guide/guide-11-hide-income.webp', '공수 12.5는 보이고 예상 금액은 가려진 홈 화면', '단가 가리기 숨기기 금액 가리기 금액 숨김 눈 아이콘']],
  ['guide-daily', ['./screens/daily.png', '공수 기록하기에서 일비 15,000원과 계좌이체를 선택한 화면', '일비 등록 계좌이체 현금 수령 지급']],
  ['guide-tax', ['../assets/guide/guide-income-2027.png', '홈에서 세후로 보기를 선택해 공제 후 예상 금액을 확인하는 화면', '세금 세전 세후 공제액 실수령액 예상급여 4대보험']],
  ['guide-year', ['../assets/guide/guide-yearly-2027.png', '1월부터 12월까지 일한 날이 월별로 채워진 연도별 공수 통계', '일년 1년 12개월 열두달 연간 연도별 벽돌달력 근무일']],
  ['guide-weather', ['../assets/guide/guide-13-weather-detail.webp', '현장 날씨에 지역과 시간별 예보, 7일 예보가 표시된 화면', '기상 비 강수량 기온 일기예보 주간날씨']]
]);
const compactSearch = text => text.normalize('NFKC').toLowerCase().replace(/[\s·.,‘’“”!?-]/gu,'');
function addAppView(article,row) {
  const screen = row.status==='반영 완료' && verifiedScreens.get(row.id);
  article.dataset.lookup = compactSearch([row.category,row.summary,row.reply,screen ? screen[2] : ''].join(' '));
  if(!screen)return;
  const [path,alt] = screen;
  const details = document.createElement('details');
  details.className = 'app-view';
  const summary = element('summary','실제 화면 보기');
  summary.setAttribute('aria-label', row.category+' 실제 화면 보기');
  details.append(summary);
  details.addEventListener('toggle',()=>{
    summary.textContent=details.open?'실제 화면 접기':'실제 화면 보기';
    summary.setAttribute('aria-label',row.category+' '+summary.textContent);
    if(!details.open || details.querySelector('figure'))return;
    const figure=document.createElement('figure');
    const caption=element('figcaption','앱 테스트 화면입니다. 금액과 현장 정보는 예시입니다.');
    const link=element('a','원본 크기로 보기 ↗');
    link.href=path;link.target='_blank';link.rel='noopener noreferrer';
    const img=document.createElement('img');
    img.alt=alt;img.decoding='async';
    img.addEventListener('error',()=>{
      link.remove();
      caption.textContent='화면을 불러오지 못했어요. 위 답변에서 사용 방법을 확인해 주세요.';
    },{once:true});
    link.prepend(img);figure.append(caption,link);details.append(figure);img.src=path;
  });
  article.append(details);
}


function publicArticle(row) {
  const article = document.createElement('article');
  article.className = 'lab-entry';
  const header = document.createElement('header');
  article.dataset.status = row.status;
  header.append(element('strong',row.status),element('span',row.category));
  if (row.updatedAt) {
    const time = element('time', koreanDate(row.updatedAt));
    time.dateTime = row.updatedAt;
    header.append(time);
  }
  article.append(header, element('h3',row.summary));
  if (row.reply) {
    const reply = document.createElement('p');
    reply.append(element('b','프롤리모 답변'), element('span',row.reply));
    article.append(reply);
  }
  addAppView(article,row);
  return article;
}


// Previously answered feedback. Keep original like keys, without inventing dates or event entries.
const previousFeedback = [
  ['guide-pay','금액 숨기기','“우리 그날 몇 공수 했지?” 하고 같이 보는데, 제 단가까지 보이네요 ㅎㅎ',
    '홈에서 ‘금액 숨기기’를 눌러 보세요. 공수는 그대로 보이고 금액은 가려져요. 혼자 보실 땐 ‘금액 보이기’를 누르시면 돼요.'],
  ['guide-daily','일비 등록','어제 일비는 이체로, 오늘은 현금으로 만 원 받았는데요. 하루씩 따로 적을 수 있나요?',
    '공수 기록에서 ‘일비 등록’을 누르세요. 그날 받은 금액을 입력하고 현금이나 이체를 고르면 돼요. 저장하면 달력에 ‘일비’가 표시돼요. 일비는 이 기기에 따로 기록하고 급여 합계에는 더하지 않아요.'],
  ['guide-tax','세후 예상액','세금 떼고 나면 얼마쯤 들어올까요?',
    '홈에서 ‘세후로 보기’를 체크해 보세요. ‘공제율’에서 내 조건에 맞게 조정할 수 있어요. 2027년 4대보험 간편 예상 공제율은 약 9.9947%예요. 모두 가입한 경우로, 소득세와 지방소득세는 별도예요. 실제 공제액은 가입 조건과 신고 금액에 따라 달라져요.'],
  ['guide-year','벽돌 달력','한 달씩 넘기다 보니 작년 여름까지 한참 걸리네요. 1월부터 12월까지 일한 날을 한눈에 볼 순 없나요?',
    '그래서 만든 게 벽돌 달력이에요. 홈에서 ‘월·연간 공수 통계’를 열고 ‘연도별’을 선택하세요. 일한 날이 벽돌처럼 채워져요. 궁금한 달을 누르면 그달 기록도 볼 수 있어요.'],
  ['guide-weather','현장 날씨','집 쪽은 맑은데 현장 쪽은 비 온다네요. 출근 전에 현장 날씨도 보고 싶습니다.',
    '홈에서 날씨를 눌러 ‘현장 날씨’를 열어 보세요. 표시된 지역이 오늘 가는 현장과 맞는지 먼저 확인하고 예보를 보시면 돼요. 날씨를 새로 불러올 때는 인터넷 연결이 필요해요.']
];
function reactions(get) {
  const dialog=get('like-auth'), msg=get('like-message'), email=get('like-email'),code=get('like-code'),agree=get('like-consent');
  const buttons=new Map();
  let url='',enabled=false,counts={},mine=new Set(),token='',pending='',busy=false,expiry;
  function note(s){get('reaction-note').textContent=s;}
  function redraw(){
    for(const [id,button] of buttons) {
      const active=mine.has(id), count=counts[id];
      button.setAttribute('aria-pressed',String(active));button.disabled=!enabled||busy;
      button.querySelector('span').textContent=(active?'좋아요 취소':'좋아요')+(Number.isSafeInteger(count)?' '+count:'');
      button.title=enabled?'이메일 한 개당 한 번씩 표시할 수 있어요.':'현재 좋아요를 이용할 수 없습니다.';
    }
    get('like-account').hidden=!token;
  }
  function forget(){token='';mine.clear();clearTimeout(expiry);redraw();}
  async function send(action,data){
    const result=await requestJson(fetch,url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action,...data})});
    if(result?.ok!==true)throw new Error(result?.error||'unavailable');
    return result;
  }
  async function run(fn){
    if(busy)return;
    busy=true;redraw();get('like-send').disabled=get('like-verify').disabled=true;msg.textContent='';
    try{await fn();}
    catch(e){
      if(e.message==='like_login')forget();
      const hint=e.message==='mail_limit'?'무료 발송 한도에 도달했어요. 일반 의견은 계속 보낼 수 있어요.':messages[e.message]||'처리 결과를 확인하지 못했어요. 나중에 다시 확인해 주세요.';
      if(dialog.open)msg.textContent=hint;else note(hint);
    }finally{busy=false;get('like-send').disabled=get('like-verify').disabled=false;redraw();}
  }
  async function vote(target,on){
    const out=await send('likeSet',{target,on,token});
    if(!Number.isSafeInteger(out.count)||out.count<0||out.on!==on)throw new Error();
    counts[target]=out.count;
    if(on)mine.add(target);else mine.delete(target);
    note(on?'좋아요를 표시했어요.':'좋아요를 취소했어요.');
  }
  function ask(id){
    if(!enabled||busy)return;
    if(token)return run(()=>vote(id,!mine.has(id)));
    pending=id;
    email.value=code.value=msg.textContent='';agree.checked=false;
    get('like-pin').hidden=true;get('like-data').open=false;dialog.showModal();dialog.scrollTop=0;email.focus({preventScroll:true});
  }
  function attach(article,id){
    if(!id || !enabled)return;
    const b=element('button','');b.type='button';b.className='react';b.dataset.target=id;
    const ns='http://www.w3.org/2000/svg',heart=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    heart.setAttribute('viewBox','0 0 24 24');heart.setAttribute('aria-hidden','true');
    p.setAttribute('d','M12 21C8 17.5 2 13.5 2 8.4A5.4 5.4 0 0 1 12 5.2 5.4 5.4 0 0 1 22 8.4C22 13.5 16 17.5 12 21Z');
    heart.append(p);b.append(heart,element('span','좋아요'));b.onclick=()=>ask(id);
    buttons.set(id,b);article.append(b);redraw();
  }
  get('like-close').onclick=()=>dialog.close();
  dialog.onclose=()=>{email.value=code.value='';agree.checked=false;pending='';};
  email.oninput=()=>{code.value='';get('like-pin').hidden=true;};
  get('like-send').onclick=()=>run(async()=>{
    if(!agree.checked || !email.value.trim() || !email.validity.valid)throw new Error('like_input');
    email.readOnly=true;
    try{
      await send('likeCode',{website:'',consent:true,email:email.value.trim()});
      if(!dialog.open)return;
      get('like-pin').hidden=false;msg.textContent='메일로 받은 여섯 자리를 10분 안에 입력해 주세요.';code.focus();
    }finally{email.readOnly=false;}
  });
  get('like-verify').onclick=()=>run(async()=>{
    if(!agree.checked)throw new Error('like_input');
    if(!/^\d{6}$/.test(code.value))throw new Error('code_invalid');
    const id=pending;
    const r=await send('likeVerify',{website:'',consent:true,email:email.value.trim(),code:code.value});
    if(!dialog.open||!agree.checked||!r.token||!Array.isArray(r.mine))return;
    token=r.token;mine=new Set(r.mine);
    clearTimeout(expiry);expiry=setTimeout(()=>{forget();note('로그인 시간이 끝났습니다.');},3600000);
    dialog.close();if(id&&!mine.has(id))await vote(id,true);else note('이미 좋아요를 누른 항목이에요.');
  });
  get('like-logout').onclick=()=>run(async()=>{const t=token;forget();await send('likeLogout',{token:t});note('로그아웃했습니다.');});
  get('like-clear').onclick=()=>run(async()=>{
    if(!confirm('이 이메일로 표시한 좋아요를 모두 취소할까요?'))return;
    await send('likeClear',{token,confirmed:true});
    for(const id of mine)if(counts[id]>0)counts[id]--;
    mine.clear();note('이 이메일의 좋아요를 모두 지웠어요.');
  });
  window.addEventListener('pagehide',()=>{forget();if(dialog.open)dialog.close();});
  return {attach,configure(endpoint,data,append=false){
    if(!append)buttons.clear();
    url=endpoint;enabled=data?.login===true;
    counts=append?{...counts,...(data?.likes||{})}:data?.likes||{};
    get('reaction-help').hidden=!enabled;
    if(!enabled)get('reaction-note').textContent='';

    redraw();
  }};
}

function annualEvent(get) {
  const opt=get('event-opt'), box=get('event-fields'), agree=get('event-consent');
  const email=get('event-email'), code=get('event-code'), name=get('event-name');
  const sendCode=get('event-send'), check=get('event-check'), feedback=get('event-feedback');
  let url='', state='preparing', identity=null, busy=false, timer=null;
  let activeCycle='';
  function cleanGift(){
    for(const f of ['gift-name','gift-phone','gift-place'])get(f).value='';
    get('gift-consent').checked=false;
    get('gift-panel').hidden=get('gift-address').hidden=get('gift-received').hidden=true;
    get('gift-status').textContent='';
  }
  function displayGift(r){
    cleanGift();
    const gift=r.gift;
    if(!gift||!identity||state!=='closed'||![1,2,3].includes(gift.rank))return;
    const sentence={open:'선물 받을 주소를 입력해 주세요.',claimed:'배송지를 접수했습니다. 발송 전까지 다시 입력해 수정할 수 있어요.',sent:'선물을 발송했습니다. 실제로 받으신 뒤 수령을 확인해 주세요.',received:'선물을 받으셨군요. 현장을 더 편하게 만드는 데 함께해 주셔서 고맙습니다.'};
    if(!Object.hasOwn(sentence,gift.state))return;
    get('gift-title').textContent=gift.rank+'위 · 선물 수령';
    get('gift-status').textContent=sentence[gift.state];
    get('gift-panel').hidden=false;
    get('gift-address').hidden=!['open','claimed'].includes(gift.state);
    get('gift-claim').textContent=gift.state==='claimed'?'배송지 변경':'선물 받기 신청';
    get('gift-received').hidden=gift.state!=='sent';
  }
  function finishGift(text){
    clearIdentity();say(text);feedback.focus();
  }
  get('gift-claim').onclick=async()=>{
    if(!identity || busy || get('gift-address').hidden)return;
    const person=get('gift-name').value.trim(),phone=get('gift-phone').value.replace(/[ -]/g,''),addr=get('gift-place').value.trim();
    if(!get('gift-consent').checked)return say('배송 정보 수집과 이용에 동의해 주세요.',true);
    if(!/^[가-힣a-zA-Z .·-]{2,28}$/.test(person)||!/^01[016789][0-9]{7,8}$/.test(phone)||
       addr.length<5||addr.length>95||/[<>\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202f\ufeff]/.test(addr))
      return say('받는 분, 휴대폰 번호, 상세 주소를 확인해 주세요.',true);
    const sender=identity;
    const bytes=new TextEncoder().encode(JSON.stringify(['delivery-1',activeCycle,sender.number,person,phone,addr]));
    if(bytes.length>446)return say('주소를 조금 더 짧게 적어 주세요.',true);
    get('gift-claim').disabled=true;
    try{
      const config=await requestJson(fetch,'./delivery-key.json');
      const key=await crypto.subtle.importKey('spki',Uint8Array.from(atob(config.spki),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
      if(key.algorithm.modulusLength!==4096)throw new Error();
      const encrypted=await crypto.subtle.encrypt({name:'RSA-OAEP'},key,bytes);
      if(sender!==identity||!get('gift-consent').checked||!agree.checked)return;
      await post('eventClaim',{token:sender.token,box:btoa(String.fromCharCode(...new Uint8Array(encrypted)))},
        ()=>finishGift('배송지 접수가 끝났습니다. 같은 이메일로 다시 인증하면 발송 여부를 확인할 수 있어요.'));
    }catch{say('안전한 배송지 접수를 준비하고 있어요. 정보는 전송되지 않았습니다.',true);}
    finally{get('gift-claim').disabled=false;}
  };
  get('gift-received').onclick=()=>{
    if(identity && !get('gift-received').hidden && confirm('선물을 직접 받으셨나요?'))
      post('eventReceived',{token:identity.token,confirmed:true},()=>finishGift('수령 확인을 마쳤습니다. 함께해 주셔서 고맙습니다.'));
  };
  box.addEventListener('keydown',e=>{
    if(e.key==='Enter' && e.target.tagName==='INPUT'){
      e.preventDefault();
      if(e.target===email)sendCode.click();
      if(e.target===code)check.click();
    }
  });
  window.addEventListener('pagehide',reset);

  function say(text='',error=false) {
    feedback.textContent=text;
    feedback.classList.toggle('bad',error);
    feedback.hidden=!text;
    if(error)feedback.focus();
  }
  function clearIdentity() {
    cleanGift();
    identity=null;
    clearInterval(timer);
    sendCode.disabled=false;
    sendCode.textContent='인증번호 받기';
    email.value=code.value=name.value='';
    name.readOnly=false;
    get('event-code-row').hidden=get('event-identity').hidden=true;
    get('event-auth').hidden=false;
    get('event-me').textContent='';
    say();
  }
  function reset() {
    clearIdentity();
    opt.checked=agree.checked=false;
    opt.setAttribute('aria-expanded','false');
    box.hidden=box.disabled=true;
  }
  opt.addEventListener('change',()=>{
    if(!opt.checked)return reset();
    box.hidden=box.disabled=false;
    opt.setAttribute('aria-expanded','true');
  });
  agree.addEventListener('change',()=>{if(!agree.checked)clearIdentity();});
  get('event-reset').addEventListener('click',()=>{clearIdentity();email.focus();});
  email.addEventListener('input',()=>{code.value='';get('event-code-row').hidden=true;say();});
  function cooldown() {
    const until=Date.now()+90000;
    clearInterval(timer);
    const step=()=>{
      const left=Math.max(0,Math.ceil((until-Date.now())/1000));
      sendCode.disabled=left>0;
      sendCode.textContent=left?'다시 받기 '+left+'초':'인증번호 다시 받기';
      if(!left)clearInterval(timer);
    };
    step();timer=setInterval(step,1000);
  }
  async function post(action, extra, done) {
    if(busy || !url || !opt.checked)return;
    if(!agree.checked){say('이벤트 정보 이용 안내를 확인하고 동의해 주세요.',true);return;}
    if(get('website').value)return;
    busy=true;
    opt.disabled=box.disabled=true;
    try {
      const r=await requestJson(fetch,url,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({action,website:'',consent:true,...extra})});
      if(r?.ok!==true)throw new Error(r?.error||'mail_failed');
      await done(r);
    } catch(e) {
      const error=Object.hasOwn(messages,e.message)?messages[e.message]:messages.mail_failed;
      say(error,true);
    } finally {
      opt.disabled=false;box.disabled=!opt.checked;busy=false;
    }
  }
  sendCode.addEventListener('click',async()=>{
    if(!email.value || !email.validity.valid){say('인증번호를 받을 이메일 주소를 확인해 주세요.',true);return;}
    await post('eventCode',{email:email.value.trim()},()=>{
      code.value='';get('event-code-row').hidden=false;
      cooldown();say('이메일로 보낸 6자리 번호를 10분 안에 입력해 주세요.');
    });
    if(!get('event-code-row').hidden)code.focus();
  });
  check.addEventListener('click',async()=>{
    if(!/^\d{6}$/.test(code.value)){say('인증번호 6자리를 입력해 주세요.',true);return;}
    await post('eventVerify',{email:email.value.trim(),code:code.value},r=>{
      if(typeof r.token!=='string' || !/^[a-f0-9-]{36}$/.test(r.token))throw new Error('event_auth');
      const hasMember=typeof r.number==='string' && /^FL-[0-9A-F]{12}$/.test(r.number) && typeof r.nickname==='string';
      clearIdentity();
      identity={token:r.token,number:r.number};
      get('event-auth').hidden=true;
      get('event-identity').hidden=false;
      get('nickname-row').hidden=state!=='active';
      if(hasMember){
        name.value=r.nickname;name.readOnly=true;
        get('event-me').textContent=r.nickname+' · 참여번호 '+r.number+
          (Number.isSafeInteger(r.score)&&r.score>=0?' · '+r.score+'점':'');
      }
      if(hasMember)displayGift(r);
      if(state!=='active')say(get('gift-panel').hidden?'이 이메일은 이번 선물 대상에 포함되지 않았어요.':'아래에서 선물 수령 방법을 확인해 주세요.');
      else say(hasMember?'같은 참여번호로 의견을 보낼 수 있습니다.':'인증됐습니다. 별명을 정해 의견을 보내면 참여번호가 발급됩니다.');
    });
    if(identity&&!name.readOnly&&state==='active')name.focus();
  });
  function show(event,endpoint) {
    if(!event || !['active','closed'].includes(event.state) || !koreanDate(event.start) ||
       !koreanDate(event.lastDay) || !Array.isArray(event.leaders) || !globalThis.crypto?.randomUUID) {
      if (state!=='preparing') {
        reset();state='preparing';url=activeCycle='';
        get('event-ranks').hidden=get('event-choice').hidden=true;
        get('event-ranks').after(get('event-choice'));
        get('event-board').replaceChildren();
        get('event-state').textContent='준비 중';
        get('event-lead').textContent='다음 이벤트를 준비하고 있어요.';
        get('event-period').textContent='지금 보내는 의견은 집계하지 않습니다.';
      }
      return;
    }
    if(state!==event.state || activeCycle!==event.start)reset();
    state=event.state;url=endpoint;activeCycle=event.start;
    const active=state==='active';
    get('event-state').textContent=active?'진행 중':'접수 종료';
    get('event-lead').textContent=active?'의견이 가장 많이 반영된 세 분께 매년 선물 패키지를 드립니다.':'이번 회차의 의견 집계가 끝났습니다.';
    get('event-period').textContent='집계 기간 · '+koreanDate(event.start)+' ~ '+koreanDate(event.lastDay)+' (한국 시간)';
    get('rank-title').textContent=active?'현재 순위':event.finalized?'최종 선정 결과':'마감 집계 · 최종 확인 전';
    const board=get('event-board');board.replaceChildren();
    for(const r of event.leaders.slice(0,3)){
      if(!r || typeof r.nickname!=='string' || !/^[가-힣A-Za-z][가-힣A-Za-z0-9]{1,11}$/.test(r.nickname) ||
         !Number.isSafeInteger(r.score) || r.score<1)continue;
      const li=element('li','');
      li.append(element('strong',(r.rank||board.children.length+1)+'위'),element('span',r.nickname),element('b',r.score+'점'));
      board.append(li);
    }
    get('event-empty').hidden=board.children.length>0;
    const choice=get('event-choice'),ranks=get('event-ranks');
    const award=!active && event.finalized===true;
    ranks.hidden=false;
    get('event-jump').hidden=!active;
    // Only open applications belong in the opinion form. Prize collection stays with results.
    if(active){
      if(choice.parentNode!==get('fields'))get('error').before(choice);
    }else if(choice.parentNode!==ranks.parentNode){
      ranks.after(choice);
    }
    choice.hidden=!active&&!award;
    opt.disabled=choice.hidden||busy;
    if(award){
      get('event-choice-title').textContent='당첨 확인 · 선물 신청';
      get('event-help').textContent='참여한 이메일로 인증하세요. 선정된 분만 배송 정보를 입력할 수 있어요.';
      get('event-period').textContent+=' · 선물 신청 및 수령 확인은 '+koreanDate(event.claimEnd)+'까지';
    }else if(active){
      get('event-choice-title').textContent='현장을 바꾼 한마디에 참여합니다.';
      get('event-help').textContent='참여하지 않아도 로그인 없이 의견을 보낼 수 있어요.';
    }
  }
  function entry() {
    if(!opt.checked||state!=='active')return null;
    if(busy || !agree.checked || !identity)throw new Error('event_auth');
    const nickname=name.value.trim();
    if(!/^[가-힣A-Za-z][가-힣A-Za-z0-9]{1,11}$/.test(nickname))throw new Error('nickname');
    return {consent:true,nickname,token:identity.token};
  }
  return {show,entry,reset,isBusy:()=>busy};
}


async function startLab() {
  const art = document.querySelector('.lab-art');
  if (art) {
    const hideBrokenArt = () => { art.hidden = true; };
    art.addEventListener('error', hideBrokenArt, { once: true });
    if (art.complete && !art.naturalWidth) hideBrokenArt();
  }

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
  const annual = annualEvent(get);
  const likes = reactions(get);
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
    if (!send || pending || form.hidden || annual.isBusy()) return;
    clearError();
    const data = {
      category:form.elements.category.value, text:text.value, consent:get('consent').checked,
      publicConsent:get('consent').checked, website:get('website').value
    };
    const problem = validateOpinion(data);
    if (problem) return warn(problem);
    try { data.event=annual.entry(); } catch (caught) { return warn(caught.message); }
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
    get('received-privacy').textContent = '주제와 접수 상태가 익명으로 올라갑니다. 원문과 접수번호는 공개되지 않아요.';
    get('received-event').hidden=!result.number;
    get('received-event').textContent=result.number?'참여번호 '+result.number:'';
    annual.reset();
    form.reset();
    count();
    form.hidden = true;
    get('write-title').hidden=true;
    get('write').setAttribute('aria-labelledby','receipt-title');
    get('receipt-info').open=false;
    receipt.hidden = false;
    receipt.focus();
    void refresh();
  });

  function reopenForm() {
    get('write-title').hidden=false;
    get('write').setAttribute('aria-labelledby','write-title');
    get('receipt-info').open=false;
    receipt.hidden = true;
    get('received-id').textContent = '';
    get('received-event').textContent='';
    get('received-date').textContent = '';
    get('received-privacy').textContent = '';
    form.hidden = false;
    get('write-title').focus();
  }
  get('another').addEventListener('click',reopenForm);
  get('event-jump').addEventListener('click',()=>{if(receipt.hidden===false)reopenForm();});

  const more=get('load-more'), pageStatus=get('page-status');
  let next='',busyList=false,generation=0,observer,localTail=[];
  const search=get('feature-search'), reset=get('feature-reset'), countLabel=get('feature-count');
  const shortcuts=[...document.querySelectorAll('.feature-terms button')];
  const earlier=previousFeedback.map(([id,category,summary,reply])=>({id,category,summary,reply,status:'반영 완료'}));
  const seen=new Set();
  let remaining=0, failedPage=false, searching=false;
  const query=()=>compactSearch(search.value);
  function filterAnswers(){
    const word=query();
    reset.hidden=!search.value;
    for(const button of shortcuts)button.setAttribute('aria-pressed',String(compactSearch(button.textContent)===word));
    let found=0;
    for(const article of list.children){
      article.hidden=word ? !article.dataset.lookup.includes(word) : !!next && article.hasAttribute('data-earlier');
      if(!article.hidden)found++;
    }
    countLabel.textContent=!word?'':found?'검색 결과 '+found+'건'+(next?' · 불러온 의견 기준':''):
      next||busyList?'불러온 의견에는 해당 단어가 없어요.':'검색 결과가 없어요. 다른 단어로 찾아보세요.';
    if(!failedPage)more.textContent=word?'이전 의견 더 검색하기':'이전 의견 더 보기';
  }
  function loadMatches(){
    if(!query()||!next||busyList||failedPage||!remaining)return;
    remaining--;
    void refresh(true);
  }
  function searchChanged(){
    // Search is local. Fetch older public pages once, never send the query.
    observer?.disconnect();
    if(query()){
      if(!searching)remaining=5;
      searching=true;
      if(next)appendRows(earlier);
    }else{
      searching=false;
      remaining=0;
      if(next&&!busyList&&!failedPage)observer?.observe(more);
    }
    filterAnswers();
    loadMatches();
  }
  search.addEventListener('input',searchChanged);
  reset.addEventListener('click',()=>{search.value='';searchChanged();search.focus();});
  for(const button of shortcuts)button.addEventListener('click',()=>{
    search.value=button.getAttribute('aria-pressed')==='true'?'':button.textContent;
    searchChanged();
  });

  const config = await requestJson(fetch,'./endpoint.json').catch(() => null);
  const url = endpointUrl(config);
  if (!url) {
    connection.textContent = '지금은 의견 접수를 준비하고 있어요. 이 화면에서는 의견을 보낼 수 없습니다.';
    submit.textContent = '접수 준비 중';
    status.textContent = '최근 의견에 연결되지 않아 이전 답변만 보여 드립니다.';
    for(const row of earlier) list.append(publicArticle(row));
    filterAnswers();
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

  function appendRows(rows){
    const batch=document.createDocumentFragment();
    let first=null;
    for(const row of rows){
      const key=row.id||JSON.stringify([row.category,row.updatedAt,row.summary]);
      if(seen.has(key))continue;
      seen.add(key);
      const article=publicArticle(row);
      if(verifiedScreens.has(row.id))article.dataset.earlier='';
      if(!first && (!query()||article.dataset.lookup.includes(query())))first=article;
      likes.attach(article,row.id);
      batch.append(article);
    }
    list.insertBefore(batch,list.querySelector('[data-earlier]'));
    return first;
  }
  async function refresh(append=false,manual=false){
    if(append && (busyList||!next))return;
    const seq=++generation;
    busyList=true;
    observer?.disconnect();
    const before=append?next:'';
    reload.hidden=true;
    more.disabled=true;
    list.setAttribute('aria-busy','true');
    if(append)pageStatus.textContent='이전 의견을 불러오고 있어요.';
    else {status.textContent='공개 의견을 확인하고 있어요.';pageStatus.textContent='';}
    try{
      // The original receiver returns its entire list. Page that snapshot without refetching it.
      const fromSnapshot=before==='snapshot';
      let cursor='',legacy=fromSnapshot;
      const fetched=fromSnapshot?localTail:await readPublic(url,fetch,(event,endpoint,data)=>{
        if(seq!==generation)return;
        if(!append)annual.show(event,endpoint);
        likes.configure(endpoint,data,append);
        legacy=!Object.hasOwn(data,'more');
        cursor=data.more?data.next:'';
      },before);
      if(seq!==generation)return;
      const rows=legacy?fetched.slice(0,10):fetched;
      localTail=legacy?fetched.slice(10):[];
      if(localTail.length)cursor='snapshot';
      if(!append){list.replaceChildren();seen.clear();}
      if(cursor && cursor!=='snapshot' && cursor===before)throw new Error('cursor');
      next=cursor;
      failedPage=false;
      const first=appendRows(rows);
      if(!next||query())appendRows(earlier);
      filterAnswers();
      status.textContent=pageStatus.textContent='';
      more.hidden=!next;

      if(manual&&first){first.tabIndex=-1;first.focus({preventScroll:false});}
      if(next&&!query())observer?.observe(more);
    }catch(err){
      if(seq!==generation)return;
      failedPage=true;
      if(append && err.message!=='cursor'){
        pageStatus.textContent='이전 의견을 불러오지 못했어요. 버튼을 눌러 다시 시도해 주세요.';
        more.textContent='다시 불러오기';
      }else{
        appendRows(earlier);
        next='';more.hidden=true;pageStatus.textContent='';
        status.textContent=err.message==='cursor'?'목록이 바뀌었어요. 처음부터 다시 불러와 주세요.':'최근 의견을 불러오지 못해 확인 가능한 답변만 보여 드려요.';
        reload.hidden=false;
      }
    }finally{
      if(seq===generation){
        busyList=false;more.disabled=false;list.setAttribute('aria-busy','false');
        filterAnswers();
        loadMatches();
      }
    }
  }
  if('IntersectionObserver' in window){
    observer=new IntersectionObserver(entries=>{
      if(!query()&&!failedPage&&entries.some(e=>e.isIntersecting)&&document.activeElement!==more)void refresh(true);
    },{rootMargin:'0px 0px 220px 0px'});
  }
  more.addEventListener('click',()=>refresh(true,true));
  reload.addEventListener('click',()=>refresh());
  await refresh();
}

if (typeof document !== 'undefined') startLab();
