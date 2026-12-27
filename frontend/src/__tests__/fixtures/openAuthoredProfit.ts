import {act,fireEvent,screen} from "@testing-library/react";
export const fixtureProfile=()=>({profile_basis:{profile_id:"00000000-0000-0000-0000-000000000091",version:3},unit_label:"meal",business_category:"food",economic_archetype:"make_to_order"});
export async function openAuthoredProfit(run=true){
 const choose=await screen.findByTestId("f03-use-recorded-unit");await act(async()=>fireEvent.click(choose));await screen.findByTestId("f03-recorded-unit-entry");
 for(const [k,v] of Object.entries({price:"100",cost:"70",units:"10",hours:"4",time:"0.25",waste:"0",overhead:"0"})){
   fireEvent.change(screen.getByTestId("f03-unit-"+k),{target:{value:v}});
 }
 fireEvent.click(screen.getByTestId("f03-unit-assumptions"));if(run)fireEvent.click(screen.getByTestId("f03-preview-current"));
}
export function updateAuthoredProfit(field:string,value:string,preview=true){fireEvent.change(screen.getByTestId("f03-unit-"+field),{target:{value}});fireEvent.click(screen.getByTestId("f03-unit-assumptions"));if(preview)fireEvent.click(screen.getByTestId("f03-preview-current"));}
