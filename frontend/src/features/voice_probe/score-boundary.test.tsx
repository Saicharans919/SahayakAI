import { expect, it } from "vitest";
import { reservePreview, reserveScripts, scoreJSON, type Score } from "./fixture";
const valid: Score = {turn_id:3,language:"te",noise_profile:"quiet",engine_label:"local-te-IN",slot_match:"match",press_to_ready_ms:10,press_to_preview_ms:400};
it.each(["hi","en"] as const)("does not promote a typed %s control to local Telugu recognition",l=>{
  expect(reservePreview(reserveScripts[l],"local-te-IN",l)).toBeNull();
  expect(reservePreview(reserveScripts[l],"typed",l)?.reserve_paise).toBe(300000);
});
it.each(["३0౦0","౩౦౦०","३,०००.25","1,२००.००"])("holds mixed-script amount %s rather than silently converting",raw=>{
  expect(reservePreview(raw,"typed","te")).toBeNull();
});
it.each([
  {turn_id:"private identifier"}, {turn_id:Infinity},{turn_id:0},{turn_id:1.5},{turn_id:1000001},
  {language:"personal note"}, {noise_profile:"room details"}, {engine_label:"browser identifier"},{slot_match:"raw words"},
  {press_to_ready_ms:"clock text"},{press_to_ready_ms:NaN},{press_to_preview_ms:-5},{press_to_preview_ms:123456789},
])("drops the entire export if any nominal field is not closed and in range",patch=>{
  expect(scoreJSON({...valid,...patch} as Score)).toBeNull();
});
it("never emits extra data even from an otherwise valid object",()=>{
  const out=scoreJSON({...valid,...{reserve_paise:300000,transcript:"do not retain"}});
  expect(JSON.parse(out!)).toEqual(valid);
});
