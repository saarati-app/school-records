'use strict';
// Hosted V5 has a single public install identity; the protected raw document
// remains owner-only and is never cached as a public app shell.
function apply(html){const old='<link href="manifest.webmanifest" rel="manifest"/><link rel="apple-touch-icon" href="school-icon5000.png"/>';if(typeof html!=='string'||!html.includes(old))throw Error('Hosted V5 install metadata not found');return html.replace(old,'<link href="/hani-push-manifest.webmanifest" rel="manifest"/><link rel="apple-touch-icon" href="/hani-push-icon.png"/><meta name="apple-mobile-web-app-capable" content="yes"/><meta name="mobile-web-app-capable" content="yes"/>').replace('</body>','<script defer src="/hani-password-visibility.js"></script><script defer src="/hani-hijri-date.js"></script></body>');}
module.exports={apply};
