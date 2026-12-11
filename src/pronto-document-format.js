// Central A4 document standard. Keep thermal formats separate.
export const A4_MARGIN='25.4mm';
export const DOCUMENT_GRID_CSS='table{width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #65736b}thead{display:table-header-group}tr{break-inside:avoid}th,td{border:1px solid #65736b;padding:6px 7px;overflow-wrap:anywhere;vertical-align:top}th{background:#e3eee8;color:#173f32;font-weight:700;text-align:left}td[data-number]{text-align:right;font-variant-numeric:tabular-nums}';

// Institutional standard inspired by APA, not a claim of APA compliance.
// Commercial tables retain the closed grid requested by the merchant.
export const A4_CONTENT_WIDTH='159.2mm';
export const FORMAL_FONT='"Times New Roman",Times,serif';
export const FORMAL_PRINT_CSS='@page{size:A4;margin:25.4mm}*{box-sizing:border-box}body{margin:0;font:12pt/2 '+FORMAL_FONT+';color:#17241f;background:#fff}h1,h2,h3{line-height:1.3;break-after:avoid}h1{text-align:center;font-size:16pt}h2{font-size:14pt}article{white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3}.formal-frame{border:1px solid #65736b;padding:12px;box-decoration-break:clone;-webkit-box-decoration-break:clone}'+DOCUMENT_GRID_CSS+'@media screen{body{max-width:840px;margin:auto;padding:24px}}@media print{button{display:none}}';
