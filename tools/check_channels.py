"""Run against the rendered static files, without JavaScript or external requests."""
import json, pathlib, re, subprocess
root=pathlib.Path(__file__).resolve().parents[1]
old=subprocess.check_output(['git','show','7278bb1:index.html'],cwd=root).decode()
page=(root/'index.html').read_text()
buttons=lambda s:re.findall(r'<a class="channel".*?</a>',s)
assert len(buttons(page))==2 and buttons(page)==buttons(old)
assert page.index('class="follow"')<page.index('id="social-channels"')<page.index('<footer id="contact">')
assert old[old.index('<footer'):]==page[page.index('<footer'):]
# Reconstruct the original markup except for the dedicated invitation and navigation link.
assert page.count('class="lab-nav"')==1 and page.count('class="lab-invite"')==1
body=page[page.index('<body'):page.index('  <!-- channels -->')]
body=body.replace('<a class="lab-nav" href="./lab/">현장연구소</a>','')
body=re.sub(r'<aside class="lab-invite".*?</aside>\n    ','',body,flags=re.S)
assert body==old[old.index('<body'):old.index('  </main>\n  <footer')]
data=json.loads((root/'channels.json').read_text())
schema=re.findall(r'<script type="application/ld\+json">(.*?)</script>',page,re.S)
assert len(schema)==1
org=json.loads(schema[0])
assert org['sameAs']==list(data.values()) and org['url']=='https://frolymo.com/'
assert set(org)=={'@context','@type','@id','name','alternateName','url','logo','sameAs'}
assert (root/org['logo'].split('.com/')[1]).is_file()
links=re.findall(r'<a class="social-link" href="(https://[^"]+)" target="_blank" rel="noopener noreferrer" aria-label="([^"]+)"',page)
assert [u for u,label in links]==list(data.values())[1:]
assert len(set(data.values()))==4 and all('새 창' in label for u,label in links)
assert all((root/src).is_file() for src in re.findall(r'src="\./(assets/social/[^"]+)"',page))
print('PASS • 2 original buttons, header, main, footer, 3 direct links, organization, logo, local assets')
