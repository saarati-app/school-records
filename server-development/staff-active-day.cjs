'use strict';
// One canonical projection for the ACTIVE daily accountability list and PDF.
// Historical cancellation decisions and originals remain separate protected records.
const activeAccountability=e=>e?.kind==='absence'&&!e.accountabilityCancelled&&!e.formalCancellation&&!e.simpleCancellation;
module.exports={activeAccountability};
