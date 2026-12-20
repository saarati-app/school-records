'use strict';
const ACTIONS=new Set(['enroll','recover','username']);
const caps={recover:36,enroll:24,username:24};
function open(pool,limits=caps){
 return async action=>{
  const limit=limits[action];
  if(!ACTIONS.has(action)||!Number.isInteger(limit)||limit<1||limit>120)throw Error('Invalid recovery throttle action');
  const result=await pool.query(`
    INSERT INTO public.hani_account_recovery_rate AS w(action,started_at,attempts)
    VALUES ($1,date_trunc('minute',clock_timestamp()),1)
    ON CONFLICT(action) DO UPDATE SET started_at=greatest(w.started_at,EXCLUDED.started_at),
      attempts=CASE WHEN w.started_at<EXCLUDED.started_at THEN 1 ELSE w.attempts+1 END
    WHERE w.started_at<EXCLUDED.started_at OR w.attempts<$2
    RETURNING attempts`,[action,limit]);
  return result.rowCount===1;
 };
}
module.exports={open};

