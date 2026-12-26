"""After editing channels.json, run python3 tools/render_channels.py before release."""
import json,re
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
root=Path(__file__).resolve().parents[1]
index=root/'index.html'
data=json.loads((root/'channels.json').read_text())
platforms=('youtube','band','threads','instagram')
if set(data)!=set(platforms):raise ValueError('채널 4개를 확인하세요.')
for key in platforms:
    u=urlsplit(data[key])
    if u.scheme!='https' or u.netloc not in {key+'.com','www.'+key+'.com'} and not (key=='band' and u.netloc in {'www.band.us','band.us'}) or not re.fullmatch(r'/@?[.\w/-]+',u.path) or u.query or u.fragment:
        raise ValueError('공식 HTTPS 프로필 주소를 확인하세요. '+key)
items=[('band','png','네이버 밴드','알아두면 좋은 현장 뉴스'),('threads','svg','스레드','현장 동료들과 나누는 일상'),('instagram','png','인스타그램','프롤리모가 만들어가는 이야기')]
schema={"@context":"https://schema.org","@type":"Organization","@id":"https://frolymo.com/#organization","name":"프롤리모","alternateName":"FROLYMO","url":"https://frolymo.com/","logo":"https://frolymo.com/assets/brand/apple-touch-icon-frolymo.png","sameAs":[data[k] for k in platforms]}
meta='  <!-- channel metadata -->\n  <link rel="stylesheet" href="./css/channels.css">\n  <script type="application/ld+json">\n'+json.dumps(schema,ensure_ascii=False,indent=2)+'\n  </script>\n  <!-- /channel metadata -->\n'
section=['  <!-- channels -->','    <section class="social wrap" id="social-channels" aria-labelledby="social-title">','      <h2 id="social-title">프롤리모와 함께해요</h2>','      <div class="social-links">']
for key,ext,title,note in items:
    section.extend([f'        <a class="social-link" href="{escape(data[key])}" target="_blank" rel="noopener noreferrer" aria-label="{title} · {note}, 새 창에서 열기">',f'          <img src="./assets/social/{key}.{ext}" alt="" width="44" height="44" loading="lazy" decoding="async">',f'          <span><strong>{title}</strong><span>{note}</span></span>','          <svg aria-hidden="true" focusable="false"><use href="#out"/></svg>','        </a>'])
section.extend(['      </div>','    </section>','  <!-- /channels -->',''])
s=index.read_text()
for name,block,target in [('channel metadata',meta,'</head>'),('channels','\n'.join(section),'  </main>\n  <footer')]:
    s=re.sub('  <!-- '+name+' -->.*?  <!-- /'+name+' -->\n','',s,flags=re.S)
    if s.count(target)!=1:raise ValueError('홈페이지 구조 변경 확인')
    s=s.replace(target,block+target)
s,count=re.subn(r'(<a class="channel" href=")[^"]+(")',lambda m:m[1]+escape(data['youtube'])+m[2],s)
if count!=2:raise ValueError('구독 버튼 2개를 확인하세요.')
index.write_text(s)
