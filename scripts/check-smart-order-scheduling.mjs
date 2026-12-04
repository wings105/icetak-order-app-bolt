import assert from 'node:assert/strict';
import { smartOrderSchedule } from '../supabase/functions/_shared/smart-order-scheduling.mjs';
const base={"at":"2026-12-05T03:00:00Z","requiredDate":"2026-12-09","delivery":"spx","region":"west","items":[{"qty":2,"standardSen":1000,"expressSen":1500}],"shippingFeeSen":450};
const cases=[
["before cutoff",{},r=>r.selected.service==="express"&&r.selected.dispatchStart==="2026-12-05"&&r.selected.dispatchEnd==="2026-12-06"&&r.selected.arrivalEnd==="2026-12-09"&&r.selected.totalSen===3450],
["exact cutoff",{"at":"2026-12-05T04:00:00Z"},r=>r.selected.dispatchStart==="2026-12-06"&&r.selected.risk==="risk"],
["Friday",{"at":"2026-12-04T03:00:00Z"},r=>r.selected.dispatchStart==="2026-12-05"],
["holiday",{"holidays":["2026-12-05"]},r=>r.selected.dispatchStart==="2026-12-06"],
["courier closure",{"courierClosedDates":["2026-12-05"]},r=>r.selected.dispatchStart==="2026-12-06"],
["busy",{"load":"busy"},r=>r.selected.dispatchStart==="2026-12-05"&&r.selected.dispatchEnd==="2026-12-07"],
["busy after cutoff",{"load":"busy","at":"2026-12-05T04:00:00Z"},r=>r.selected.dispatchStart==="2026-12-06"],
["busy waiting review",{"load":"busy","reviewRequired":true},r=>r.selected.dispatchStart==="2026-12-06"],
["peak",{"load":"peak"},r=>r.selected.dispatchStart==="2026-12-07"],
["review waiting",{"reviewRequired":true},r=>r.waitingReview&&r.selected.dispatchEnd==="2026-12-07"&&!r.sameDayTarget],
["review late",{"reviewRequired":true,"approvedAt":"2026-12-05T07:00:00Z"},r=>!r.waitingReview&&r.selected.dispatchStart==="2026-12-06"],
["standard",{"requiredDate":"2026-12-17"},r=>r.selected.service==="standard"&&r.selected.productionDueDate==="2026-12-07"&&r.selected.totalSen===2450],
["pickup cash date",{"delivery":"pickup","shippingFeeSen":0,"requiredDate":"2026-12-10"},r=>r.selected.productionDueDate==="2026-12-10"&&r.selected.service==="standard"],
["pickup Friday",{"delivery":"pickup","shippingFeeSen":0,"requiredDate":"2026-12-11"},r=>!r.canConfirm&&r.selected.risk==="closed"],
["east fallback",{"region":"east","requiredDate":"2026-12-20"},r=>r.transitDays[0]===5&&r.transitDays[1]===10],
["unknown region",{"region":"unknown"},r=>!r.canConfirm&&r.selected.arrivalStart===null],
["no deadline",{"requiredDate":null},r=>r.selected.service==="standard"&&r.canConfirm],
["too late",{"requiredDate":"2026-12-05"},r=>!r.canConfirm&&r.selected.risk==="late"],
["month rollover",{"at":"2026-12-31T03:00:00Z","requiredDate":"2027-01-05"},r=>r.selected.dispatchEnd>="2027-01-02"],
["risk ack",{"requiredDate":"2026-12-07"},r=>r.requiresRiskAcknowledgement&&r.canConfirm]
];
for(const [label,override,check] of cases) assert.ok(check(smartOrderSchedule({...base,...override})),label);
for(const override of [{"requiredDate":"2026-02-30"},{"at":"2026-12-05T03:00:00"},{"items":[{"qty":1,"standardSen":2000,"expressSen":1000}]},{"shippingFeeSen":-10},{"delivery":"bogus"}]) assert.throws(()=>smartOrderSchedule({...base,...override}));
console.log('PASS: smart scheduling cases');
