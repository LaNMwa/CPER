from pathlib import Path
root=Path(__file__).resolve().parents[1]
w=root/'web'
s=(w/'index.html').read_text()
s=s.replace('<link rel="stylesheet" href="style.css">','<style>'+ (w/'style.css').read_text()+'</style>')
s=s.replace('<script defer src="data/catalog.js"></script><script defer src="verdict.js"></script><script defer src="app.js"></script>','')
s=s.replace('</body>','<script>'+ (w/'data/catalog.js').read_text()+'\n'+(w/'verdict.js').read_text()+'\n'+(w/'app.js').read_text()+'</script></body>')
(root/'CPER-preview.html').write_text(s,encoding='utf8')
