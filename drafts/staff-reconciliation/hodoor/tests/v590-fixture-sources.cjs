'use strict';
// Reviewed V5.90 source schema list, used only for synthetic database fixtures.
const sources=[
 'schema.sql','sessions.sql','student-schema.sql','legacy-stage.sql','academic-terms.sql','account-login-name.sql','account-recovery.sql','account-recovery-rate.sql','supervisor-share-duration.sql','staff-account-binding.sql','daily-device.sql','student-period-workflow.sql','student-period-replay.sql','school-notices.sql','teacher-portfolio.sql','supervisor-reviews.sql','migrations/supervisor-review-title-v2.sql','notification-receipts.sql','student-day-closure.sql','manager-identity.sql','director-portfolio.sql','student-official-identity.sql','school-authority.sql','school-authority-coverage.sql','authority-review.sql','migrations/project-owner-grant.sql','school-calendar.sql','curriculum-library.sql','teacher-assessment.sql','remedial-evidence.sql','results-analysis.sql','exam-control.sql','administration-requests.sql','portfolio-evidence-choices.sql'
].map(x=>'server-development/'+x).concat(['drafts/staff-reconciliation/hodoor-schema.sql','drafts/staff-reconciliation/staff-evidence-schema.sql']);
module.exports=Object.freeze(sources);
