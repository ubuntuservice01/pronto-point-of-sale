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
h2{font-size:14pt;margin:16pt 0 4pt}
.formal-frame p{font-size:10pt;color:var(--muted);margin:0 0 12pt;padding-bottom:8pt;border-bottom:1px solid var(--line);break-after:avoid}
article{white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3}
.formal-frame{border:1px solid #a1b3ac;padding:18pt;box-decoration-break:clone;-webkit-box-decoration-break:clone}
@media screen and (max-width:600px){.formal-frame{padding:16px;border:0}article{line-height:1.6}}
`;
