import fs from 'fs';
const r = (f) => fs.readFileSync(new URL('./src/' + f, import.meta.url), 'utf8');
// math + generator source is also embedded as a string: the page starts a worker from it
const genSrc = JSON.stringify(r('math.js') + '\n' + r('gen.js')).replace(/</g, '\\u003c');
const js = ['math.js', 'gen.js', 'shaders.js', 'renderer.js', 'ui.js'].map(r).join('\n') + '\nconst GEN_SRC = ' + genSrc + ';\n' + r('main.js');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crystal Cave Generator</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
${r('style.css')}</style>
</head>
<body>
${r('body.html')}
<script>
'use strict';
${js}
</script>
</body>
</html>
`;
fs.writeFileSync(new URL('./index.html', import.meta.url), html);
console.log('index.html', (html.length / 1024).toFixed(1) + ' KB');
