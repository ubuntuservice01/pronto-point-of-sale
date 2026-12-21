// Central A4 document standard. Keep thermal formats separate.
export const A4_MARGIN='25.4mm';
export const A4_CONTENT_WIDTH='159.2mm';
export const FORMAL_FONT='"Times New Roman",Times,serif';
export const DOCUMENT_GRID_CSS=`
table{width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #abbab4;font-variant-numeric:tabular-nums}
thead{display:table-header-group;break-after:avoid}
tr{break-inside:avoid}
th,td{border:1px solid #c2cec9;padding:6px 8px;overflow-wrap:anywhere;vertical-align:top}
th{background:#eaf1ee;color:#213c34;font-weight:600;text-align:left}
[data-number]{text-align:right}
tbody tr:nth-child(even) td{background:#f7f9f8}
`;

export const PAPER_CSS=`
@font-face{font-family:"DM Sans";src:url("/fonts/dm-sans-latin.woff2") format("woff2");font-weight:100 1000;font-display:swap}
:root{--sans:"DM Sans",Arial,sans-serif;--ink:#172722;--muted:#4d6059;--line:#bccac4;--brand:#006c55;--deep:#173f32}
*{box-sizing:border-box}
body{margin:0;font:400 10pt/1.4 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink);background:white;
 -webkit-print-color-adjust:exact;print-color-adjust:exact;overflow-wrap:anywhere}
h1,h2,h3,p{margin:0}
h1,h2,h3{line-height:1.25;break-after:avoid;font-weight:600}
h1{font-size:18pt;letter-spacing:-.4pt}
h2{font-size:12pt}
h3{font-size:10pt}
strong,b{font-weight:600}
p{orphans:2;widows:2}
${DOCUMENT_GRID_CSS}
@media screen{
 html{background:#edf0ef}
 body{margin:16px auto 40px;max-width:var(--sheet,210mm);padding:0 0 28px;border:1px solid #d3dcd8}
 body>button{display:block;width:100%;min-height:46px;position:sticky;z-index:2;top:0;cursor:pointer;border:0;background:#006c55;color:#f6fcfa;font:600 14px var(--sans);padding:12px}
 body>button:hover{background:#005541}
 body>button:focus-visible{outline:2px solid #fff;outline-offset:-5px}
 body>main,body>article{padding:clamp(16px,5vw,48px)}
 .table-scroll{overflow:auto}
 .table-scroll table{min-width:var(--grid-min,0px)}
}
@media screen and (max-width:680px){body{margin:0 auto;border:0}}
@media print{body>button{display:none!important}.table-scroll{overflow:visible}body{margin:0;padding:0}}
@page{@bottom-right{content:"Página " counter(page) " de " counter(pages);font:9pt Arial,sans-serif;color:#52615c}}
`;
export const PRINT_BUTTON='<button class="print" type="button" onclick="window.print()">Imprimir / Guardar PDF</button>';
export const FORMAL_PRINT_CSS=`@page{size:A4;margin:${A4_MARGIN}}${PAPER_CSS}
body{font:12pt/2 ${FORMAL_FONT}}
h1,h2,h3,.formal-frame p{font-family:var(--sans)}
h1{border-top:2pt solid var(--brand);padding:12pt 0;font-size:17pt}
h2{font-size:14pt;margin:16pt 0 4pt;break-after:avoid-page}
.formal-subtitle{font-size:10pt;color:var(--muted);margin:0 0 12pt;padding-bottom:8pt;border-bottom:1px solid var(--line);break-after:avoid}
article{overflow-wrap:anywhere;orphans:3;widows:3}
.formal-paragraph{margin:0 0 10pt;white-space:pre-wrap;orphans:3;widows:3}
.formal-frame{border:1px solid #a1b3ac;padding:18pt;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.formal-frame table{margin:8pt 0 16pt;font-size:10pt;line-height:1.45}
.formal-cover{min-height:215mm;display:flex;flex-direction:column;break-after:page;position:relative}
.formal-cover header{border-top:3pt solid var(--brand);padding-top:14pt}
.formal-cover-org{font-size:16pt;font-weight:600;color:var(--deep);margin:0}
.formal-cover-product{font-size:12pt;color:var(--muted);margin:2pt 0 0}
.formal-cover-main{margin:auto 0;text-align:center;padding:30pt 0}
.formal-cover-kicker{font-size:9pt;letter-spacing:1.4pt;text-transform:uppercase;color:var(--muted);margin:0 0 16pt}
.formal-cover h1{border:0;padding:0;font-size:26pt;line-height:1.25;color:var(--deep)}
.formal-cover-subtitle{font-size:13pt;margin:12pt 0 0;color:var(--muted)}
.formal-cover-recipient{font-size:12pt;margin:24pt 0 0;color:var(--ink)}
.formal-cover-details{margin:0 0 28pt;border-top:1px solid var(--line)}
.formal-cover-details>div{display:grid;grid-template-columns:35% 65%;gap:8pt;padding:6pt 0;border-bottom:1px solid var(--line);break-inside:avoid}
.formal-cover-details dt{font-size:10pt;color:var(--muted)}
.formal-cover-details dd{margin:0;font-size:10pt;text-align:right;overflow-wrap:anywhere}
.formal-cover-notice{font-size:9pt;line-height:1.5;color:var(--muted);border-top:1px solid var(--line);padding-top:10pt;margin:0}
.formal-page-break{break-after:page;height:0}
.formal-signature{break-inside:avoid;text-align:center;margin-top:42pt}
.formal-signature span{display:block;width:80mm;border-top:1px solid var(--ink);margin:0 auto 4pt}
.formal-signature p{font-size:10pt;margin:0}
.formal-footer{font:9pt/1.5 var(--sans);color:var(--muted);border-top:1px solid var(--line);margin-top:24pt;padding-top:8pt;break-inside:avoid}
@media screen and (max-width:600px){.formal-frame{padding:16px;border:0}.formal-paragraph{line-height:1.6}.formal-cover{min-height:80vh}.formal-cover h1{font-size:23pt}}
@media print{.formal-document-head{break-inside:avoid}.formal-cover{min-height:220mm}.formal-frame{border-color:#a1b3ac}}
`;
