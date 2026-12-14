// Produce an offline single-file build, retaining data attribution and license notices.
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const css=read('style.css').replace('data/classroom.png','data:image/png;base64,'+
  fs.readFileSync(path.join(__dirname,'data/classroom.png')).toString('base64'));
let html=read('index.html')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>'<script>'+read(src).replace(/<\/script/gi,'<\\/script')+'</script>');
const notices=read('DATA.md')+'\n'+read('vendor/three.LICENSE.txt');
html=html.replace('</body>',()=>'<!--\n'+notices.replaceAll('--','—')+'\n-->\n</body>');
fs.writeFileSync(path.join(__dirname,'FlyMath.html'),html);

