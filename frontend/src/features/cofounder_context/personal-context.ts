// Legacy personalized requests require a positive time limit and a state.
// Missing, present zero, and a currently usable positive value are distinct.
export function reportedHours(raw:unknown):number|null{
 if(typeof raw!=="number"&&typeof raw!=="string")return null;
 const s=String(raw).trim().replace(/[\u0966-\u096f\u0c66-\u0c6f\u0ce6-\u0cef\u0be6-\u0bef\u0d66-\u0d6f]/g,c=>{
  const n=c.codePointAt(0)!;return String(n-(n>=0xd66?0xd66:n>=0xce6?0xce6:n>=0xc66?0xc66:n>=0xbe6?0xbe6:0x966));});
 if(!/^\d{1,2}(?:\.\d{1,2})?$/.test(s))return null;const hours=Number(s);return hours<=16?hours:null;
}
export function reviewedState(raw:unknown):string|null{
 return raw==="Andhra Pradesh"||raw==="Telangana"?raw:null;
}
