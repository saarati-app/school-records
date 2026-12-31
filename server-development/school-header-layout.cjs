'use strict';
// A centered block with a common right edge for Arabic official metadata.
// Content is trusted, escaped HTML assembled by each original record renderer.
// No archival document bytes or signature placements are modified here.
function headerText(html,cls=''){
 const c=cls?' class="'+cls+'"':'';
 return '<div'+c+' style="text-align:center;vertical-align:middle"><span style="display:inline-block;max-width:100%;text-align:right;direction:rtl;vertical-align:middle">'+html+'</span></div>';
}
module.exports={headerText};
