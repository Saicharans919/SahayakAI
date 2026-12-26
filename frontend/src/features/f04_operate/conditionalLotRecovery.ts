/** Conditional recovery only. No claim that any unit will sell or be paid for.
 * Paise and counts remain integers; a loss cannot turn into an earned balance. */
export function conditionalLotRecovery(quantity:number,unitPrice:number,outlay:number,deduction:number){
 if(![quantity,unitPrice,outlay,deduction].every(x=>Number.isSafeInteger(x)&&x>=0))return null;
 const qty=BigInt(quantity),p=BigInt(unitPrice),fee=BigInt(deduction),out=BigInt(outlay),net=p-fee;
 const gross=p*qty,loss=out-net*qty,uncovered=loss>0n?loss:0n,
 needed=net>0n?(out+net-1n)/net:net===0n&&out===0n?0n:null,
 floor=qty>0n?(out+qty-1n)/qty+fee:null,max=BigInt(Number.MAX_SAFE_INTEGER);
 if([gross,uncovered,needed,floor].some(n=>n!==null&&n>max))return null;
 return {gross:Number(gross),outlay,uncovered:Number(uncovered),needed:needed===null?null:Number(needed),floor:floor===null?null:Number(floor),net:Number(net)};
}
